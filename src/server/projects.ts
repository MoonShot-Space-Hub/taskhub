import "server-only";
import { z } from "zod";
import { earliestNewTaskDate } from "@/lib/dates";
import { taskLink } from "@/lib/notifications";
import { canAssignTo } from "@/lib/permissions";
import { canEditProject, canSeeProject, isProjectsMember, subTaskAction } from "@/lib/projects";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { createSessionClient } from "@/lib/supabase/server";
import { loadDirectory } from "./directory";
import type { TaskStatus } from "@/lib/tasks/model";
import { REPEATS, type Repeat } from "@/lib/tasks/repeat";
import type { BoardProjectTask } from "@/lib/tasks/views";
import { cleanFlow, hasFlow, type WorkFlow } from "@/lib/work-flow";
import { notify } from "./notify";
import { loadPeopleFacts } from "./people-facts";
import { changeStatus } from "./tasks";

/**
 * Projects for every team (Version 1.4): Project → Tasks → Sub tasks. Sub tasks are real
 * tasks (tasks.project_task_id), so they show in the person's Tasks tab, get reminders
 * and "Mark done" updates the project. Each project belongs to a team; who may change it
 * is canEditProject (src/lib/projects.ts). Writes: zod → rules → service-role client.
 */

export type ProjectError =
  | "notAllowed"
  | "notFound"
  | "titleRequired"
  | "personRequired"
  | "dates"
  | "teamRequired"
  | "blockerRequired"
  | "statusNotAllowed"
  | "taskNotAllowed"
  | "generic";
export type ProjectResult = { ok: true; id?: string } | { ok: false; error: ProjectError };

type Db = ReturnType<typeof createServiceClient>;
const uuid = z.uuid();
const STATUSES = ["not_started", "in_progress", "blocked", "on_hold", "done", "cancelled"] as const;
export type ProjectStatus = (typeof STATUSES)[number];
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export async function projectsTeamId(db: Db): Promise<string | null> {
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", "projects_team")
    .maybeSingle<{ value: string }>();
  return typeof data?.value === "string" && uuid.safeParse(data.value).success ? data.value : null;
}

/**
 * The actor may change this team's projects, and may give work to every named person
 * (the normal "assign to" rule; in the AI Automation team its members still give work
 * to each other, as before).
 */
async function check(
  db: Db,
  actor: CurrentEmployee,
  teamId: string | null,
  people: (string | null)[],
) {
  const firstTeam = await projectsTeamId(db);
  if (!teamId || !canEditProject(actor, teamId, firstTeam)) {
    return { ok: false as const, error: "notAllowed" as const };
  }
  const ids = people.filter((x): x is string => Boolean(x));
  if (ids.length) {
    const facts = await loadPeopleFacts(db, ids);
    const asBefore = teamId === firstTeam && isProjectsMember(actor, firstTeam);
    const ok = (id: string) => {
      const person = facts.get(id);
      if (!person) return false;
      return canAssignTo(actor, person) || (asBefore && isProjectsMember(person, firstTeam));
    };
    if (!ids.every(ok)) return { ok: false as const, error: "personRequired" as const };
  }
  return { ok: true as const, teamId };
}

/** The team of a project (null when it does not exist). */
async function teamOfProject(db: Db, projectId: string): Promise<string | null> {
  const { data } = await db
    .from("projects")
    .select("team_id")
    .eq("id", projectId)
    .maybeSingle<{ team_id: string | null }>();
  return data?.team_id ?? null;
}

/** The team of a project task (through its project). */
async function teamOfProjectTask(db: Db, projectTaskId: string): Promise<string | null> {
  const { data } = await db
    .from("project_tasks")
    .select("project:projects!inner(team_id)")
    .eq("id", projectTaskId)
    .maybeSingle<{ project: { team_id: string | null } }>();
  return data?.project.team_id ?? null;
}

function fail(what: string, message?: string): { ok: false; error: ProjectError } {
  console.error(`Could not ${what}:`, message);
  return { ok: false, error: "generic" };
}

