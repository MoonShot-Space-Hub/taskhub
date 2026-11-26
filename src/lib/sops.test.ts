import { describe, expect, it } from "vitest";
import type { Person } from "./permissions";
import { canEditSop, sopTeamsFor } from "./sops";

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

describe("SOP editing", () => {
  it("HOD edits own department only; not company-wide", () => {
    const hod = person("MEMBER", ["sales"], ["sales"]);
    expect(canEditSop(hod, "sales")).toBe(true);
    expect(canEditSop(hod, "ads")).toBe(false);
    expect(canEditSop(hod, null)).toBe(false);
  });
  it("HR Admin, Admin and Super Admin edit everything", () => {
    for (const level of ["ADMIN", "FOUNDER", "SUPER_ADMIN"] as const) {
      expect(canEditSop(person(level, ["admin"]), "sales")).toBe(true);
      expect(canEditSop(person(level, ["admin"]), null)).toBe(true);
    }
  });
  it("anyone on the team may add an SOP for it, not just its HOD (owner, 2026-11-26)", () => {
    expect(canEditSop(person("MEMBER", ["sales"]), "sales")).toBe(true);
    expect(canEditSop(person("MEMBER", ["sales"]), "ads")).toBe(false);
    expect(canEditSop(person("MEMBER", ["sales"]), null)).toBe(false);
    expect(canEditSop(person("MANAGER", ["management"]), "management")).toBe(true);
    expect(canEditSop(person("MANAGER", ["management"]), "sales")).toBe(false);
  });
  it("lists where someone may add SOPs", () => {
    expect(sopTeamsFor(person("MEMBER", ["sales"], ["sales"]), ["sales", "ads"])).toEqual([
      "sales",
    ]);
    expect(sopTeamsFor(person("MEMBER", ["sales"]), ["sales", "ads"])).toEqual(["sales"]);
    expect(sopTeamsFor(person("ADMIN", ["admin"]), ["sales"])).toEqual([null, "sales"]);
  });
});
