import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  ATTACHMENT_BUCKET,
  attachmentMaxBytes,
  isAllowedAttachment,
  type AttachmentReceipt,
} from "@/lib/attachments";
import { CHAT_BUCKET, safeFileName } from "@/lib/chat-files";
import { istDate } from "@/lib/dates";
import type { Alert } from "@/lib/notifications";
import {
  DOC_HTML_MAX_CHARS,
  DOC_IMAGE_MAX_BYTES,
  DOC_IMAGE_TYPES,
  docImageName,
  sanitizeDocHtml,
} from "@/lib/rich-doc";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { createSessionClient } from "@/lib/supabase/server";
import {
  TRAINING_IMAGE_MAX_BYTES,
  TRAINING_IMAGE_TYPES,
  TRAINING_PDF_MAX_BYTES,
  assigneesOf,
  audienceOf,
  canAssignTraining,
  canEditTraining,
  canSeeTrainingTracker,
  inTrainingAudience,
  progressByTeam,
  readTrainingSections,
  trainingProgressScope,
  trainingSectionsSchema,
  type Assignment,
  type TeamMember,
  type TeamProgress,
  type TrainingSection,
} from "@/lib/trainings";
import { notify } from "./notify";
import { loadPeopleGroups, type PeopleGroup } from "./people-groups";

/**
 * Trainings (Version 2.20 → 2.21, free sections from 2026-11-28): documents, not
 * meetings. A free list of headed cards (with pictures), not a fixed template — plus
 * PDF / link. Given to departments or people with a "finish by" date; each person taps
 * "I've completed it"; leaders see progress. Writes: zod → canEditTraining (AI
 * Automation team + Super Admin) → service-role client. Alerts: assigned, updated, due
 * today.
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
export type TrainingResult =
  | { ok: true; id?: string; attachments?: AttachmentReceipt[] }
  | { ok: false; error: TrainingError };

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
  title: string;
  version: number;
  steps: unknown;
  archived_at: string | null;
};

async function loadTraining(db: Db, id: string): Promise<TrainingRow | null> {
  if (!uuid.safeParse(id).success) return null;
  const { data } = await db
    .from("trainings")
    .select("id, title, version, steps, archived_at")
    .eq("id", id)
    .maybeSingle<TrainingRow>();
  return data;
}

/** Live department(s) this training belongs to (migration 7900) — empty = company-wide,
 * the source of truth replacing the old single `trainings.team_id` (kept, unread, for
 * history). */
async function loadTrainingTeamIds(db: Db, trainingId: string): Promise<string[]> {
  const { data } = await db
    .from("training_teams")
    .select("team_id")
    .eq("training_id", trainingId)
    .is("removed_at", null);
  return (data as { team_id: string }[] | null)?.map((r) => r.team_id) ?? [];
}

/** Saves the new department set as a diff against the live rows (add what's missing,
 * soft-remove what's no longer picked) — never a blind replace, so history survives. */
async function syncTrainingTeams(
  db: Db,
  actor: CurrentEmployee,
  trainingId: string,
  teamIds: string[],
): Promise<{ error?: string }> {
  const current = await loadTrainingTeamIds(db, trainingId);
  const toAdd = teamIds.filter((t) => !current.includes(t));
  const toRemove = current.filter((t) => !teamIds.includes(t));
  if (toAdd.length) {
    const { error } = await db
      .from("training_teams")
      .insert(
        toAdd.map((team_id) => ({ training_id: trainingId, team_id, assigned_by: actor.id })),
      );
    if (error) return { error: error.message };
  }
  if (toRemove.length) {
    const { error } = await db
      .from("training_teams")
      .update({ removed_at: new Date().toISOString(), removed_by: actor.id })
      .eq("training_id", trainingId)
      .in("team_id", toRemove)
      .is("removed_at", null);
    if (error) return { error: error.message };
  }
  return {};
}

/** Live individually-added people (migration 8000) — a second, independent way
 * into a training's audience, alongside `training_teams`. */