function firstError(error: z.ZodError): ProjectError {
  const message = error.issues[0]?.message;
  return message === "titleRequired" || message === "personRequired" ? message : "generic";
}

// ---------------------------------------------------------------------------
// Project
// ---------------------------------------------------------------------------

export const projectInput = z.object({
  id: uuid.nullable().default(null),
  /** The team for a new project (an existing project keeps its team). */
  teamId: uuid.nullable().default(null),
  name: z.string().trim().min(1, "titleRequired").max(200),
  details: z.string().trim().max(2000).default(""),
  ownerId: uuid.nullable().default(null),
  status: z.enum(STATUSES).default("not_started"),
  startDate: isoDate.nullable().default(null),
  endDate: isoDate.nullable().default(null),
  /** Optional: the SOP this project follows, and its way of working (Goal → … → Deliver). */
  sopId: uuid.nullable().default(null),
  flow: z.record(z.string(), z.unknown()).default({}),
});

const datesOk = (d: { startDate: string | null; endDate: string | null }) =>
  !d.startDate || !d.endDate || d.endDate >= d.startDate;

export async function saveProject(
  actor: CurrentEmployee,
  raw: z.input<typeof projectInput>,
): Promise<ProjectResult> {
  const parsed = projectInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const input = parsed.data;
  if (!datesOk(input)) return { ok: false, error: "dates" };
  const db = createServiceClient(actor.id);
  const teamId = input.id ? await teamOfProject(db, input.id) : input.teamId;
  if (!input.id && !teamId) return { ok: false, error: "teamRequired" };
  const allowed = await check(db, actor, teamId, [input.ownerId]);
  if (!allowed.ok) return allowed;
  if (input.sopId) {
    const { data: sop } = await db
      .from("sops")
      .select("id")
      .eq("id", input.sopId)
      .is("archived_at", null)
      .maybeSingle();
    if (!sop) return { ok: false, error: "notFound" };
  }
  const row = {
    name: input.name,
    details: input.details,
    owner_id: input.ownerId,
    status: input.status,
    start_date: input.startDate,
    end_date: input.endDate,
    // Only sent when used, so saving works even before migration 3900 is applied.
    ...(input.sopId ? { sop_id: input.sopId } : {}),
    ...(hasFlow(cleanFlow(input.flow)) ? { flow: cleanFlow(input.flow) } : {}),
  };
  const { data, error } = input.id
    ? await db
        .from("projects")
        .update(row)
        .eq("id", input.id)
        .is("archived_at", null)
        .select("id")
        .maybeSingle<{ id: string }>()
    : await db
        .from("projects")
        .insert({ ...row, team_id: allowed.teamId, created_by: actor.id })
        .select("id")
        .single<{ id: string }>();
  if (error) return fail("save project", error.message);
  if (!data) return { ok: false, error: "notFound" };
  return { ok: true, id: data.id };
}

