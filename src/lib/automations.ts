/**
 * Automations (Version 2.0): "When a task in <team> becomes <status>, tell <who>" and
 * "When an item in <tracker> moves to <column>, tell <who>". Pure helpers: who may make
 * rules and which rules an event sets off.
 */
import { hasCompanyView, type Person } from "./permissions.ts";

export const TARGET_KINDS = ["person", "team_hods", "managers", "owner", "giver"] as const;
export type TargetKind = (typeof TARGET_KINDS)[number];

export type Rule = {
  id: string;
  name: string;
  teamId: string | null;
  triggerKind: "task_status" | "tracker_stage";
  trackerId: string | null;
  status: string;
  targetKind: TargetKind;
  targetPerson: string | null;
  enabled: boolean;
};

export type AutomationEvent =
  | { kind: "task_status"; teamId: string; status: string }
  | { kind: "tracker_stage"; trackerId: string; teamId: string; status: string };

/**
 * Makes and changes rules: for one team its HOD, the Admins and the Super Admin;
 * rules for every team only the Admins and Super Admin. The Manager no longer sets
 * these up directly (owner, 2026-11-26: "no need of admin" work for a Manager —
 * Automations is an Admin-level setup task now, not something Manager manages).
 */
export function canManageAutomation(actor: Person, teamId: string | null): boolean {
  if (!actor.active) return false;
  if (["SUPER_ADMIN", "FOUNDER"].includes(actor.accessLevel)) return true;
  return teamId !== null && actor.leadTeamIds.includes(teamId);
}

/**
 * A rule that tells one named person: that person must be able to see the team's work
 * (their own team, a team they lead, or the whole company). A rule for every team needs
 * someone who sees the whole company.
 */
export function canReceiveRule(person: Person, teamId: string | null): boolean {
  if (!person.active || person.isHidden) return false;
  if (hasCompanyView(person)) return true;
  return (
    teamId !== null && (person.teamIds.includes(teamId) || person.leadTeamIds.includes(teamId))
  );
}

/** The switched-on rules this event sets off. */
export function rulesFor(rules: Rule[], event: AutomationEvent): Rule[] {
  return rules.filter((r) => {
    if (!r.enabled || r.triggerKind !== event.kind || r.status !== event.status) return false;
    if (event.kind === "tracker_stage") return r.trackerId === event.trackerId;
    return r.teamId === null || r.teamId === event.teamId;
  });
}
