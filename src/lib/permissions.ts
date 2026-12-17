/**
 * MV Connect permission rules — the ONE place they live in TypeScript.
 * Mirrored in the database (supabase/migrations: can_assign_to_for, can_see_task_for,
 * can_manage_task_for, employees_guard_access_level). Every server action checks these
 * before writing; Row Level Security checks again. Never trust the client or the AI.
 *
 * Pure functions on plain data so they are easy to test for every access level.
 */

/**
 * Stored codes → names people see (owner's order, 2026-10-16):
 * MEMBER = Employee (HOD = MEMBER who leads a team) · MANAGER = Manager · ADMIN = HR Admin ·
 * FOUNDER = Admin · SUPER_ADMIN = Super Admin. SYSTEM is the hidden company account.
 */
export const ACCESS_LEVELS = [
  "SUPER_ADMIN",
  "FOUNDER",
  "MANAGER",
  "ADMIN",
  "MEMBER",
  "SYSTEM",
] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];

/** Stored level plus "LEAD" for a MEMBER who leads at least one team. */
export type EffectiveLevel = AccessLevel | "LEAD";

export type Person = {
  id: string;
  accessLevel: AccessLevel;
  active: boolean;
  isHidden: boolean;
  /** Main team + extra teams. */
  teamIds: readonly string[];
  /** Teams this person leads. */
  leadTeamIds: readonly string[];
};

export type TaskFacts = {
  ownerId: string;
  createdById: string;
  teamId: string;
  ownerLevel: AccessLevel;
};

export type Settings = {
  membersSeeTeamTasks: boolean;
};

export function effectiveLevel(
  person: Pick<Person, "accessLevel" | "leadTeamIds">,
): EffectiveLevel {
  if (person.accessLevel === "MEMBER" && person.leadTeamIds.length > 0) return "LEAD";
  return person.accessLevel;
}

/** Super Admin, Admin, Manager, HR Admin and the system account see everything company-wide. */
export function hasCompanyView(person: Pick<Person, "accessLevel" | "active">): boolean {
  return (
    person.active &&
    ["SUPER_ADMIN", "FOUNDER", "MANAGER", "ADMIN", "SYSTEM"].includes(person.accessLevel)
  );
}

/** Admin (FOUNDER) or Super Admin: the top of the company. */
export function isTopLevel(person: Pick<Person, "accessLevel" | "active">): boolean {
  return (
    person.active && (person.accessLevel === "FOUNDER" || person.accessLevel === "SUPER_ADMIN")
  );
}

const overlaps = (a: readonly string[], b: readonly string[]) => a.some((x) => b.includes(x));

// ---------------------------------------------------------------------------
// Switch view (owner, 2026-11-24)
// ---------------------------------------------------------------------------

/** Only the Super Admin may switch to view/act as someone else. */
export function canSwitchAccount(actor: Pick<Person, "accessLevel" | "active">): boolean {
  return actor.active && actor.accessLevel === "SUPER_ADMIN";
}

/** Who the Super Admin may switch to: any other active, non-hidden person. */
export function canBeSwitchedTo(
  target: Pick<Person, "accessLevel" | "active" | "isHidden">,
): boolean {
  return (
    target.active &&
    !target.isHidden &&
    target.accessLevel !== "SUPER_ADMIN" &&
    target.accessLevel !== "SYSTEM"
  );
}

/** Access levels the Super Admin may let a person switch into themselves — never
 * Super Admin itself, so there is always exactly one real Super Admin. */
export const SWITCHABLE_LEVELS: AccessLevel[] = ["FOUNDER", "MANAGER", "ADMIN", "MEMBER"];

/** The owner's own order: Employee → HOD → Manager → HR Admin → Admin → Super Admin. */
export const LEVEL_DISPLAY_ORDER: EffectiveLevel[] = [
  "MEMBER",
  "LEAD",
  "MANAGER",
  "ADMIN",
  "FOUNDER",
  "SUPER_ADMIN",
];

/** Only the Super Admin gives out extra, switchable access levels. */
export function canGrantRoles(actor: Pick<Person, "accessLevel" | "active">): boolean {
  return isSuperAdmin(actor);
}

/** Who may be given extra, switchable roles: the same people who may be switched to. */
export const canBeGrantedRoles = canBeSwitchedTo;

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

