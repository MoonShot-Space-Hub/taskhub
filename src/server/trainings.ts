import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { CHAT_BUCKET, safeFileName } from "@/lib/chat-files";
import { istDate } from "@/lib/dates";
import type { Alert } from "@/lib/notifications";
import { isSuperAdmin } from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { createSessionClient } from "@/lib/supabase/server";
import {
  TRAINING_IMAGE_MAX_BYTES,
  TRAINING_IMAGE_TYPES,
  TRAINING_PDF_MAX_BYTES,
  assigneesOf,
  canAssignTraining,
  canEditTraining,
  progressByTeam,
  readSteps,
  trainingProgressScope,
  trainingStepsSchema,
  type Assignment,
  type TeamMember,
  type TeamProgress,
  type TrainingStep,
} from "@/lib/trainings";
import { notify } from "./notify";

/**
 * Trainings (Version 2.20 → 2.21): documents, not meetings. One template (problem · what
 * you need · steps as cards with pictures · common mistakes · done when) + PDF / link.
 * Given to departments or people with a "finish by" date; each person taps "I've
 * completed it"; leaders see progress. Writes: zod → canEditTraining (AI Automation team
 * + Super Admin) → service-role client. Alerts: assigned, updated, due today.
 */

export type TrainingError =
  | "notAllowed"
  | "notFound"
  | "titleRequired"
  | "linkInvalid"
  | "stepEmpty"
  | "fileTooBig"
  | "fileType"
  | "pickSomeone"
  | "dateInvalid"
  | "outsideTeam"
  | "givenToOthers"
  | "generic";
export type TrainingResult = { ok: true; id?: string } | { ok: false; error: TrainingError };

type Db = ReturnType<typeof createServiceClient>;
const uuid = z.uuid();
const isoDate = z.iso.date();
const SYSTEM = "system";

/** The AI Automation team (app setting "tools_team", also used by Tools & Credentials). */
async function aiTeamId(db: Db): Promise<string | null> {
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", "tools_team")
    .maybeSingle<{ value: unknown }>();
  return typeof data?.value === "string" && uuid.safeParse(data.value).success ? data.value : null;
}

type TrainingRow = {
  id: string;
  team_id: string | null;
  title: string;
  version: number;
  steps: unknown;
  archived_at: string | null;
};

async function loadTraining(db: Db, id: string): Promise<TrainingRow | null> {
  if (!uuid.safeParse(id).success) return null;
  const { data } = await db
    .from("trainings")
    .select("id, team_id, title, version, steps, archived_at")
    .eq("id", id)
    .maybeSingle<TrainingRow>();
  return data;
}

/** Active people with their main and extra teams (who a department assignment means). */
async function loadMembers(db: Db): Promise<TeamMember[]> {
  const [employees, extras] = await Promise.all([
    fetchAll((from, to) =>
      db
        .from("employees")
        .select("id, active, is_hidden, main_team_id")
        .order("id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      db
        .from("employee_teams")
        .select("employee_id, team_id")
        .is("removed_at", null)
        .order("employee_id")
        .range(from, to),
    ),
  ]);
  const extraRows = extras as { employee_id: string; team_id: string }[];
  return (
    employees as { id: string; active: boolean; is_hidden: boolean; main_team_id: string }[]
  ).map((e) => ({
    id: e.id,
    active: e.active,
    isHidden: e.is_hidden,
    mainTeamId: e.main_team_id,
    extraTeamIds: extraRows.filter((r) => r.employee_id === e.id).map((r) => r.team_id),
  }));
}

type AssignmentRow = {
  id: string;
  training_id: string;
  team_id: string | null;
  employee_id: string | null;
  due_date: string | null;
};
const toAssignment = (r: AssignmentRow): Assignment => ({
  id: r.id,
  trainingId: r.training_id,
  teamId: r.team_id,
  employeeId: r.employee_id,
  dueDate: r.due_date,
});

async function liveAssignments(db: Db, trainingIds: string[]): Promise<Assignment[]> {
  if (trainingIds.length === 0) return [];
  const rows = await fetchAll((from, to) =>
    db
      .from("training_assignments")
      .select("id, training_id, team_id, employee_id, due_date")
      .in("training_id", trainingIds)
      .is("removed_at", null)
      .order("id")
      .range(from, to),
  );
  return (rows as AssignmentRow[]).map(toAssignment);
}

const trainingLink = (id: string) => `/trainings?open=${id}`;

// ---------------------------------------------------------------------------
// Save (template + steps)
// ---------------------------------------------------------------------------

const text = (max: number) => z.string().trim().max(max).default("");

export const trainingInput = z.object({
  id: uuid.nullable().default(null),
  teamId: uuid.nullable().default(null),
  title: z.string().trim().min(1, "titleRequired").max(200),
  /** What problem this training solves. */
  problem: text(5000),
  /** What you need (tool, login, file). */
  needs: text(3000),
  /** The steps as cards. Pictures can only be kept here; new ones come via attachStepImages. */
  steps: trainingStepsSchema.default([]),
  /** Common mistakes. */
  mistakes: text(3000),
  /** You're done when … */
  doneWhen: text(3000),
  link: z
    .string()
    .trim()
    .max(1000)
    .refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "linkInvalid")
    .default(""),
});

