/**
 * Turns the team CSV (data/private/team_access.csv) into an import plan: who is new,
 * who changes and what is wrong. Pure and dependency-light, shared by the admin
 * "Import team from CSV" screen and `npm run import:team`.
 *
 * Columns: employee_id, name, email, department, extra_departments, access_level,
 *          reports_to, notes
 * Nobody is ever removed: people missing from the file are left as they are.
 */
import type { AccessLevel } from "../permissions.ts";
import { parseCsv } from "./csv.ts";

export const REQUIRED_COLUMNS = ["name", "email", "department"] as const;
export const KNOWN_COLUMNS = [
  "employee_id",
  "name",
  "email",
  "department",
  "extra_departments",
  "access_level",
  "reports_to",
  "notes",
] as const;

export type TeamRef = { id: string; slug: string; name: string };

export type ExistingPerson = {
  id: string;
  employeeCode: string | null;
  name: string;
  email: string;
  accessLevel: AccessLevel;
  mainTeamId: string;
  extraTeamIds: string[];
  leadTeamIds: string[];
  reportsTo: string | null;
  notes: string;
  isHidden: boolean;
};

export type PlannedPerson = {
  line: number; // line number in the file (header = 1)
  employeeCode: string | null;
  name: string;
  email: string;
  accessLevel: AccessLevel;
  makeLead: boolean;
  mainTeamId: string;
  extraTeamIds: string[];
  reportsToRef: string;
  notes: string;
  isHidden: boolean;
  existingId: string | null;
  action: "add" | "update" | "unchanged";
  changes: string[]; // field names that change, for the preview
};

export type ImportProblem = { line: number; message: string };

export type ImportPlan = {
  people: PlannedPerson[];
  errors: ImportProblem[];
  warnings: ImportProblem[];
};

const LEVEL_WORDS: Record<string, { level: AccessLevel; lead: boolean }> = {
  superadmin: { level: "SUPER_ADMIN", lead: false },
  founder: { level: "FOUNDER", lead: false },
  owner: { level: "FOUNDER", lead: false },
  admin: { level: "FOUNDER", lead: false },
  manager: { level: "MANAGER", lead: false },
  hradmin: { level: "ADMIN", lead: false },
  hr: { level: "ADMIN", lead: false },
  employee: { level: "MEMBER", lead: false },
  hod: { level: "MEMBER", lead: true },
  member: { level: "MEMBER", lead: false },
  "": { level: "MEMBER", lead: false },
  lead: { level: "MEMBER", lead: true },
  teamlead: { level: "MEMBER", lead: true },
  system: { level: "SYSTEM", lead: false },
};

const squash = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

export function findTeam(teams: TeamRef[], value: string): TeamRef | undefined {
  const key = squash(value);
  if (!key) return undefined;
  return teams.find((t) => squash(t.name) === key || squash(t.slug) === key);
}