async function loadTrainingPeopleIds(db: Db, trainingId: string): Promise<string[]> {
  const { data } = await db
    .from("training_people")
    .select("employee_id")
    .eq("training_id", trainingId)
    .is("removed_at", null);
  return (data as { employee_id: string }[] | null)?.map((r) => r.employee_id) ?? [];
}

/** Same diff-against-live-rows save as syncTrainingTeams, for individually-added people. */
async function syncTrainingPeople(
  db: Db,
  actor: CurrentEmployee,
  trainingId: string,
  peopleIds: string[],
): Promise<{ error?: string }> {
  const current = await loadTrainingPeopleIds(db, trainingId);
  const toAdd = peopleIds.filter((p) => !current.includes(p));
  const toRemove = current.filter((p) => !peopleIds.includes(p));
  if (toAdd.length) {
    const { error } = await db
      .from("training_people")
      .insert(
        toAdd.map((employee_id) => ({ training_id: trainingId, employee_id, added_by: actor.id })),
      );
    if (error) return { error: error.message };
  }
  if (toRemove.length) {
    const { error } = await db
      .from("training_people")
      .update({ removed_at: new Date().toISOString(), removed_by: actor.id })
      .eq("training_id", trainingId)
      .in("employee_id", toRemove)
      .is("removed_at", null);
    if (error) return { error: error.message };
  }
  return {};
}

