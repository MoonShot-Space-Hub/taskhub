import { isTopLevel, type Person } from "./permissions";

/**
 * Who may use AI (owner, 2026-11-12): the Super Admin and the Admins always; everyone
 * else only after the Super Admin says yes (table ai_access).
 *   "ai"      = Task Assistant + fill a task from one sentence
 *   "reports" = AI reports
 */
export const AI_ACCESS_KINDS = ["ai", "reports"] as const;
export type AiAccessKind = (typeof AI_ACCESS_KINDS)[number];

/** Super Admin and Admins (FOUNDER) have AI without asking. */
export function hasAiByLevel(person: Pick<Person, "accessLevel" | "active">): boolean {
  return isTopLevel(person);
}

/** May use this kind of AI: by level, or with a live grant from the Super Admin. */
export function canUseAi(
  person: Pick<Person, "accessLevel" | "active">,
  granted: readonly AiAccessKind[],
  kind: AiAccessKind,
): boolean {
  return person.active && (hasAiByLevel(person) || granted.includes(kind));
}

/** Only the Super Admin gives or takes back AI access. */
export function canDecideAiAccess(person: Pick<Person, "accessLevel" | "active">): boolean {
  return person.active && person.accessLevel === "SUPER_ADMIN";
}

/** Who can ask: anyone active who does not have it by level (not the system account). */
export function canAskAiAccess(person: Pick<Person, "accessLevel" | "active">): boolean {
  return person.active && !hasAiByLevel(person) && person.accessLevel !== "SYSTEM";
}

export const isAiAccessKind = (value: unknown): value is AiAccessKind =>
  typeof value === "string" && (AI_ACCESS_KINDS as readonly string[]).includes(value);
