import { describe, expect, it } from "vitest";
import type { Person } from "./permissions";
import {
  canEditProject,
  canSeeProject,
  canSeeProjects,
  isProjectsMember,
  subTaskAction,
  workingDaysInclusive,
} from "./projects";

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

describe("projects access (projects for every team)", () => {
  it("the AI Automation team still edits its own projects", () => {
    expect(isProjectsMember(person("MEMBER", ["ai"]), "ai")).toBe(true);
    expect(canEditProject(person("MEMBER", ["ai"]), "ai", "ai")).toBe(true);
    expect(canEditProject(person("MEMBER", ["ai"]), "content", "ai")).toBe(false);
  });
  it("HODs edit their own team's projects only", () => {
    const hod = person("MEMBER", ["content"], ["content"]);
    expect(canEditProject(hod, "content", "ai")).toBe(true);
    expect(canEditProject(hod, "sales", "ai")).toBe(false);
  });
  it("the Manager, Admins and Super Admin edit every team's projects", () => {
    for (const level of ["MANAGER", "FOUNDER", "SUPER_ADMIN"] as const) {
      expect(canEditProject(person(level, ["management"]), "sales", "ai")).toBe(true);
    }
  });
  it("employees and HR Admins do not edit", () => {
    expect(canEditProject(person("MEMBER", ["content"]), "content", "ai")).toBe(false);
    expect(canEditProject(person("ADMIN", ["admin"]), "content", "ai")).toBe(false);
  });
  it("everyone sees their own teams' projects; leaders see all", () => {
    expect(canSeeProject(person("MEMBER", ["content"]), "content")).toBe(true);
    expect(canSeeProject(person("MEMBER", ["content"]), "sales")).toBe(false);
    expect(canSeeProject(person("ADMIN", ["admin"]), "sales")).toBe(true);
    expect(canSeeProject(person("MANAGER", ["management"]), "sales")).toBe(true);
    expect(canSeeProject({ ...person("MEMBER", ["content"]), active: false }, "content")).toBe(
      false,
    );
    expect(canSeeProjects(person("MEMBER", ["content"]))).toBe(true);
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