/** Readable by this signed-in person (RLS) — enough to trust a doc-image request. */
async function readableTraining(id: string): Promise<boolean> {
  if (!uuid.safeParse(id).success) return false;
  const { data } = await (
    await createSessionClient()
  )
    .from("trainings")
    .select("id")
    .eq("id", id)
    .maybeSingle<{ id: string }>();
  return Boolean(data);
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

export const trainingInput = z.object({
  id: uuid.nullable().default(null),
  /** Department(s) this training belongs to — empty = company-wide (owner,
   * 2026-12-04: "let it belong to several departments"). */
  teamIds: z.array(uuid).max(30).default([]),
  /** Individually added people (owner, 2026-12-08: "+ button... any employ hod
   * manger any one"), alongside the departments above — a second, independent
   * way into the audience. */
  peopleIds: z.array(uuid).max(200).default([]),
  title: z.string().trim().min(1, "titleRequired").max(200),
  /** Sections, each a free list of boxes (heading, text, picture). Pictures can only
   * be kept here; new ones come via attachStepImages. No fixed template any more.
   * Kept only for records nothing has re-saved as a document yet — the editor and
   * every new record write `docHtml` below instead. */
  steps: trainingSectionsSchema.default([]),
  /** The free document editor's content (2026-12-04), sanitized again on the way in
   * regardless of what the client sent. Empty string keeps a legacy record's `steps`
   * as its only content — saving never clears one without the other. */
  docHtml: z
    .string()
    .max(DOC_HTML_MAX_CHARS * 2)
    .default(""),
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
  // A box may keep a picture this training already had — never point at other files.
  const ownImages = new Set(
    readTrainingSections(existing?.steps)
      .flat()
      .map((s) => s.image)
      .filter(Boolean),
  );
  const steps: TrainingSection[] = input.steps.map((section) =>
    section.map((s) => ({
      heading: s.heading,
      text: s.text,
      image: s.image && ownImages.has(s.image) ? s.image : null,
    })),
  );
  const row = {
    title: input.title,
    steps,
    doc_html: sanitizeDocHtml(input.docHtml),
    link: input.link,
    // `team_id` is no longer written — `training_teams` (migration 7900) is now the
    // live department list. The old fixed fields (problem/needs/mistakes/done_when)
    // and the even older one-text steps ("body") are kept as they were, for history —
    // the cards above are now the only thing the app reads or writes.
  };
  const teamIds = [...new Set(input.teamIds)];
  const peopleIds = [...new Set(input.peopleIds)];

  if (existing) {
    if (teamIds.length > 0 || peopleIds.length > 0) {
      // Anyone outside the new audience (departments or named people) could no
      // longer open it: take it back first.
      const members = await loadMembers(db);
      const given = assigneesOf(await liveAssignments(db, [existing.id]), members);
      if ([...given.keys()].some((id) => !inTrainingAudience(id, members, teamIds, peopleIds)))
        return { ok: false, error: "givenToOthers" };
    }
    const { error } = await db
      .from("trainings")
      .update({ ...row, version: existing.version + 1, updated_by: actor.id })
      .eq("id", existing.id);
    if (error) return fail("save training", error.message);
    const syncedTeams = await syncTrainingTeams(db, actor, existing.id, teamIds);
    if (syncedTeams.error) return fail("save training", syncedTeams.error);
    const syncedPeople = await syncTrainingPeople(db, actor, existing.id, peopleIds);
    if (syncedPeople.error) return fail("save training", syncedPeople.error);
    await tellAssignees(db, actor, existing.id, input.title, "training_updated");
    return { ok: true, id: existing.id };
  }
  const { data, error } = await db
    .from("trainings")
    .insert({ ...row, created_by: actor.id, updated_by: actor.id })
    .select("id")
    .single<{ id: string }>();
  if (error || !data) return fail("add training", error?.message);
  const syncedTeams = await syncTrainingTeams(db, actor, data.id, teamIds);
  if (syncedTeams.error) return fail("add training", syncedTeams.error);
  const syncedPeople = await syncTrainingPeople(db, actor, data.id, peopleIds);
  if (syncedPeople.error) return fail("add training", syncedPeople.error);
  return { ok: true, id: data.id };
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

/** Detaches the legacy single PDF (owner, 2026-12-04: the old "Add PDF" slot had no
 * remove action at all — attachTrainingPdf only ever replaced it). The stored file
 * itself is left in place (nothing is ever deleted); only the record stops pointing
 * at it. */
export async function clearTrainingPdf(
  actor: CurrentEmployee,
  id: string,
): Promise<TrainingResult> {
  const db = createServiceClient(actor.id);
  const existing = await loadTraining(db, id);
  if (!existing || existing.archived_at) return { ok: false, error: "notFound" };
  if (!canEditTraining(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  const { error } = await db
    .from("trainings")
    .update({ pdf_path: null, pdf_name: null, updated_by: actor.id })
    .eq("id", id);
  return error ? fail("clear training PDF", error.message) : { ok: true };
}

// ---------------------------------------------------------------------------
// New multi-file / multi-link attachments (migration 7600) — a separate bucket and
// a join table (training_attachments), independent of the legacy single pdf_path/
// link above. Each attachment uploads/attaches on its own, as soon as it's picked —
// not deferred to the record's own Save.
// ---------------------------------------------------------------------------

/** A one-time upload link for one new attachment file. */
export async function prepareTrainingAttachment(
  actor: CurrentEmployee,
  id: string,
  file: { name: string; size: number; mime: string },
): Promise<{ ok: true; path: string; token: string } | { ok: false; error: TrainingError }> {
  if (!isAllowedAttachment(file.name, file.mime)) return { ok: false, error: "fileType" };
  if (!(file.size > 0) || file.size > attachmentMaxBytes(file.mime))
    return { ok: false, error: "fileTooBig" };
  const db = createServiceClient(actor.id);
  const existing = await loadTraining(db, id);
  if (!existing || existing.archived_at) return { ok: false, error: "notFound" };
  if (!canEditTraining(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  const path = `trainings/${id}/files/${randomUUID()}-${safeFileName(file.name)}`;
  const { data, error } = await db.storage.from(ATTACHMENT_BUCKET).createSignedUploadUrl(path);
  return error || !data
    ? fail("prepare training attachment", error?.message)
    : { ok: true, path: data.path, token: data.token };
}

/** The live attachments of one training, freshest copy — handed back on every
 * mutation so a client can update its own list without a full page reload. */
async function fetchTrainingAttachments(db: Db, id: string): Promise<AttachmentReceipt[]> {
  const { data } = await db
    .from("training_attachments")
    .select(
      "id, kind, storage_path, name, mime, size, link_url, link_label, position, added_by, archived_at, created_at",
    )
    .eq("training_id", id);
  return liveTrainingAttachments(data as TrainingAttachmentRow[] | null);
}

async function nextTrainingAttachmentPosition(db: Db, id: string): Promise<number> {
  const { data } = await db
    .from("training_attachments")
    .select("position")
    .eq("training_id", id)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle<{ position: number }>();
  return (data?.position ?? -1) + 1;
}

/** Records an uploaded file (re-verifies it really landed in this training's folder). */
export async function attachTrainingFile(
  actor: CurrentEmployee,
  id: string,
  file: { path: string; name: string; mime: string; size: number },
): Promise<TrainingResult> {
  const db = createServiceClient(actor.id);
  const existing = await loadTraining(db, id);
  if (!existing || existing.archived_at) return { ok: false, error: "notFound" };
  if (!canEditTraining(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  const prefix = `trainings/${id}/files/`;
  if (!file.path.startsWith(prefix) || file.path.includes(".."))
    return { ok: false, error: "notAllowed" };
  const objectName = file.path.slice(prefix.length);
  const { data: found } = await db.storage
    .from(ATTACHMENT_BUCKET)
    .list(prefix.slice(0, -1), { search: objectName, limit: 1 });
  if (!found?.some((o) => o.name === objectName)) return { ok: false, error: "generic" };
  const { error } = await db.from("training_attachments").insert({
    training_id: id,
    kind: "file",
    storage_path: file.path,
    name: file.name.slice(0, 200),
    mime: file.mime,
    size: file.size,
    position: await nextTrainingAttachmentPosition(db, id),
    added_by: actor.id,
  });
  return error
    ? fail("attach training file", error.message)
    : { ok: true, attachments: await fetchTrainingAttachments(db, id) };
}

/** Adds one resource link (Google Drive/Docs/Sheets/Slides, YouTube, or any https URL). */
export async function addTrainingLink(
  actor: CurrentEmployee,
  id: string,
  link: { label: string; url: string },
): Promise<TrainingResult> {
  const label = link.label.trim().slice(0, 200) || link.url.trim().slice(0, 200);
  const url = link.url.trim();
  if (!/^https?:\/\/\S+$/i.test(url)) return { ok: false, error: "linkInvalid" };
  const db = createServiceClient(actor.id);
  const existing = await loadTraining(db, id);
  if (!existing || existing.archived_at) return { ok: false, error: "notFound" };
  if (!canEditTraining(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  const { error } = await db.from("training_attachments").insert({
    training_id: id,
    kind: "link",
    link_url: url.slice(0, 1000),
    link_label: label,
    position: await nextTrainingAttachmentPosition(db, id),
    added_by: actor.id,
  });
  return error
    ? fail("add training link", error.message)
    : { ok: true, attachments: await fetchTrainingAttachments(db, id) };
}

/** Removes one attachment (file or link) — archived, never deleted. */
export async function removeTrainingAttachment(
  actor: CurrentEmployee,
  id: string,
  attachmentId: string,
): Promise<TrainingResult> {
  const db = createServiceClient(actor.id);
  const existing = await loadTraining(db, id);
  if (!existing || existing.archived_at) return { ok: false, error: "notFound" };
  if (!canEditTraining(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  const { data, error } = await db
    .from("training_attachments")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", attachmentId)
    .eq("training_id", id)
    .is("archived_at", null)
    .select("id");
  if (error) return fail("remove training attachment", error.message);
  return data?.length
    ? { ok: true, attachments: await fetchTrainingAttachments(db, id) }
    : { ok: false, error: "notFound" };
}

/** Saves a new display order for this training's attachments (drag/up-down reordering). */
export async function reorderTrainingAttachments(
  actor: CurrentEmployee,
  id: string,
  orderedIds: string[],
): Promise<TrainingResult> {
  const ids = z.array(z.uuid()).max(500).safeParse(orderedIds);
  if (!ids.success) return { ok: false, error: "generic" };
  const db = createServiceClient(actor.id);
  const existing = await loadTraining(db, id);
  if (!existing || existing.archived_at) return { ok: false, error: "notFound" };
  if (!canEditTraining(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  for (const [position, attachmentId] of ids.data.entries()) {
    const { error } = await db
      .from("training_attachments")
      .update({ position })
      .eq("id", attachmentId)
      .eq("training_id", id);
    if (error) return fail("reorder training attachments", error.message);
  }
  return { ok: true, attachments: await fetchTrainingAttachments(db, id) };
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

/** Puts uploaded pictures on their boxes (same version: part of the same save). */
export async function attachStepImages(
  actor: CurrentEmployee,
  id: string,
  images: { sectionIndex: number; index: number; path: string }[],
): Promise<TrainingResult> {
  const list = z
    .array(
      z.object({
        sectionIndex: z.number().int().min(0).max(19),
        index: z.number().int().min(0).max(49),
        path: z.string().max(500),
      }),
    )
    .max(50)
    .safeParse(images);
  if (!list.success) return { ok: false, error: "generic" };
  const db = createServiceClient(actor.id);
  const existing = await loadTraining(db, id);
  if (!existing || existing.archived_at) return { ok: false, error: "notFound" };
  if (!canEditTraining(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  const sections = readTrainingSections(existing.steps);
  for (const { sectionIndex, index, path } of list.data) {
    if (!sections[sectionIndex]?.[index] || !(await uploaded(db, path, `trainings/${id}/steps/`)))
      return { ok: false, error: "generic" };
    sections[sectionIndex]![index] = { ...sections[sectionIndex]![index]!, image: path };
  }
  const { error } = await db.from("trainings").update({ steps: sections }).eq("id", id);
  return error ? fail("attach step pictures", error.message) : { ok: true };
}

/** A one-time upload link for a picture inserted anywhere in the document editor
 * (not tied to a section/box — the image's final address is just embedded in
 * `docHtml` itself once the upload finishes). */
export async function prepareDocImage(
  actor: CurrentEmployee,
  id: string,
  file: { name: string; size: number; mime: string },
) {
  if (!(DOC_IMAGE_TYPES as readonly string[]).includes(file.mime))
    return { ok: false as const, error: "fileType" as const };
  if (!(file.size > 0) || file.size > DOC_IMAGE_MAX_BYTES)
    return { ok: false as const, error: "fileTooBig" as const };
  const db = createServiceClient(actor.id);
  const existing = await loadTraining(db, id);
  if (!existing || existing.archived_at) return { ok: false as const, error: "notFound" as const };
  if (!canEditTraining(actor, await aiTeamId(db)))
    return { ok: false as const, error: "notAllowed" as const };
  const path = `trainings/${id}/doc/${docImageName(file.name)}`;
  const { data, error } = await db.storage.from(CHAT_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return fail("prepare training doc image", error?.message);
  return { ok: true as const, path: data.path, token: data.token, name: path.split("/").pop()! };
}

const docImageFileName = /^[0-9a-f-]{10,80}\.(jpg|jpeg|png|webp)$/;

/** Serves one doc image to anyone who may read this training (session RLS). */
export async function docImagePath(id: string, name: string): Promise<string | null> {
  if (!uuid.safeParse(id).success || !docImageFileName.test(name)) return null;
  if (!(await readableTraining(id))) return null;
  return `trainings/${id}/doc/${name}`;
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
  const trainingTeamIds = await loadTrainingTeamIds(db, training.id);
  const trainingPeopleIds = await loadTrainingPeopleIds(db, training.id);
  // A department's training can only go to its own audience (departments, or
  // individually added people) — others could not open it to begin with.
  if (trainingTeamIds.length > 0 || trainingPeopleIds.length > 0) {
    if (
      input.teamIds.some((t) => !trainingTeamIds.includes(t)) ||
      !input.employeeIds.every((id) =>
        inTrainingAudience(id, members, trainingTeamIds, trainingPeopleIds),
      )
    )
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
// Super Admin and Management: one list of every training's completion,
// company-wide (owner, 2026-11-26: "let the super admin track that" — the
// per-card Progress a trainer already sees is one training at a time; this is
// all of them in one place, worst gaps first, so a real problem is easy to
// spot instead of buried in a card nobody opens; widened to Management,
// 2026-12-14: "management must know which department which training is
// allocated... who has done... tracking").
//
// "Who must do it" comes from the training's own audience (training_teams /
// training_people — who it was actually given to), not from a formal
// training_assignments row: confirmed against production that nobody uses that
// separate "assign with a due date" flow at all (0 live rows company-wide),
// even though 12 trainings are already given to departments/people and people
// are already completing them. Using assignments here would always show an
// empty tracker, which is exactly what it did before this fix.
// ---------------------------------------------------------------------------

export type TrainingTrackerRow = {
  id: string;
  title: string;
  teamIds: string[];
  assigned: number;
  done: number;
  pending: string[];
};

export async function loadTrainingTracker(
  me: CurrentEmployee,
): Promise<TrainingTrackerRow[] | null> {
  if (!canSeeTrainingTracker(me)) return null;
  const db = createServiceClient(me.id);
  const [trainingRows, teamRows, peopleRows, members] = await Promise.all([
    fetchAll((from, to) =>
      db
        .from("trainings")
        .select("id, title")
        .is("archived_at", null)
        .order("title")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      db
        .from("training_teams")
        .select("training_id, team_id")
        .is("removed_at", null)
        .range(from, to),
    ),
    fetchAll((from, to) =>
      db
        .from("training_people")
        .select("training_id, employee_id")
        .is("removed_at", null)
        .range(from, to),
    ),
    loadMembers(db),
  ]);
  const trainings = trainingRows as { id: string; title: string }[];
  if (trainings.length === 0) return [];
  const teamIdsByTraining = new Map<string, string[]>();
  for (const r of teamRows as { training_id: string; team_id: string }[]) {
    teamIdsByTraining.set(r.training_id, [
      ...(teamIdsByTraining.get(r.training_id) ?? []),
      r.team_id,
    ]);
  }
  const peopleIdsByTraining = new Map<string, string[]>();
  for (const r of peopleRows as { training_id: string; employee_id: string }[]) {
    peopleIdsByTraining.set(r.training_id, [
      ...(peopleIdsByTraining.get(r.training_id) ?? []),
      r.employee_id,
    ]);
  }
  const completionRows = await fetchAll((from, to) =>
    db
      .from("training_completions")
      .select("training_id, employee_id")
      .in(
        "training_id",
        trainings.map((t) => t.id),
      )
      .order("employee_id")
      .range(from, to),
  );
  const doneBy = new Map<string, Set<string>>();
  for (const r of completionRows as { training_id: string; employee_id: string }[]) {
    doneBy.set(r.training_id, (doneBy.get(r.training_id) ?? new Set()).add(r.employee_id));
  }

  const rows: TrainingTrackerRow[] = [];
  for (const t of trainings) {
    const teamIds = teamIdsByTraining.get(t.id) ?? [];
    const peopleIds = peopleIdsByTraining.get(t.id) ?? [];
    const who = audienceOf(teamIds, peopleIds, members);
    if (who.size === 0) continue;
    const done = doneBy.get(t.id) ?? new Set();
    const pending = [...who].filter((id) => !done.has(id));
    rows.push({
      id: t.id,
      title: t.title,
      teamIds,
      assigned: who.size,
      done: who.size - pending.length,
      pending,
    });
  }
  // Worst gaps first — what Management actually needs to act on.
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
  /** Department(s) this training belongs to (migration 7900) — empty = company-wide. */
  teamIds: string[];
  /** Individually added people (migration 8000), alongside the departments above. */
  peopleIds: string[];
  title: string;
  /** A free list of headed cards — the AI & Automation team's own structure. Read
   * only when `docHtml` is empty (a record never opened in the new editor). */
  steps: TrainingSection[];
  /** The continuous document editor's content — sanitized HTML, or "" for a record
   * still on the old section/box shape above. */
  docHtml: string;
  link: string;
  pdfName: string | null;
  hasPdf: boolean;
  version: number;
  archived: boolean;
  updatedBy: string | null;
  updatedAt: string;
  /** New (migration 7600) multi-file/multi-link attachments, in display order —
   * alongside, never replacing, the legacy `pdfName`/`hasPdf`/`link` above. */
  attachments: AttachmentReceipt[];
};

type TrainingAttachmentRow = {
  id: string;
  kind: "file" | "link";
  storage_path: string | null;
  name: string | null;
  mime: string | null;
  size: number | null;
  link_url: string | null;
  link_label: string | null;
  position: number;
  added_by: string;
  archived_at: string | null;
  created_at: string;
};

function liveTrainingAttachments(rows: TrainingAttachmentRow[] | null): AttachmentReceipt[] {
  return (rows ?? [])
    .filter((a) => !a.archived_at)
    .sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at))
    .map((a) => ({
      id: a.id,
      kind: a.kind,
      name: a.name,
      mime: a.mime,
      size: a.size,
      linkUrl: a.link_url,
      linkLabel: a.link_label,
      position: a.position,
      addedBy: a.added_by,
      createdAt: a.created_at,
    }));
}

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
  /** Saved people-groups this editor may reuse (empty for anyone who can't edit). */
  peopleGroups: PeopleGroup[];
  /** Super Admin or Management: may open the company-wide Training tracker. */
  canSeeTracker: boolean;
};

export async function loadTrainingsPage(me: CurrentEmployee): Promise<TrainingsPage> {
  const supabase = await createSessionClient();
  const db = createServiceClient(me.id);
  const [trainingRows, assignmentRows, myDone, aiTeam, members, peopleGroups] = await Promise.all([
    fetchAll((from, to) =>
      supabase
        .from("trainings")
        .select(
          "id, title, steps, doc_html, link, pdf_path, pdf_name, version, archived_at, updated_by, updated_at, training_attachments(id, kind, storage_path, name, mime, size, link_url, link_label, position, added_by, archived_at, created_at), training_teams(team_id, removed_at), training_people(employee_id, removed_at)",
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
    loadPeopleGroups(me),
  ]);

  const trainings: Training[] = (trainingRows as Record<string, unknown>[]).map((s) => ({
    id: s.id as string,
    teamIds:
      (s.training_teams as { team_id: string; removed_at: string | null }[] | null)
        ?.filter((r) => !r.removed_at)
        .map((r) => r.team_id) ?? [],
    peopleIds:
      (s.training_people as { employee_id: string; removed_at: string | null }[] | null)
        ?.filter((r) => !r.removed_at)
        .map((r) => r.employee_id) ?? [],
    title: s.title as string,
    steps: readTrainingSections(s.steps),
    docHtml: (s.doc_html as string | null) ?? "",
    link: s.link as string,
    pdfName: s.pdf_name as string | null,
    hasPdf: Boolean(s.pdf_path),
    version: s.version as number,
    archived: Boolean(s.archived_at),
    updatedBy: s.updated_by as string | null,
    updatedAt: s.updated_at as string,
    attachments: liveTrainingAttachments(s.training_attachments as TrainingAttachmentRow[] | null),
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
    peopleGroups,
    canSeeTracker: canSeeTrainingTracker(me),
  };
}