/** See task: company view all · own + given · LEAD their teams · MEMBER their teams if setting on. */
export function canSeeTask(actor: Person, task: TaskFacts, settings: Settings): boolean {
  if (!actor.active) return false;
  if (hasCompanyView(actor)) return true;
  if (task.ownerId === actor.id || task.createdById === actor.id) return true;
  if (actor.leadTeamIds.includes(task.teamId)) return true;
  return settings.membersSeeTeamTasks && actor.teamIds.includes(task.teamId);
}

/**
 * Create / assign to:
 * SUPER_ADMIN anyone · FOUNDER (Admin) anyone but Super Admin · MANAGER anyone but
 * Admins / Super Admin · ADMIN (HR Admin) members, leads, HR admins ·
 * LEAD self + members of their teams · MEMBER self only. Never hidden or switched-off people.
 */
export function canAssignTo(actor: Person, target: Person): boolean {
  if (!actor.active || !target.active) return false;
  if (actor.id === target.id) return true;
  if (target.isHidden) return false;

  switch (effectiveLevel(actor)) {
    case "SUPER_ADMIN":
      return true;
    case "FOUNDER":
      return target.accessLevel !== "SUPER_ADMIN";
    case "MANAGER":
      return target.accessLevel !== "FOUNDER" && target.accessLevel !== "SUPER_ADMIN";
    case "ADMIN":
    case "SYSTEM":
      return target.accessLevel === "MEMBER" || target.accessLevel === "ADMIN";
    case "LEAD":
      return target.accessLevel === "MEMBER" && overlaps(target.teamIds, actor.leadTeamIds);
    default:
      return false;
  }
}

/**
 * Change due date, priority, reassign, hold, cancel:
 * SUPER_ADMIN all · FOUNDER all but Super Admin's · MANAGER all but Admins' / Super Admin's ·
 * ADMIN tasks of members/leads ·
 * LEAD tasks in their teams · everyone: tasks they created for themselves.
 */
export function canManageTask(actor: Person, task: TaskFacts): boolean {
  if (!actor.active) return false;
  if (task.ownerId === actor.id && task.createdById === actor.id) return true;

  switch (effectiveLevel(actor)) {
    case "SUPER_ADMIN":
      return true;
    case "FOUNDER":
      return task.ownerLevel !== "SUPER_ADMIN";
    case "MANAGER":
      return task.ownerLevel !== "FOUNDER" && task.ownerLevel !== "SUPER_ADMIN";
    case "ADMIN":
    case "SYSTEM":
      return task.ownerLevel === "MEMBER";
    case "LEAD":
      return actor.leadTeamIds.includes(task.teamId);
    default:
      return false;
  }
}

/** Update status / progress / blocker: the owner, plus anyone who can manage the task. */
export function canUpdateTask(actor: Person, task: TaskFacts): boolean {
  if (!actor.active) return false;
  return task.ownerId === actor.id || canManageTask(actor, task);
}

/** Comment: anyone who can see the task (members comment on their team's read-only board). */
export function canComment(actor: Person, task: TaskFacts, settings: Settings): boolean {
  return canSeeTask(actor, task, settings);
}

/** Making and archiving labels: HODs and everyone with the company view. */
export function canManageLabels(actor: Pick<Person, "accessLevel" | "active" | "leadTeamIds">) {
  return actor.active && (hasCompanyView(actor) || actor.leadTeamIds.length > 0);
}

/** "Need more time" is asked by the owner of the task. */
export function canAskMoreTime(actor: Person, task: TaskFacts): boolean {
  return actor.active && task.ownerId === actor.id;
}

// ---------------------------------------------------------------------------
// People and access
// ---------------------------------------------------------------------------

/** Who may open Admin → People: Super Admin, Admins, HR Admins (and the system account). */
export function canManagePeople(actor: Pick<Person, "accessLevel" | "active">): boolean {
  return actor.active && ["SUPER_ADMIN", "FOUNDER", "ADMIN", "SYSTEM"].includes(actor.accessLevel);
}

/**
 * Which access levels this actor may give: Super Admin any · Admin any except Super Admin ·
 * HR Admin only Employee or HR Admin.
 */
