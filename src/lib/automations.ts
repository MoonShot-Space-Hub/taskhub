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
 * Nobody manages rules through the UI any more — not the Manager, not an HOD, and
 * now not Admins or the Super Admin either (owner, 2026-11-26 audit: "even the
 * automation I told you I don't want anywhere. So remove that also"). Rules already
 * set up keep firing: `runAutomations()` is untouched, only this management screen
 * goes away. `actor`/`teamId` are unused now but kept so every call site stays the
 * same.
 */
export function canManageAutomation(_actor: Person, _teamId: string | null): boolean {
  return false;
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
