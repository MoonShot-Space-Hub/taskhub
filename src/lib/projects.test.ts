import { describe, expect, it } from "vitest";
import type { Person } from "./permissions";
import { canSeeProjects, isProjectsMember, subTaskAction, workingDaysInclusive } from "./projects";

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

describe("projects access", () => {
  it("the AI Automation team edits", () => {
    expect(isProjectsMember(person("MEMBER", ["ai"]), "ai")).toBe(true);
    expect(isProjectsMember(person("MEMBER", ["content"], ["ai"]), "ai")).toBe(true);
    expect(isProjectsMember(person("MANAGER", ["management"]), "ai")).toBe(false);
  });
  it("Admins and Super Admin only see; the Manager and others see nothing", () => {
    expect(canSeeProjects(person("MANAGER", ["management"]), "ai")).toBe(false);
    expect(canSeeProjects(person("FOUNDER", ["management"]), "ai")).toBe(true);
    expect(canSeeProjects(person("SUPER_ADMIN", ["management"]), "ai")).toBe(true);
    expect(canSeeProjects(person("ADMIN", ["admin"]), "ai")).toBe(false);
    expect(canSeeProjects(person("MEMBER", ["content"]), "ai")).toBe(false);
    expect(canSeeProjects({ ...person("MEMBER", ["ai"]), active: false }, "ai")).toBe(false);
  });
});

describe("NOD (working days Mon–Fri by default, both days counted)", () => {
  it("counts", () => {
    expect(workingDaysInclusive("2026-10-19", "2026-10-19")).toBe(1); // Mon
    expect(workingDaysInclusive("2026-10-19", "2026-10-24")).toBe(5); // Mon–Sat, Saturday off
    expect(workingDaysInclusive("2026-10-19", "2026-10-26")).toBe(6); // skips the weekend
    expect(workingDaysInclusive("2026-10-25", "2026-10-26")).toBe(1); // Sun–Mon
    expect(workingDaysInclusive("2026-10-19", "2026-10-24", { "2026-10-24": "working" })).toBe(6);
  });
  it("needs both dates in order", () => {
    expect(workingDaysInclusive(null, "2026-10-19")).toBeNull();
    expect(workingDaysInclusive("2026-10-20", "2026-10-19")).toBeNull();
  });
});

describe("sub task status uses the normal task actions", () => {
  it("maps each status to the task action", () => {
    expect(subTaskAction("not_started", "in_progress")).toBe("start");
    expect(subTaskAction("blocked", "in_progress")).toBe("reopen");
    expect(subTaskAction("in_progress", "done")).toBe("done");
    expect(subTaskAction("in_progress", "blocked")).toBe("blocked");
    expect(subTaskAction("in_progress", "on_hold")).toBe("hold");
    expect(subTaskAction("in_progress", "cancelled")).toBe("cancel");
  });
  it("cannot go back to Not started", () => {
    expect(subTaskAction("in_progress", "not_started")).toBeNull();
  });
});