const KNOWN_INPUT_ERRORS: TrainingError[] = ["titleRequired", "linkInvalid", "stepEmpty"];

export async function saveTraining(
  actor: CurrentEmployee,
  raw: z.input<typeof trainingInput>,
): Promise<TrainingResult> {
  const parsed = trainingInput.safeParse(raw);
  if (!parsed.success) {
    const m = parsed.error.issues[0]?.message as TrainingError | undefined;
    return { ok: false, error: m && KNOWN_INPUT_ERRORS.includes(m) ? m : "generic" };
  }
  const input = parsed.data;
  const db = createServiceClient(actor.id);
  if (!canEditTraining(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };

  const existing = input.id ? await loadTraining(db, input.id) : null;
  if (input.id && (!existing || existing.archived_at)) return { ok: false, error: "notFound" };
  // A step may keep a picture this training already had — never point at other files.
  const ownImages = new Set(
    readSteps(existing?.steps)
      .map((s) => s.image)
      .filter(Boolean),
  );
  const steps: TrainingStep[] = input.steps.map((s) => ({
    text: s.text,
    image: s.image && ownImages.has(s.image) ? s.image : null,
  }));
  const row = {
    team_id: input.teamId,
    title: input.title,
    problem: input.problem,
    needs: input.needs,
    steps,
    mistakes: input.mistakes,
    done_when: input.doneWhen,
    link: input.link,
    // The old one-text steps ("body") are kept as they were: cards win when there are any.
  };

  if (existing) {
    if (input.teamId && input.teamId !== existing.team_id) {
      // People outside the new department could no longer open it: take it back first.
      const members = await loadMembers(db);
      const given = assigneesOf(await liveAssignments(db, [existing.id]), members);
      const outside = [...given.keys()].some((id) => {
        const p = members.find((m) => m.id === id);
        return !p || (p.mainTeamId !== input.teamId && !p.extraTeamIds.includes(input.teamId!));
      });
      if (outside) return { ok: false, error: "givenToOthers" };
    }
    const { error } = await db
      .from("trainings")
      .update({ ...row, version: existing.version + 1, updated_by: actor.id })
      .eq("id", existing.id);
    if (error) return fail("save training", error.message);
    await tellAssignees(db, actor, existing.id, input.title, "training_updated");
    return { ok: true, id: existing.id };
  }
  const { data, error } = await db
    .from("trainings")
    .insert({ ...row, created_by: actor.id, updated_by: actor.id })
    .select("id")
    .single<{ id: string }>();
  return error || !data ? fail("add training", error?.message) : { ok: true, id: data.id };
}

/** Everyone the training is given to hears about a change (not who made it). */
async function tellAssignees(
  db: Db,
  actor: CurrentEmployee,
  trainingId: string,
  title: string,
  kind: "training_updated",
) {
  const assignments = await liveAssignments(db, [trainingId]);
  if (assignments.length === 0) return;
  const who = assigneesOf(assignments, await loadMembers(db));
  await notify(
    db,
    actor.id,
    [...who.keys()].map((to) => ({
      to,
      kind,
      link: trainingLink(trainingId),
      params: { title, from: actor.name },
    })),
  );
}

export async function setTrainingArchived(
  actor: CurrentEmployee,
  id: string,
  archived: boolean,
): Promise<TrainingResult> {
  const db = createServiceClient(actor.id);
  const existing = await loadTraining(db, id);
  if (!existing) return { ok: false, error: "notFound" };
  if (!canEditTraining(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  const { error } = await db
    .from("trainings")
    .update({ archived_at: archived ? new Date().toISOString() : null, updated_by: actor.id })
    .eq("id", id);
  return error ? fail("archive training", error.message) : { ok: true };
}

// ---------------------------------------------------------------------------
// Files: the PDF and step pictures (private "chat-files" bucket, one-time upload links)
// ---------------------------------------------------------------------------

async function prepareUpload(
  actor: CurrentEmployee,
  id: string,
  folder: string,
  name: string,
): Promise<{ ok: true; path: string; token: string } | { ok: false; error: TrainingError }> {
  const db = createServiceClient(actor.id);
  const existing = await loadTraining(db, id);
  if (!existing || existing.archived_at) return { ok: false, error: "notFound" };
  if (!canEditTraining(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  const path = `${folder}${randomUUID()}-${safeFileName(name)}`;
  const { data, error } = await db.storage.from(CHAT_BUCKET).createSignedUploadUrl(path);
  return error || !data
    ? fail("prepare training upload", error?.message)
    : { ok: true, path: data.path, token: data.token };
}

/** Did the upload really land in this folder? */
async function uploaded(db: Db, path: string, folder: string): Promise<boolean> {
  if (!path.startsWith(folder) || path.includes("..")) return false;
  const objectName = path.slice(folder.length);
  if (!objectName || objectName.includes("/")) return false;
  const { data: found } = await db.storage
    .from(CHAT_BUCKET)
    .list(folder.slice(0, -1), { search: objectName, limit: 1 });
  return Boolean(found?.some((o) => o.name === objectName));
}

/** A one-time upload link for the training's PDF. */
export async function prepareTrainingPdf(
  actor: CurrentEmployee,
  id: string,
  file: { name: string; size: number; mime: string },
) {
  if (file.mime !== "application/pdf") return { ok: false as const, error: "fileType" as const };
  if (!(file.size > 0) || file.size > TRAINING_PDF_MAX_BYTES)
    return { ok: false as const, error: "fileTooBig" as const };
  return prepareUpload(actor, id, `trainings/${id}/`, file.name);
}

export async function attachTrainingPdf(
  actor: CurrentEmployee,
  id: string,
  file: { path: string; name: string },
): Promise<TrainingResult> {
  const db = createServiceClient(actor.id);
  const existing = await loadTraining(db, id);
  if (!existing || existing.archived_at) return { ok: false, error: "notFound" };
  if (!canEditTraining(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  if (!(await uploaded(db, file.path, `trainings/${id}/`))) return { ok: false, error: "generic" };
  const { error } = await db
    .from("trainings")
    .update({ pdf_path: file.path, pdf_name: file.name.slice(0, 200), updated_by: actor.id })
    .eq("id", id);
  return error ? fail("attach training PDF", error.message) : { ok: true };
}

/** A one-time upload link for a step's picture. */
export async function prepareStepImage(
  actor: CurrentEmployee,
  id: string,
  file: { name: string; size: number; mime: string },
) {
  if (!(TRAINING_IMAGE_TYPES as readonly string[]).includes(file.mime))
    return { ok: false as const, error: "fileType" as const };
  if (!(file.size > 0) || file.size > TRAINING_IMAGE_MAX_BYTES)
    return { ok: false as const, error: "fileTooBig" as const };
  return prepareUpload(actor, id, `trainings/${id}/steps/`, file.name);
}

/** Puts uploaded pictures on their step cards (same version: part of the same save). */
export async function attachStepImages(
  actor: CurrentEmployee,
  id: string,
  images: { index: number; path: string }[],
): Promise<TrainingResult> {
  const list = z
    .array(z.object({ index: z.number().int().min(0).max(49), path: z.string().max(500) }))
    .max(50)
    .safeParse(images);
  if (!list.success) return { ok: false, error: "generic" };
  const db = createServiceClient(actor.id);
  const existing = await loadTraining(db, id);
  if (!existing || existing.archived_at) return { ok: false, error: "notFound" };
  if (!canEditTraining(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  const steps = readSteps(existing.steps);
  for (const { index, path } of list.data) {
    if (!steps[index] || !(await uploaded(db, path, `trainings/${id}/steps/`)))
      return { ok: false, error: "generic" };
    steps[index] = { ...steps[index], image: path };
  }
  const { error } = await db.from("trainings").update({ steps }).eq("id", id);
  return error ? fail("attach step pictures", error.message) : { ok: true };
}

// ---------------------------------------------------------------------------
// Give a training to departments / people, take it back
// ---------------------------------------------------------------------------

export const assignInput = z.object({
  trainingId: uuid,
  teamIds: z.array(uuid).max(30).default([]),
  employeeIds: z.array(uuid).max(200).default([]),
  dueDate: isoDate.nullable().default(null),
});

export async function assignTraining(
  actor: CurrentEmployee,
  raw: z.input<typeof assignInput>,
): Promise<TrainingResult> {
  const parsed = assignInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "generic" };
  const input = {
    ...parsed.data,
    teamIds: [...new Set(parsed.data.teamIds)],
    employeeIds: [...new Set(parsed.data.employeeIds)],
  };
  if (input.teamIds.length + input.employeeIds.length === 0)
    return { ok: false, error: "pickSomeone" };
  if (input.dueDate && input.dueDate < istDate()) return { ok: false, error: "dateInvalid" };
  const db = createServiceClient(actor.id);
  if (!canAssignTraining(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  const training = await loadTraining(db, input.trainingId);
  if (!training || training.archived_at) return { ok: false, error: "notFound" };

  const members = await loadMembers(db);
  // A department's training can only go to that department (others could not open it).
  if (training.team_id) {
    const inTeam = (id: string) => {
      const p = members.find((m) => m.id === id);
      return Boolean(
        p && (p.mainTeamId === training.team_id || p.extraTeamIds.includes(training.team_id!)),
      );
    };
    if (input.teamIds.some((t) => t !== training.team_id) || !input.employeeIds.every(inTeam))
      return { ok: false, error: "outsideTeam" };
  }
  if (!input.employeeIds.every((id) => members.some((m) => m.id === id && m.active)))
    return { ok: false, error: "pickSomeone" };

  const before = await liveAssignments(db, [training.id]);
  const hadBefore = assigneesOf(before, members);
  const targets = [
    ...input.teamIds.map((teamId) => ({ team_id: teamId, employee_id: null })),
    ...input.employeeIds.map((employeeId) => ({ team_id: null, employee_id: employeeId })),
  ];
  for (const target of targets) {
    const same = before.find(
      (a) =>
        (target.team_id && a.teamId === target.team_id) ||
        (target.employee_id && a.employeeId === target.employee_id),
    );
    if (same && !input.dueDate) continue; // given again without a date: keep its date
    const { error } = same
      ? await db.from("training_assignments").update({ due_date: input.dueDate }).eq("id", same.id)
      : await db.from("training_assignments").insert({
          training_id: training.id,
          ...target,
          due_date: input.dueDate,
          assigned_by: actor.id,
        });
    if (error) return fail("assign training", error.message);
  }

  const after = assigneesOf(await liveAssignments(db, [training.id]), members);
  const alerts: Alert[] = [...after.entries()]
    .filter(([id]) => !hadBefore.has(id))
    .map(([to, due]) => ({
      to,
      kind: due ? "training_assigned_due" : "training_assigned",
      link: trainingLink(training.id),
      params: { title: training.title, from: actor.name, ...(due ? { date: due } : {}) },
    }));
  await notify(db, actor.id, alerts);
  return { ok: true };
}

export async function removeTrainingAssignment(
  actor: CurrentEmployee,
  assignmentId: string,
): Promise<TrainingResult> {
  if (!uuid.safeParse(assignmentId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  if (!canAssignTraining(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  const { data, error } = await db
    .from("training_assignments")
    .update({ removed_at: new Date().toISOString(), removed_by: actor.id })
    .eq("id", assignmentId)
    .is("removed_at", null)
    .select("id");
  if (error) return fail("take back training", error.message);
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

// ---------------------------------------------------------------------------
// "I've completed it"
// ---------------------------------------------------------------------------

export async function completeTraining(
  actor: CurrentEmployee,
  trainingId: string,
): Promise<TrainingResult> {
  if (!uuid.safeParse(trainingId).success) return { ok: false, error: "notFound" };
  // Only a training this person may read (Row Level Security decides).
  const { data: training } = await (
    await createSessionClient()
  )
    .from("trainings")
    .select("id, version, archived_at")
    .eq("id", trainingId)
    .maybeSingle<{ id: string; version: number; archived_at: string | null }>();
  if (!training || training.archived_at) return { ok: false, error: "notFound" };
  const { error } = await createServiceClient(actor.id)
    .from("training_completions")
    .upsert(
      { training_id: training.id, employee_id: actor.id, version: training.version },
      { onConflict: "training_id,employee_id", ignoreDuplicates: true },
    );
  return error ? fail("complete training", error.message) : { ok: true };
}

// ---------------------------------------------------------------------------
// Daily: remind people on the "finish by" day (tick, once per India date)
// ---------------------------------------------------------------------------

export async function sendTrainingDueReminders(db: Db, date: string): Promise<number> {
  const rows = await fetchAll((from, to) =>
    db
      .from("training_assignments")
      .select("id, training_id, team_id, employee_id, due_date")
      .eq("due_date", date)
      .is("removed_at", null)
      .order("id")
      .range(from, to),
  );
  const dueToday = (rows as AssignmentRow[]).map(toAssignment);
  if (dueToday.length === 0) return 0;
  const ids = [...new Set(dueToday.map((a) => a.trainingId))];
  const [{ data: trainings }, completions, members] = await Promise.all([
    db.from("trainings").select("id, title").in("id", ids).is("archived_at", null),
    fetchAll((from, to) =>
      db
        .from("training_completions")
        .select("training_id, employee_id")
        .in("training_id", ids)
        .order("employee_id")
        .range(from, to),
    ),
    loadMembers(db),
  ]);
  const done = new Set(
    (completions as { training_id: string; employee_id: string }[]).map(
      (c) => `${c.training_id}:${c.employee_id}`,
    ),
  );
  const alerts: Alert[] = [];
  for (const t of (trainings ?? []) as { id: string; title: string }[]) {
    const who = assigneesOf(
      dueToday.filter((a) => a.trainingId === t.id),
      members,
    );
    for (const to of who.keys()) {
      if (done.has(`${t.id}:${to}`)) continue;
      alerts.push({
        to,
        kind: "training_due",
        link: trainingLink(t.id),
        params: { title: t.title, date },
      });
    }
  }
  await notify(db, SYSTEM, alerts);
  return alerts.length;
}

// ---------------------------------------------------------------------------
// Super Admin: one list of every training's completion, company-wide (owner,
// 2026-11-26: "let the super admin track that" — the per-card Progress a trainer
// already sees is one training at a time; this is all of them in one place,
// worst gaps first, so a real problem is easy to spot instead of buried in a
// card nobody opens.)
// ---------------------------------------------------------------------------

export type TrainingTrackerRow = {
  id: string;
  title: string;
  teamId: string | null;
  assigned: number;
  done: number;
  pending: string[];
};

export async function loadTrainingTracker(
  me: CurrentEmployee,
): Promise<TrainingTrackerRow[] | null> {
  if (!isSuperAdmin(me)) return null;
  const db = createServiceClient(me.id);
  const [trainingRows, members] = await Promise.all([
    fetchAll((from, to) =>
      db
        .from("trainings")
        .select("id, team_id, title")
        .is("archived_at", null)
        .order("title")
        .range(from, to),
    ),
    loadMembers(db),
  ]);
  const trainings = trainingRows as { id: string; team_id: string | null; title: string }[];
  if (trainings.length === 0) return [];
  const assignments = await liveAssignments(
    db,
    trainings.map((t) => t.id),
  );
  const assignedIds = [...new Set(assignments.map((a) => a.trainingId))];
  if (assignedIds.length === 0) return [];
  const completionRows = await fetchAll((from, to) =>
    db
      .from("training_completions")
      .select("training_id, employee_id")
      .in("training_id", assignedIds)
      .order("employee_id")
      .range(from, to),
  );
  const doneBy = new Map<string, Set<string>>();
  for (const r of completionRows as { training_id: string; employee_id: string }[]) {
    doneBy.set(r.training_id, (doneBy.get(r.training_id) ?? new Set()).add(r.employee_id));
  }

  const rows: TrainingTrackerRow[] = [];
  for (const t of trainings) {
    const who = assigneesOf(
      assignments.filter((a) => a.trainingId === t.id),
      members,
    );
    if (who.size === 0) continue;
    const done = doneBy.get(t.id) ?? new Set();
    const pending = [...who.keys()].filter((id) => !done.has(id));
    rows.push({
      id: t.id,
      title: t.title,
      teamId: t.team_id,
      assigned: who.size,
      done: who.size - pending.length,
      pending,
    });
  }
  // Worst gaps first — what the Super Admin actually needs to act on.
  rows.sort((a, b) => b.pending.length - a.pending.length || a.title.localeCompare(b.title));
  return rows;
}

function fail(what: string, message?: string): { ok: false; error: "generic" } {
  console.error(`Could not ${what}:`, message);
  return { ok: false, error: "generic" };
}

// ---------------------------------------------------------------------------
// Read (session: Row Level Security decides which trainings a person sees)
// ---------------------------------------------------------------------------

export type Training = {
  id: string;
  teamId: string | null;
  title: string;
  problem: string;
  needs: string;
  steps: TrainingStep[];
  /** Old trainings: steps as one text (shown until the training is edited). */
  body: string;
  mistakes: string;
  doneWhen: string;
  link: string;
  pdfName: string | null;
  hasPdf: boolean;
  version: number;
  archived: boolean;
  updatedBy: string | null;
  updatedAt: string;
};

export type TrainingsPage = {
  trainings: Training[];
  canEdit: boolean;
  /** May give an existing training to a team or person — everyone who canEdit, plus
   * the Manager, who may assign without writing the training itself. */
  canAssign: boolean;
  /** Live assignments of every training I can read (for trainers: who it is given to). */
  assignments: Assignment[];
  /** Trainings given to me → my "finish by" date (null = no date). */
  mine: Record<string, string | null>;
  /** Trainings I completed → when. */
  completed: Record<string, string>;
  /** Progress per training (only for trainers, leaders and HODs). */
  progress: Record<string, TeamProgress[]> | null;
};

export async function loadTrainingsPage(me: CurrentEmployee): Promise<TrainingsPage> {
  const supabase = await createSessionClient();
  const db = createServiceClient(me.id);
  const [trainingRows, assignmentRows, myDone, aiTeam, members] = await Promise.all([
    fetchAll((from, to) =>
      supabase
        .from("trainings")
        .select(
          "id, team_id, title, problem, needs, steps, body, mistakes, done_when, link, pdf_path, pdf_name, version, archived_at, updated_by, updated_at",
        )
        .order("title")
        .order("id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      supabase
        .from("training_assignments")
        .select("id, training_id, team_id, employee_id, due_date")
        .is("removed_at", null)
        .order("id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      supabase
        .from("training_completions")
        .select("training_id, completed_at")
        .order("training_id")
        .range(from, to),
    ),
    aiTeamId(db),
    loadMembers(db),
  ]);

  const trainings: Training[] = (trainingRows as Record<string, unknown>[]).map((s) => ({
    id: s.id as string,
    teamId: s.team_id as string | null,
    title: s.title as string,
    problem: s.problem as string,
    needs: (s.needs as string) ?? "",
    steps: readSteps(s.steps),
    body: s.body as string,
    mistakes: (s.mistakes as string) ?? "",
    doneWhen: (s.done_when as string) ?? "",
    link: s.link as string,
    pdfName: s.pdf_name as string | null,
    hasPdf: Boolean(s.pdf_path),
    version: s.version as number,
    archived: Boolean(s.archived_at),
    updatedBy: s.updated_by as string | null,
    updatedAt: s.updated_at as string,
  }));
  const assignments = (assignmentRows as AssignmentRow[]).map(toAssignment);

  const mine: Record<string, string | null> = {};
  for (const t of trainings) {
    const who = assigneesOf(
      assignments.filter((a) => a.trainingId === t.id),
      members,
    );
    if (who.has(me.id)) mine[t.id] = who.get(me.id) ?? null;
  }
  const completed = Object.fromEntries(
    (myDone as { training_id: string; completed_at: string }[]).map((c) => [
      c.training_id,
      c.completed_at,
    ]),
  );

  const scope = trainingProgressScope(me, aiTeam);
  let progress: TrainingsPage["progress"] = null;
  const assigned = [...new Set(assignments.map((a) => a.trainingId))];
  if (scope && assigned.length) {
    const rows = await fetchAll((from, to) =>
      db
        .from("training_completions")
        .select("training_id, employee_id")
        .in("training_id", assigned)
        .order("employee_id")
        .range(from, to),
    );
    const doneBy = new Map<string, Set<string>>();
    for (const r of rows as { training_id: string; employee_id: string }[]) {
      doneBy.set(r.training_id, (doneBy.get(r.training_id) ?? new Set()).add(r.employee_id));
    }
    progress = Object.fromEntries(
      assigned.map((id) => [
        id,
        progressByTeam(
          assigneesOf(
            assignments.filter((a) => a.trainingId === id),
            members,
          ),
          doneBy.get(id) ?? new Set(),
          members,
          scope,
        ),
      ]),
    );
  }

  return {
    trainings,
    canEdit: canEditTraining(me, aiTeam),
    canAssign: canAssignTraining(me, aiTeam),
    assignments,
    mine,
    completed,
    progress,
  };
}