/** "Ads + Sales", "Ads; Sales", "Ads, Sales" or "Ads | Sales". */
export function splitTeams(value: string): string[] {
  return value
    .split(/[,;|+]/)
    .map((v) => v.trim())
    .filter(Boolean);
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function planImport(
  csvText: string,
  context: { teams: TeamRef[]; existing: ExistingPerson[] },
): ImportPlan {
  const rows = parseCsv(csvText);
  const errors: ImportProblem[] = [];
  const warnings: ImportProblem[] = [];
  const people: PlannedPerson[] = [];

  if (rows.length === 0) {
    return { people, errors: [{ line: 1, message: "The file is empty." }], warnings };
  }
  const columns = Object.keys(rows[0] ?? {});
  const missing = REQUIRED_COLUMNS.filter((c) => !columns.includes(c));
  if (missing.length > 0) {
    return {
      people,
      errors: [{ line: 1, message: `Missing column(s): ${missing.join(", ")}.` }],
      warnings,
    };
  }

  const seenEmails = new Map<string, number>();
  const systemTeam = context.teams.find((t) => t.slug === "system");

  rows.forEach((row, index) => {
    const line = index + 2;
    const name = (row.name ?? "").trim();
    const email = (row.email ?? "").trim().toLowerCase();
    const levelWord = squash(row.access_level ?? "");
    const levelInfo = LEVEL_WORDS[levelWord];

    if (!name) errors.push({ line, message: "Name is empty." });
    if (!EMAIL.test(email)) errors.push({ line, message: `"${row.email ?? ""}" is not an email.` });
    if (!levelInfo) {
      errors.push({ line, message: `Unknown access level "${row.access_level}".` });
    }
    const duplicateOf = seenEmails.get(email);
    if (email && duplicateOf) {
      errors.push({ line, message: `Same email as line ${duplicateOf}.` });
    }
    seenEmails.set(email, line);

    const isSystem = levelInfo?.level === "SYSTEM";
    const mainTeam =
      findTeam(context.teams, row.department ?? "") ?? (isSystem ? systemTeam : undefined);
    if (!mainTeam) {
      errors.push({ line, message: `Unknown team "${row.department ?? ""}".` });
    }

    const extraTeamIds: string[] = [];
    for (const extra of splitTeams(row.extra_departments ?? "")) {
      const team = findTeam(context.teams, extra);
      if (!team) errors.push({ line, message: `Unknown extra team "${extra}".` });
      else if (team.id !== mainTeam?.id && !extraTeamIds.includes(team.id))
        extraTeamIds.push(team.id);
    }

    if (!name || !EMAIL.test(email) || !levelInfo || !mainTeam || duplicateOf) return;

    const employeeCode = (row.employee_id ?? "").trim() || null;
    const existing =
      context.existing.find((p) => p.email === email) ??
      (employeeCode ? context.existing.find((p) => p.employeeCode === employeeCode) : undefined);

    const planned: PlannedPerson = {
      line,
      employeeCode,
      name,
      email,
      accessLevel: levelInfo.level,
      makeLead: levelInfo.lead,
      mainTeamId: mainTeam.id,
      extraTeamIds,
      reportsToRef: (row.reports_to ?? "").trim(),
      notes: (row.notes ?? "").trim(),
      isHidden: isSystem,
      existingId: existing?.id ?? null,
      action: "add",
      changes: [],
    };

    if (existing) {
      const changes: string[] = [];
      if (existing.name !== planned.name) changes.push("name");
      if (existing.email !== planned.email) changes.push("email");
      if ((existing.employeeCode ?? null) !== planned.employeeCode) changes.push("employee_id");
      if (existing.accessLevel !== planned.accessLevel) changes.push("access_level");
      if (existing.mainTeamId !== planned.mainTeamId) changes.push("department");
      if ([...existing.extraTeamIds].sort().join() !== [...planned.extraTeamIds].sort().join()) {
        changes.push("extra_departments");
      }
      if (planned.makeLead && !existing.leadTeamIds.includes(planned.mainTeamId)) {
        changes.push("team_lead");
      }
      if (existing.notes !== planned.notes) changes.push("notes");
      planned.changes = changes;
      planned.action = changes.length > 0 ? "update" : "unchanged";
    }
    people.push(planned);
  });

  // reports_to: employee_id, email or exact name — from the file or people already in the app.
  for (const p of people) {
    if (!p.reportsToRef) continue;
    if (!resolveReportsTo(p.reportsToRef, people, context.existing)) {
      warnings.push({
        line: p.line,
        message: `Could not find "${p.reportsToRef}" for reports_to; left empty.`,
      });
    }
  }

  return { people, errors, warnings };
}

/** Finds the person `ref` points at: returns an email to resolve against the database. */
export function resolveReportsTo(
  ref: string,
  planned: PlannedPerson[],
  existing: ExistingPerson[],
): string | null {
  const key = ref.trim().toLowerCase();
  if (!key) return null;
  const all = [
    ...planned.map((p) => ({ code: p.employeeCode, email: p.email, name: p.name })),
    ...existing.map((p) => ({ code: p.employeeCode, email: p.email, name: p.name })),
  ];
  const match =
    all.find((p) => p.code?.toLowerCase() === key) ??
    all.find((p) => p.email === key) ??
    all.find((p) => p.name.toLowerCase() === key);
  return match?.email ?? null;
}

export function summarise(plan: ImportPlan) {
  return {
    add: plan.people.filter((p) => p.action === "add").length,
    update: plan.people.filter((p) => p.action === "update").length,
    unchanged: plan.people.filter((p) => p.action === "unchanged").length,
    errors: plan.errors.length,
    warnings: plan.warnings.length,
  };
}
