import { describe, expect, it } from "vitest";
import { canManageAutomation, canReceiveRule, rulesFor, type Rule } from "./automations";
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
  it("nobody manages automations through the UI any more (owner, 2026-11-26 audit)", () => {
    expect(canManageAutomation(person("FOUNDER", ["management"]), null)).toBe(false);
    expect(canManageAutomation(person("SUPER_ADMIN", ["management"]), null)).toBe(false);
    expect(canManageAutomation(person("MEMBER", ["sales"]), "sales")).toBe(false);
    expect(canManageAutomation(person("ADMIN", ["admin"]), "sales")).toBe(false);
  });

  it("neither the Manager nor an HOD manages automations any more (owner, 2026-11-26)", () => {
    expect(canManageAutomation(person("MANAGER", ["management"]), null)).toBe(false);
    expect(canManageAutomation(person("MANAGER", ["management"]), "sales")).toBe(false);
    const hod = person("MEMBER", ["sales"], ["sales"]);
    expect(canManageAutomation(hod, "sales")).toBe(false);
    expect(canManageAutomation(hod, null)).toBe(false);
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

describe("canReceiveRule", () => {
  it("only tells people who can see that team's work", () => {
    expect(canReceiveRule(person("MEMBER", ["sales"]), "sales")).toBe(true);
    expect(canReceiveRule(person("MEMBER", ["ads"], ["sales"]), "sales")).toBe(true);
    expect(canReceiveRule(person("MEMBER", ["ads"]), "sales")).toBe(false);
    expect(canReceiveRule(person("MANAGER", ["management"]), "sales")).toBe(true);
  });

  it("rules for every team need someone who sees the whole company", () => {
    expect(canReceiveRule(person("MEMBER", ["sales"]), null)).toBe(false);
    expect(canReceiveRule(person("FOUNDER", []), null)).toBe(true);
  });

  it("never switched-off or hidden people", () => {
    expect(canReceiveRule({ ...person("MEMBER", ["sales"]), active: false }, "sales")).toBe(false);
    expect(canReceiveRule({ ...person("ADMIN", []), isHidden: true }, "sales")).toBe(false);
  });
});