export async function archiveProject(
  actor: CurrentEmployee,
  projectId: string,
): Promise<ProjectResult> {
  if (!uuid.safeParse(projectId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const allowed = await check(db, actor, await teamOfProject(db, projectId), []);
  if (!allowed.ok) return allowed;
  const { data } = await db
    .from("projects")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", projectId)
    .is("archived_at", null)
    .select("id");
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

// ---------------------------------------------------------------------------
// Task of a project
// ---------------------------------------------------------------------------

export const projectTaskInput = z.object({
  id: uuid.nullable().default(null),
  projectId: uuid,
  /** Required (owner, 2026-11-23: the task name, never "Task for <name>"). */
  title: z.string().trim().min(1, "titleRequired").max(300),
  ownerId: uuid.nullable().default(null),
  status: z.enum(STATUSES).default("not_started"),
  startDate: isoDate.nullable().default(null),
  endDate: isoDate.nullable().default(null),
});

export async function saveProjectTask(
  actor: CurrentEmployee,
  raw: z.input<typeof projectTaskInput>,
): Promise<ProjectResult> {
  const parsed = projectTaskInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const input = parsed.data;
  const db = createServiceClient(actor.id);
  const allowed = await check(db, actor, await teamOfProject(db, input.projectId), [input.ownerId]);
  if (!allowed.ok) return allowed;
  const { data: project } = await db
    .from("projects")
    .select("id")
    .eq("id", input.projectId)
    .is("archived_at", null)
    .maybeSingle();
  if (!project) return { ok: false, error: "notFound" };

  if (!datesOk(input)) return { ok: false, error: "dates" };
  const row = {
    title: input.title,
    owner_id: input.ownerId,
    status: input.status,
    start_date: input.startDate,
    end_date: input.endDate,
  };
  if (input.id) {
    const { data, error } = await db
      .from("project_tasks")
      .update(row)
      .eq("id", input.id)
      .eq("project_id", input.projectId)
      .select("id");
    if (error) return fail("save project task", error.message);
    return data?.length ? { ok: true, id: input.id } : { ok: false, error: "notFound" };
  }
  const { count } = await db
    .from("project_tasks")
    .select("id", { count: "exact", head: true })
    .eq("project_id", input.projectId);
  const { data, error } = await db
    .from("project_tasks")
    .insert({ ...row, project_id: input.projectId, position: count ?? 0, created_by: actor.id })
    .select("id")
    .single<{ id: string }>();
  if (error || !data) return fail("add project task", error?.message);
  return { ok: true, id: data.id };
}

export async function archiveProjectTask(
  actor: CurrentEmployee,
  id: string,
): Promise<ProjectResult> {
  if (!uuid.safeParse(id).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const allowed = await check(db, actor, await teamOfProjectTask(db, id), []);
  if (!allowed.ok) return allowed;
  const { data } = await db
    .from("project_tasks")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", id)
    .is("archived_at", null)
    .select("id");
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

// ---------------------------------------------------------------------------
// Sub task = a real task (person, start date SD, end date ED, status)
// ---------------------------------------------------------------------------

export const subTaskInput = z.object({
  id: uuid.nullable().default(null),
  projectTaskId: uuid,
  /** Required (owner, 2026-11-23: the task name, never "Task for <name>"). */
  title: z.string().trim().min(1, "titleRequired").max(300),
  ownerId: z.uuid("personRequired"),
  startDate: isoDate,
  endDate: isoDate,
  status: z.enum(STATUSES).default("not_started"),
  /** Repeat daily / weekly / monthly: when it is Done, the next one is made. */
  repeat: z.enum(REPEATS).default("none"),
  /** Needed when the status becomes "Blocked" (same rule as everywhere else). */
  blocker: z.string().trim().max(1000).default(""),
});

export async function saveSubTask(
  actor: CurrentEmployee,
  raw: z.input<typeof subTaskInput>,
): Promise<ProjectResult> {
  const parsed = subTaskInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const input = parsed.data;
  if (input.endDate < input.startDate) return { ok: false, error: "dates" };
  const db = createServiceClient(actor.id);
  const allowed = await check(db, actor, await teamOfProjectTask(db, input.projectTaskId), [
    input.ownerId,
  ]);
  if (!allowed.ok) return allowed;

  const { data: parent } = await db
    .from("project_tasks")
    .select("id, title, project:projects!inner(name, archived_at)")
    .eq("id", input.projectTaskId)
    .is("archived_at", null)
    .maybeSingle<{
      id: string;
      title: string;
      project: { name: string; archived_at: string | null };
    }>();
  if (!parent || parent.project.archived_at) return { ok: false, error: "notFound" };

  const row = {
    title: input.title,
    owner_id: input.ownerId,
    team_id: allowed.teamId,
    start_date: input.startDate,
    due_date: input.endDate,
    repeat: input.repeat,
  };

  if (input.id) {
    const { data: before } = await db
      .from("tasks")
      .select("id, owner_id, project_task_id, status")
      .eq("id", input.id)
      .maybeSingle<{
        id: string;
        owner_id: string;
        project_task_id: string | null;
        status: ProjectStatus;
      }>();
    if (!before || before.project_task_id !== input.projectTaskId)
      return { ok: false, error: "notFound" };
    const { error } = await db.from("tasks").update(row).eq("id", input.id);
    if (error) return fail("save sub task", error.message);
    // A new status goes through the normal task rules (who may, reason, alerts, repeat).
    if (input.status !== before.status) {
      const changed = await setSubTaskStatus(actor, input.id, input.status, input.blocker);
      if (!changed.ok) return changed;
    }
    if (before.owner_id !== input.ownerId) {
      await notify(db, actor.id, [
        {
          to: input.ownerId,
          kind: "task_assigned",
          link: taskLink(input.id),
          params: { from: actor.name, task: input.title, date: input.endDate },
        },
      ]);
    }
    return { ok: true, id: input.id };
  }

  if (input.endDate < earliestNewTaskDate()) return { ok: false, error: "dates" };
  const { data, error } = await db
    .from("tasks")
    .insert({
      ...row,
      created_by: actor.id,
      project_task_id: input.projectTaskId,
      details: `${parent.project.name} › ${parent.title}`,
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !data) return fail("add sub task", error?.message);
  if (input.ownerId !== actor.id) {
    await notify(db, actor.id, [
      {
        to: input.ownerId,
        kind: "task_assigned",
        link: taskLink(data.id),
        params: { from: actor.name, task: input.title, date: input.endDate },
      },
    ]);
  }
  return { ok: true, id: data.id };
}

/** Bring an archived project or project task back. */
export async function restoreProjectItem(
  actor: CurrentEmployee,
  level: "project" | "task",
  id: string,
): Promise<ProjectResult> {
  if (!uuid.safeParse(id).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const team = level === "project" ? await teamOfProject(db, id) : await teamOfProjectTask(db, id);
  const allowed = await check(db, actor, team, []);
  if (!allowed.ok) return allowed;
  const { data } = await db
    .from(level === "project" ? "projects" : "project_tasks")
    .update({ archived_at: null })
    .eq("id", id)
    .not("archived_at", "is", null)
    .select("id");
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

// ---------------------------------------------------------------------------
// One-tap status tag (project, task or sub task)
// ---------------------------------------------------------------------------

export async function setProjectStatus(
  actor: CurrentEmployee,
  level: "project" | "task" | "sub",
  id: string,
  status: ProjectStatus,
  blocker = "",
): Promise<ProjectResult> {
  if (!uuid.safeParse(id).success || !STATUSES.includes(status))
    return { ok: false, error: "generic" };
  // Sub tasks are real tasks: the person's own task rules apply, not project membership.
  if (level === "sub") return setSubTaskStatus(actor, id, status, blocker);
  const db = createServiceClient(actor.id);
  const team = level === "project" ? await teamOfProject(db, id) : await teamOfProjectTask(db, id);
  const allowed = await check(db, actor, team, []);
  if (!allowed.ok) return allowed;
  const query =
    level === "project"
      ? db.from("projects").update({ status }).eq("id", id).is("archived_at", null)
      : db.from("project_tasks").update({ status }).eq("id", id).is("archived_at", null);
  const { data, error } = await query.select("id");
  if (error) return fail("change status", error.message);
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

/** Change a sub task's status through changeStatus (same checks and alerts as Tasks). */
async function setSubTaskStatus(
  actor: CurrentEmployee,
  id: string,
  to: ProjectStatus,
  blocker: string,
): Promise<ProjectResult> {
  const db = createServiceClient(actor.id);
  const { data: task } = await db
    .from("tasks")
    .select("status, project_task_id")
    .eq("id", id)
    .maybeSingle<{ status: ProjectStatus; project_task_id: string | null }>();
  if (!task?.project_task_id) return { ok: false, error: "notFound" };
  if (task.status === to) return { ok: true };
  const action = subTaskAction(task.status, to);
  if (!action) return { ok: false, error: "statusNotAllowed" };
  const result = await changeStatus(actor, id, action, blocker);
  if (result.ok) return { ok: true };
  return {
    ok: false,
    error:
      result.error === "notAllowed"
        ? "taskNotAllowed"
        : result.error === "notFound" || result.error === "blockerRequired"
          ? result.error
          : "generic",
  };
}

// ---------------------------------------------------------------------------
// Read (after the permission check; sub tasks of every person in the team)
// ---------------------------------------------------------------------------

export type SubTask = {
  id: string;
  code: string;
  repeat: Repeat;
  title: string;
  ownerId: string;
  startDate: string | null;
  endDate: string;
  status: ProjectStatus;
  createdAt: string;
};
export type ProjectTask = {
  id: string;
  title: string;
  ownerId: string | null;
  status: ProjectStatus;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
  subTasks: SubTask[];
};
export type Milestone = { id: string; title: string; dueDate: string; done: boolean };

export type Project = {
  id: string;
  srNo: number;
  name: string;
  details: string;
  ownerId: string | null;
  status: ProjectStatus;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
  /** The SOP it follows (optional). */
  sopId: string | null;
  /** Its way of working, only the filled steps (optional). */
  flow: WorkFlow;
  tasks: ProjectTask[];
  /** Key dates (◆ on the Timeline), soonest first. */
  milestones: Milestone[];
};

export type ArchivedProjectItem = {
  level: "project" | "task";
  id: string;
  name: string;
  /** For a task: its project. */
  parent: string;
  archivedAt: string;
};

/**
 * One team's projects (the page shows one team at a time). The service client reads,
 * so canSeeProject decides first: the same rule as can_see_project_for in the database.
 */
export async function loadProjects(
  me: CurrentEmployee,
  teamId: string | null,
): Promise<{
  canSee: boolean;
  canEdit: boolean;
  projects: Project[];
  archived: ArchivedProjectItem[];
}> {
  const db = createServiceClient(me.id);
  if (!teamId || !canSeeProject(me, teamId)) {
    return { canSee: false, canEdit: false, projects: [], archived: [] };
  }
  const firstTeam = await projectsTeamId(db);

  const [
    { data: projects },
    { data: tasks },
    { data: subs },
    { data: oldProjects },
    { data: oldTasks },
    { data: milestones },
  ] = await Promise.all([
    loadTeamProjects(db, teamId),
    db
      .from("project_tasks")
      .select(
        "id, project_id, title, owner_id, status, position, start_date, end_date, created_at, project:projects!inner(team_id)",
      )
      .eq("project.team_id", teamId)
      .is("archived_at", null)
      .order("position"),
    fetchAll((from, to) =>
      db
        .from("tasks")
        // Only this team's sub tasks — this used to read every project sub task in the
        // company (thousands, growing with each repeat) on every Projects page load.
        .select(
          "id, code, title, owner_id, start_date, due_date, status, created_at, project_task_id, repeat, project_task:project_tasks!inner(project:projects!inner(team_id))",
        )
        .eq("project_task.project.team_id", teamId)
        .neq("status", "cancelled")
        .order("start_date", { nullsFirst: true })
        .order("id")
        .range(from, to),
    ).then((data) => ({ data })),
    db
      .from("projects")
      .select("id, sr_no, name, archived_at")
      .eq("team_id", teamId)
      .not("archived_at", "is", null)
      .order("archived_at", { ascending: false })
      .limit(500),
    db
      .from("project_tasks")
      .select("id, title, archived_at, project:projects!inner(name, archived_at, team_id)")
      .not("archived_at", "is", null)
      .is("project.archived_at", null)
      .eq("project.team_id", teamId)
      .order("archived_at", { ascending: false })
      .limit(500),
    db
      .from("project_milestones")
      .select("id, project_id, title, due_date, done_at, project:projects!inner(team_id)")
      .eq("project.team_id", teamId)
      .is("removed_at", null)
      .order("due_date"),
  ]);
  // Grouped once, instead of scanning every sub task for every main task.
  const subsByTask = new Map<string, NonNullable<typeof subs>>();
  for (const s of subs ?? []) {
    const key = s.project_task_id as string;
    const list = subsByTask.get(key);
    if (list) list.push(s);
    else subsByTask.set(key, [s]);
  }

  return {
    canSee: true,
    canEdit: canEditProject(me, teamId, firstTeam),
    archived: [
      ...(oldProjects ?? []).map((p) => ({
        level: "project" as const,
        id: p.id as string,
        name: p.name as string,
        parent: "",
        archivedAt: p.archived_at as string,
      })),
      ...(oldTasks ?? []).map((x) => ({
        level: "task" as const,
        id: x.id as string,
        name: x.title as string,
        parent: (x.project as unknown as { name: string }).name,
        archivedAt: x.archived_at as string,
      })),
    ],
    // SR NO = 1, 2, 3… in the order projects were added, with no gaps when one is
    // archived or deleted (the database number keeps counting; people see a clean list).
    projects: (projects ?? []).map((p, index) => ({
      id: p.id as string,
      srNo: index + 1,
      name: p.name as string,
      details: p.details as string,
      ownerId: p.owner_id as string | null,
      status: p.status as ProjectStatus,
      startDate: p.start_date as string | null,
      endDate: p.end_date as string | null,
      createdAt: p.created_at as string,
      sopId: ((p as { sop_id?: string | null }).sop_id as string | null) ?? null,
      flow: cleanFlow((p as { flow?: unknown }).flow),
      milestones: (milestones ?? [])
        .filter((m) => m.project_id === p.id)
        .map((m) => ({
          id: m.id as string,
          title: m.title as string,
          dueDate: m.due_date as string,
          done: m.done_at !== null,
        })),
      tasks: (tasks ?? [])
        .filter((t) => t.project_id === p.id)
        .map((t) => ({
          id: t.id as string,
          title: t.title as string,
          ownerId: t.owner_id as string | null,
          status: t.status as ProjectStatus,
          startDate: t.start_date as string | null,
          endDate: t.end_date as string | null,
          createdAt: t.created_at as string,
          subTasks: (subsByTask.get(t.id as string) ?? []).map((s) => ({
            id: s.id as string,
            code: s.code as string,
            repeat: (s.repeat as Repeat) ?? "none",
            title: s.title as string,
            ownerId: s.owner_id as string,
            startDate: s.start_date as string | null,
            endDate: s.due_date as string,
            status: s.status as ProjectStatus,
            createdAt: s.created_at as string,
          })),
        })),
    })),
  };
}

/**
 * Teams whose projects this person may open, and the one to show first: their own
 * team (or the team they lead), else the AI Automation team, else the first one.
 */
export async function projectTeamChoices(me: CurrentEmployee): Promise<{
  teams: { id: string; slug: string; name: string; canEdit: boolean }[];
  defaultTeamId: string | null;
}> {
  const db = createServiceClient(me.id);
  const [{ teams }, firstTeam] = await Promise.all([loadDirectory(), projectsTeamId(db)]);
  const visible = teams
    .filter((t) => !t.isHidden && canSeeProject(me, t.id))
    .map((t) => ({
      id: t.id,
      slug: t.slug,
      name: t.name,
      canEdit: canEditProject(me, t.id, firstTeam),
    }));
  const preferred = [...me.leadTeamIds, me.mainTeamId, ...me.teamIds, firstTeam];
  const defaultTeamId =
    preferred.find((id) => id && visible.some((t) => t.id === id)) ?? visible[0]?.id ?? null;
  return { teams: visible, defaultTeamId };
}

// ---------------------------------------------------------------------------
// Milestones: key dates in a project (◆ on the Timeline). Same writers as the project.
// ---------------------------------------------------------------------------

export const milestoneInput = z.object({
  id: uuid.nullable().default(null),
  projectId: uuid,
  title: z.string().trim().min(1, "titleRequired").max(120),
  dueDate: isoDate,
});

export async function saveMilestone(
  actor: CurrentEmployee,
  raw: z.input<typeof milestoneInput>,
): Promise<ProjectResult> {
  const parsed = milestoneInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const input = parsed.data;
  const db = createServiceClient(actor.id);
  const allowed = await check(db, actor, await teamOfProject(db, input.projectId), []);
  if (!allowed.ok) return allowed;
  const row = { title: input.title, due_date: input.dueDate };
  const { data, error } = input.id
    ? await db
        .from("project_milestones")
        .update(row)
        .eq("id", input.id)
        .eq("project_id", input.projectId)
        .is("removed_at", null)
        .select("id")
        .maybeSingle<{ id: string }>()
    : await db
        .from("project_milestones")
        .insert({ ...row, project_id: input.projectId, created_by: actor.id })
        .select("id")
        .single<{ id: string }>();
  if (error) return fail("save milestone", error.message);
  if (!data) return { ok: false, error: "notFound" };
  return { ok: true, id: data.id };
}

/** Tick a milestone as reached (or untick it). */
export async function setMilestoneDone(
  actor: CurrentEmployee,
  id: string,
  done: boolean,
): Promise<ProjectResult> {
  return changeMilestone(actor, id, {
    done_at: done ? new Date().toISOString() : null,
    done_by: done ? actor.id : null,
  });
}

/** Hide a milestone added by mistake (kept in the database). */
export async function removeMilestone(actor: CurrentEmployee, id: string): Promise<ProjectResult> {
  return changeMilestone(actor, id, { removed_at: new Date().toISOString() });
}

async function changeMilestone(
  actor: CurrentEmployee,
  id: string,
  changes: Record<string, string | null>,
): Promise<ProjectResult> {
  if (!uuid.safeParse(id).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data: milestone } = await db
    .from("project_milestones")
    .select("project_id")
    .eq("id", id)
    .is("removed_at", null)
    .maybeSingle<{ project_id: string }>();
  if (!milestone) return { ok: false, error: "notFound" };
  const allowed = await check(db, actor, await teamOfProject(db, milestone.project_id), []);
  if (!allowed.ok) return allowed;
  const { error } = await db.from("project_milestones").update(changes).eq("id", id);
  return error ? fail("change milestone", error.message) : { ok: true };
}

/**
 * Repeat for a sub task, or for all open sub tasks of a project task (one tap in the
 * status menu). Same writers as the project; the task history records the change.
 */
export async function setProjectRepeat(
  actor: CurrentEmployee,
  level: "task" | "sub",
  id: string,
  repeat: Repeat,
): Promise<ProjectResult> {
  if (!uuid.safeParse(id).success || !REPEATS.includes(repeat)) {
    return { ok: false, error: "generic" };
  }
  const db = createServiceClient(actor.id);
  const projectTaskId =
    level === "task"
      ? id
      : ((
          await db
            .from("tasks")
            .select("project_task_id")
            .eq("id", id)
            .maybeSingle<{ project_task_id: string | null }>()
        ).data?.project_task_id ?? null);
  if (!projectTaskId) return { ok: false, error: "notFound" };
  const allowed = await check(db, actor, await teamOfProjectTask(db, projectTaskId), []);
  if (!allowed.ok) return allowed;
  const query = db.from("tasks").update({ repeat }).eq("project_task_id", projectTaskId);
  const { error } =
    level === "sub"
      ? await query.eq("id", id)
      : await query.not("status", "in", "(done,cancelled)");
  return error ? fail("set repeat", error.message) : { ok: true };
}

export type CalendarProjectTask = {
  id: string;
  title: string;
  project: string;
  status: ProjectStatus;
  startDate: string | null;
  endDate: string | null;
};

/** A person's project tasks with dates, for the calendar (only what the viewer may see). */
export async function loadProjectTasksOf(ownerId: string): Promise<CalendarProjectTask[]> {
  const supabase = await createSessionClient();
  const { data, error } = await supabase
    .from("project_tasks")
    .select("id, title, status, start_date, end_date, project:projects!inner(name, archived_at)")
    .eq("owner_id", ownerId)
    .is("archived_at", null)
    .is("project.archived_at", null)
    .neq("status", "cancelled")
    .limit(500);
  if (error) {
    console.error("Could not load project tasks for the calendar:", error.message);
    return [];
  }
  return (data ?? [])
    .map((r) => ({
      id: r.id as string,
      title: r.title as string,
      project: (r.project as unknown as { name: string }).name,
      status: r.status as ProjectStatus,
      startDate: r.start_date as string | null,
      endDate: r.end_date as string | null,
    }))
    .filter((r) => r.startDate || r.endDate);
}

/**
 * A person's own project tasks for the Tasks Board (Employee/HOD — owner, 2026-12-02:
 * "board i want there general task and project task also on board so i can have track
 * of what im doing"). Unlike `loadProjectTasksOf` above (the Calendar), this keeps
 * undated items too — the Board should show every project task the person owns.
 */
export async function loadMyProjectTasks(ownerId: string): Promise<BoardProjectTask[]> {
  const supabase = await createSessionClient();
  const { data, error } = await supabase
    .from("project_tasks")
    .select(
      "id, project_id, title, status, start_date, end_date, updated_at, project:projects!inner(name, archived_at)",
    )
    .eq("owner_id", ownerId)
    .is("archived_at", null)
    .is("project.archived_at", null)
    .neq("status", "cancelled")
    .limit(500);
  if (error) {
    console.error("Could not load project tasks for the board:", error.message);
    return [];
  }
  return (data ?? []).map((r) => ({
    id: r.id as string,
    title: r.title as string,
    projectId: r.project_id as string,
    project: (r.project as unknown as { name: string }).name,
    status: r.status as TaskStatus,
    dueDate: (r.end_date as string | null) ?? (r.start_date as string | null),
    updatedAt: r.updated_at as string,
  }));
}

export type ProjectChoice = {
  id: string;
  name: string;
  team: string;
  /** Main tasks (open), where a sub task can be added. */
  tasks: { id: string; title: string }[];
};

/**
 * Add task → "Project work": the projects this person may change, each with its open
 * main tasks (to add a sub task under one, or a new main task to the project).
 */
export async function loadProjectChoices(me: CurrentEmployee): Promise<ProjectChoice[]> {
  const db = createServiceClient(me.id);
  const [firstTeam, { teams }] = await Promise.all([projectsTeamId(db), loadDirectory()]);
  const { data: projects } = await db
    .from("projects")
    .select("id, name, team_id")
    .is("archived_at", null)
    .not("status", "in", "(done,cancelled)")
    .order("name");
  const mine = (projects ?? []).filter((p) =>
    canEditProject(me, p.team_id as string | null, firstTeam),
  );
  if (mine.length === 0) return [];
  const { data: tasks } = await db
    .from("project_tasks")
    .select("id, title, project_id")
    .in(
      "project_id",
      mine.map((p) => p.id as string),
    )
    .is("archived_at", null)
    .not("status", "in", "(done,cancelled)")
    .order("position");
  return mine.map((p) => ({
    id: p.id as string,
    name: p.name as string,
    team: teams.find((x) => x.id === p.team_id)?.name ?? "",
    tasks: (tasks ?? [])
      .filter((t) => t.project_id === p.id)
      .map((t) => ({ id: t.id as string, title: t.title as string })),
  }));
}

const PROJECT_COLUMNS =
  "id, sr_no, name, details, owner_id, status, start_date, end_date, created_at";

/**
 * A team's open projects. Reads the optional SOP / way-of-working columns too, but if
 * the database does not have them yet (migration not applied), still returns every
 * project without them — projects must never disappear because of a newer field.
 * Default order is alphabetical by name (owner, 2026-12-01/02) — was creation order
 * (`sr_no`), which `project.srNo` still carries for anywhere else that shows it.
 */
async function loadTeamProjects(db: Db, teamId: string) {
  const base = () =>
    db.from("projects").select(PROJECT_COLUMNS).eq("team_id", teamId).is("archived_at", null);
  const full = await db
    .from("projects")
    .select(`${PROJECT_COLUMNS}, sop_id, flow`)
    .eq("team_id", teamId)
    .is("archived_at", null)
    .order("name");
  if (!full.error) return full;
  console.error("Projects: reading without the newer columns:", full.error.message);
  return base().order("name");
}