export function grantableLevels(actor: Pick<Person, "accessLevel" | "active">): AccessLevel[] {
  if (!canManagePeople(actor)) return [];
  if (actor.accessLevel === "SUPER_ADMIN") return [...ACCESS_LEVELS];
  if (actor.accessLevel === "FOUNDER") return ["FOUNDER", "MANAGER", "ADMIN", "MEMBER", "SYSTEM"];
  return ["ADMIN", "MEMBER"];
}

/** May the actor edit this person at all? Only the Super Admin edits the Super Admin. */
export function canEditPerson(
  actor: Pick<Person, "id" | "accessLevel" | "active">,
  target: Pick<Person, "accessLevel">,
): boolean {
  if (!canManagePeople(actor)) return false;
  if (actor.accessLevel === "SUPER_ADMIN") return true;
  if (actor.accessLevel === "FOUNDER") return target.accessLevel !== "SUPER_ADMIN";
  return target.accessLevel === "MEMBER" || target.accessLevel === "ADMIN";
}

/** May the actor change `target` from its current level to `newLevel`? */
export function canSetLevel(
  actor: Pick<Person, "id" | "accessLevel" | "active">,
  target: Pick<Person, "accessLevel">,
  newLevel: AccessLevel,
): boolean {
  return canEditPerson(actor, target) && grantableLevels(actor).includes(newLevel);
}

/** App settings (AI, storage, "members see team tasks"). */
export function canChangeAppSettings(actor: Pick<Person, "accessLevel" | "active">): boolean {
  return canManagePeople(actor);
}

// ---------------------------------------------------------------------------
// Messaging
// ---------------------------------------------------------------------------

/** Only ADMIN / MANAGER / FOUNDER (and the system account) post in "MV announcements". */
/**
 * Announcements (owner, 2026-11-13): the Super Admin and the people the Super Admin
 * picked (announcement_posters) post; everyone else reads.
 */
export function canPostAnnouncement(
  actor: Pick<Person, "accessLevel" | "active">,
  isPicked: boolean,
): boolean {
  return (
    actor.active &&
    (actor.accessLevel === "SUPER_ADMIN" || actor.accessLevel === "SYSTEM" || isPicked)
  );
}

/** Only the Super Admin picks who may post announcements and runs trainings. */
export function isSuperAdmin(actor: Pick<Person, "accessLevel" | "active">): boolean {
  return actor.active && actor.accessLevel === "SUPER_ADMIN";
}

/**
 * Only the Super Admin renames a team itself (e.g. "Sales"), from Admin → Members
 * (owner, 2026-12-02, right after asking for the same Super-Admin-only rename power
 * on team chat groups: "let the super admin as the access to rename team name").
 * Nobody else — HR Admin, Admin (Founder), Manager included — gets this; a team's
 * name otherwise only ever changed as a plain production data update (e.g. "AI
 * Automation" → "AI & Automation").
 */
export function canRenameTeams(actor: Pick<Person, "accessLevel" | "active">): boolean {
  return isSuperAdmin(actor);
}

// ---------------------------------------------------------------------------
// Routine and reminders
// ---------------------------------------------------------------------------

/** A routine for a whole team: that team's HOD, the manager or an owner. */
export function canSetTeamRoutine(
  actor: Pick<Person, "accessLevel" | "active" | "leadTeamIds">,
  teamId: string,
): boolean {
  if (!actor.active) return false;
  return (
    actor.leadTeamIds.includes(teamId) ||
    actor.accessLevel === "MANAGER" ||
    actor.accessLevel === "FOUNDER" ||
    actor.accessLevel === "SUPER_ADMIN"
  );
}

/** A routine item or reminder for one person follows the "give a task" rules. */
export function canSetFor(actor: Person, target: Person): boolean {
  return actor.id === target.id ? actor.active : canAssignTo(actor, target);
}

// ---------------------------------------------------------------------------
// Reporting line
// ---------------------------------------------------------------------------

export type Directory = {
  people: ReadonlyArray<
    Person & { mainTeamId: string; reportsTo: string | null; createdAt: string }
  >;
};

/**
 * Approver for "need more time" and escalations:
 * member → lead of their main team, else reports_to, else manager · lead/admin → manager ·
 * manager → Admin (FOUNDER) → Super Admin → nobody.
 */
