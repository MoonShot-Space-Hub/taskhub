import { describe, expect, it } from "vitest";
import { canManageAutomation, rulesFor, type Rule } from "./automations";
import type { Person } from "./permissions";

const person = (
  accessLevel: Person["accessLevel"],
  teamIds: string[],
  leadTeamIds: string[] = [],
) =>
  ({
    id: "x",
    accessLevel,
    active: true,
    isHidden: false,
    mainTeamId: teamIds[0] ?? "",
    teamIds,
    leadTeamIds,
  }) as Person;

const rule = (over: Partial<Rule>): Rule => ({
  id: "r",
  name: "r",
  teamId: null,
  triggerKind: "task_status",
  trackerId: null,
  status: "blocked",
  targetKind: "team_hods",
  targetPerson: null,
  enabled: true,
  ...over,
});

describe("automations", () => {
  it("HODs make rules for their team; company-wide rules only for leaders", () => {
    const hod = person("MEMBER", ["sales"], ["sales"]);
    expect(canManageAutomation(hod, "sales")).toBe(true);
    expect(canManageAutomation(hod, "content")).toBe(false);
    expect(canManageAutomation(hod, null)).toBe(false);
    expect(canManageAutomation(person("MANAGER", ["management"]), null)).toBe(true);
    expect(canManageAutomation(person("MEMBER", ["sales"]), "sales")).toBe(false);
    expect(canManageAutomation(person("ADMIN", ["admin"]), "sales")).toBe(false);
  });

  it("picks the rules an event sets off", () => {
    const rules = [
      rule({ id: "any-team" }),
      rule({ id: "sales", teamId: "sales" }),
      rule({ id: "content", teamId: "content" }),
      rule({ id: "off", enabled: false }),
      rule({ id: "done", status: "done" }),
      rule({ id: "lead", triggerKind: "tracker_stage", trackerId: "t1", status: "hot" }),
    ];
    expect(
      rulesFor(rules, { kind: "task_status", teamId: "sales", status: "blocked" }).map((r) => r.id),
    ).toEqual(["any-team", "sales"]);
    expect(
      rulesFor(rules, {
        kind: "tracker_stage",
        trackerId: "t1",
        teamId: "sales",
        status: "hot",
      }).map((r) => r.id),
    ).toEqual(["lead"]);
    expect(
      rulesFor(rules, { kind: "tracker_stage", trackerId: "t2", teamId: "sales", status: "hot" }),
    ).toEqual([]);
  });
});
