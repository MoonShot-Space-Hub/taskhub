import { describe, expect, it } from "vitest";
import type { Person } from "./permissions";
import { canEditTraining } from "./trainings";

const person = (
  accessLevel: Person["accessLevel"],
  teamIds: string[],
  leadTeamIds: string[] = [],
  active = true,
) => ({ id: "x", accessLevel, active, isHidden: false, teamIds, leadTeamIds }) as Person;

describe("training editing (AI Automation team)", () => {
  it("AI Automation members and their HOD add and change trainings", () => {
    expect(canEditTraining(person("MEMBER", ["ai"]), "ai")).toBe(true);
    expect(canEditTraining(person("MEMBER", ["sales"], ["ai"]), "ai")).toBe(true);
  });
  it("the Super Admin may too", () => {
    expect(canEditTraining(person("SUPER_ADMIN", ["management"]), "ai")).toBe(true);
    expect(canEditTraining(person("SUPER_ADMIN", ["management"]), null)).toBe(true);
  });
  it("everyone else only reads", () => {
    for (const level of ["MEMBER", "MANAGER", "ADMIN", "FOUNDER"] as const) {
      expect(canEditTraining(person(level, ["sales"]), "ai")).toBe(false);
    }
    expect(canEditTraining(person("MEMBER", ["ai"]), null)).toBe(false);
    expect(canEditTraining(person("MEMBER", ["ai"], [], false), "ai")).toBe(false);
  });
});