export function approverFor(personId: string, directory: Directory): string | null {
  const byAge = [...directory.people].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const person = byAge.find((p) => p.id === personId);
  if (!person) return null;

  const level = effectiveLevel(person);
  const firstActive = (level: AccessLevel) =>
    byAge.find((p) => p.active && p.accessLevel === level)?.id ?? null;

  if (level === "SUPER_ADMIN") return null;
  if (level === "FOUNDER") {
    return (
      byAge.find((p) => p.active && p.accessLevel === "SUPER_ADMIN" && p.id !== person.id)?.id ??
      null
    );
  }

  if (level === "MEMBER") {
    const lead = byAge.find(
      (p) => p.active && p.id !== person.id && p.leadTeamIds.includes(person.mainTeamId),
    );
    if (lead) return lead.id;
    const boss = byAge.find((p) => p.active && p.id === person.reportsTo);
    if (boss) return boss.id;
  }

  if (level !== "MANAGER") {
    const manager = firstActive("MANAGER");
    if (manager) return manager;
  }
  return firstActive("FOUNDER") ?? firstActive("SUPER_ADMIN");
}

// ---------------------------------------------------------------------------
// Department tools and logins
// ---------------------------------------------------------------------------

/**
 * Tools & Credentials is one company page run by the AI Automation team
 * (`toolsTeamId`, from app settings). "Tools keepers" — that team, the Manager,
 * Admins and the Super Admin — add tools and accounts, see logins without asking and
 * answer requests. Mirrors `is_tools_keeper_for()` in the database.
 */
export function isToolsKeeper(actor: Person, toolsTeamId: string | null): boolean {
  if (!actor.active) return false;
  if (["SUPER_ADMIN", "FOUNDER", "MANAGER"].includes(actor.accessLevel)) return true;
  return (
    toolsTeamId !== null &&
    (actor.teamIds.includes(toolsTeamId) || actor.leadTeamIds.includes(toolsTeamId))
  );
}

/** Add / edit / archive tools and accounts. */
export const canManageTools = isToolsKeeper;

/** See a stored login without asking. */
export const canSeeLoginDirectly = isToolsKeeper;

/** Approve / decline / take back access (Manish and the AI Automation team, Devang…). */
export const canDecideToolAccess = isToolsKeeper;

/**
 * Tools & Credentials the page: keepers (above), HR Admins (who could already manage
 * people and settings), and any HOD — department leads already get renewal reminders
 * for their team's tools and may ask for access on its behalf. Plain Employees no
 * longer see this page at all (owner, 2026-11-24). This only affects who may open the
 * page and ask/suggest; seeing a login directly and deciding requests stays
 * keeper-only (`isToolsKeeper`), unchanged.
 */
export function canSeeToolsList(actor: Person, toolsTeamId: string | null): boolean {
  if (!actor.active) return false;
  return (
    isToolsKeeper(actor, toolsTeamId) ||
    actor.accessLevel === "ADMIN" ||
    actor.leadTeamIds.length > 0
  );
}

/** Ask for access and suggest a tool: anyone who can see the list. */
export function canRequestTool(actor: Person, toolsTeamId: string | null): boolean {
  return canSeeToolsList(actor, toolsTeamId);
}

// ---------------------------------------------------------------------------
// Groups (WhatsApp style)
// ---------------------------------------------------------------------------

export type GroupFacts = {
  kind: "dm" | "group" | "team" | "announcement" | "assistant";
  systemKey: string | null;
  teamId: string | null;
  /** My role in the group, or null if I am not in it. */
  myRole: "admin" | "member" | null;
};

export type GroupPowers = {
  /** Add / remove people. */
  manageMembers: boolean;
  /** Team and "All HODs" groups fill themselves: only guests can be added / removed. */
  guestsOnly: boolean;
  rename: boolean;
  makeAdmin: boolean;
  leave: boolean;
  /** Hides the group from everyone's chat list; messages and history are kept. */
  archive: boolean;
};

const NONE: GroupPowers = {
  manageMembers: false,
  guestsOnly: false,
  rename: false,
  makeAdmin: false,
  leave: false,
  archive: false,
};

