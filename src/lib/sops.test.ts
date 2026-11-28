import { describe, expect, it } from "vitest";
import type { Person } from "./permissions";
import { canEditSop, sopTeamsFor } from "./sops";

const person = (
  accessLevel: Person["accessLevel"],
  teamIds: string[],
  leadTeamIds: string[] = [],
  active = true,
) =>
  ({
    id: "x",
    accessLevel,
    active,
    isHidden: false,
    mainTeamId: teamIds[0] ?? "",
    teamIds,
    leadTeamIds,
  }) as Person;

describe("SOP editing (AI Automation team, owner 2026-11-28)", () => {
  it("AI Automation members and their HOD add and change SOPs, any department", () => {
    expect(canEditSop(person("MEMBER", ["ai"]), "ai")).toBe(true);
    expect(canEditSop(person("MEMBER", ["sales"], ["ai"]), "ai")).toBe(true);
  });
  it("the Super Admin may too", () => {
    expect(canEditSop(person("SUPER_ADMIN", ["management"]), "ai")).toBe(true);
    expect(canEditSop(person("SUPER_ADMIN", ["management"]), null)).toBe(true);
  });
  it("everyone else, including an HOD of their own team and HR Admin/Admin, only reads", () => {
    for (const level of ["MEMBER", "MANAGER", "ADMIN", "FOUNDER"] as const) {
      expect(canEditSop(person(level, ["sales"]), "ai")).toBe(false);
    }
    expect(canEditSop(person("MEMBER", ["sales"], ["sales"]), "ai")).toBe(false);
    expect(canEditSop(person("MEMBER", ["ai"]), null)).toBe(false);
    expect(canEditSop(person("MEMBER", ["ai"], [], false), "ai")).toBe(false);
  });
  it("lists every department (and company-wide) for AI Automation, none for anyone else", () => {
    expect(sopTeamsFor(person("MEMBER", ["ai"]), ["sales", "ads"], "ai")).toEqual([
      null,
      "sales",
      "ads",
    ]);
    expect(sopTeamsFor(person("MEMBER", ["sales"], ["sales"]), ["sales", "ads"], "ai")).toEqual([]);
  });
});