/**
 * Admin, Super Admin and Manager manage every group; HODs manage their team's group
 * and groups they are in; a group's own admins manage it. HR Admins also rename a
 * custom group (owner, 2026-11-24), same as those three already could. Anyone can
 * leave a normal group; nobody leaves team groups, "All HODs" or announcements. Only
 * Manager, Admin (Founder) and Super Admin archive a custom group (owner, 2026-11-24) —
 * team groups and "All HODs" stay un-renameable and un-archivable. The one company-wide
 * announcements group is run, WhatsApp-admin style, by the leaders above plus the AI &
 * Automation team (`aiTeamId`, the app setting "tools_team" — same team that already
 * runs Trainings/SOPs/Tools): rename, description, members and other admins, but never
 * leaving it (everyone stays) and never archiving the one channel the whole company
 * reads (owner, 2026-11-30: "let ai & automation team has the complete access like wp
 * group to edit the group name group description admin and all like that"). Making
 * someone an admin works the same everywhere now, no group kind excepted — whoever can
 * already add/remove members in a group can also make one of them an admin (owner,
 * 2026-12-02: "this will be default in every group and they can give access to any
 * user to be admin... still in few group its not working" — team groups and "All
 * HODs" were the only kinds left out; both now use the same eligibility they already
 * had for managing members). The Super Admin specifically can also rename a team
 * group or "All HODs" — the one exception to "un-renameable" above — since the
 * Super Admin is already a member/admin of every group by default (database trigger
 * `sync_super_admin_groups`, Version 2.10) and the owner wants that account to have
 * complete control everywhere (owner, 2026-12-02, asked to confirm scope: "Super
 * Admin only", not Manager/Admin too). Manager and Admin (Founder) still cannot
 * rename a team group or "All HODs".
 */
export function groupPowers(
  actor: Person,
  group: GroupFacts,
  aiTeamId: string | null = null,
): GroupPowers {
  if (!actor.active) return NONE;
  const leader = isTopLevel(actor) || actor.accessLevel === "MANAGER";
  const superAdminRename = actor.accessLevel === "SUPER_ADMIN";
  if (group.kind === "team") {
    const can = leader || (group.teamId !== null && actor.leadTeamIds.includes(group.teamId));
    return {
      ...NONE,
      manageMembers: can,
      guestsOnly: true,
      rename: superAdminRename,
      makeAdmin: can,
    };
  }
  if (group.kind === "announcement") {
    const can =
      leader ||
      (aiTeamId !== null &&
        (actor.teamIds.includes(aiTeamId) || actor.leadTeamIds.includes(aiTeamId)));
    return { ...NONE, manageMembers: can, guestsOnly: true, rename: can, makeAdmin: can };
  }
  if (group.kind !== "group") return NONE;
  if (group.systemKey)
    return {
      ...NONE,
      manageMembers: leader,
      guestsOnly: true,
      rename: superAdminRename,
      makeAdmin: leader,
    };
  const isHod = actor.leadTeamIds.length > 0 && group.myRole !== null;
  const can = leader || group.myRole === "admin" || isHod;
  return {
    manageMembers: can,
    guestsOnly: false,
    rename: can || actor.accessLevel === "ADMIN",
    makeAdmin: can,
    // The Super Admin is in every group and stays (owner, 2026-11-13).
    leave: group.myRole !== null && actor.accessLevel !== "SUPER_ADMIN",
    archive: leader,
  };
}

/**
 * "Only admins can send messages" (WhatsApp's group setting): only for a custom group
 * or a team group — never a DM, and "MV announcements" keeps its own poster rule.
 * Turned on / off by whoever may make admins there.
 */
export function canSetAdminsOnly(
  actor: Person,
  group: GroupFacts,
  aiTeamId: string | null = null,
): boolean {
  if (group.kind !== "group" && group.kind !== "team") return false;
  return groupPowers(actor, group, aiTeamId).makeAdmin;
}

/** While a group is admins-only: its admins, and anyone who may make admins, still send. */
export function canSendWhenAdminsOnly(
  actor: Person,
  group: GroupFacts,
  aiTeamId: string | null = null,
): boolean {
  if (!actor.active || group.myRole === null) return false;
  return group.myRole === "admin" || groupPowers(actor, group, aiTeamId).makeAdmin;
}
