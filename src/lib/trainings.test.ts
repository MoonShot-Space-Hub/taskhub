import { describe, expect, it } from "vitest";
import type { Person } from "./permissions";
import {
  assigneesOf,
  audienceOf,
  canAssignTraining,
  canEditTraining,
  inTrainingAudience,
  myTrainingState,
  progressByTeam,
  readTrainingSections,
  stepsFromText,
  trainingProgressScope,
  type TeamMember,
} from "./trainings";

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

describe("assigning a training (owner, 2026-11-26)", () => {
  it("the Manager may assign without editing the training itself", () => {
    expect(canAssignTraining(person("MANAGER", ["management"]), "ai")).toBe(true);
    expect(canEditTraining(person("MANAGER", ["management"]), "ai")).toBe(false);
  });
  it("anyone who may edit may also assign", () => {
    expect(canAssignTraining(person("MEMBER", ["ai"]), "ai")).toBe(true);
    expect(canAssignTraining(person("SUPER_ADMIN", ["management"]), null)).toBe(true);
  });
  it("everyone else still cannot", () => {
    for (const level of ["MEMBER", "ADMIN", "FOUNDER"] as const) {
      expect(canAssignTraining(person(level, ["sales"]), "ai")).toBe(false);
    }
    expect(canAssignTraining(person("MANAGER", ["management"], [], false), "ai")).toBe(false);
  });
});

describe("who sees progress", () => {
  it("trainers and leaders see everyone; an HOD their departments; employees nobody", () => {
    expect(trainingProgressScope(person("MEMBER", ["ai"]), "ai")).toBe("all");
    expect(trainingProgressScope(person("MANAGER", ["management"]), "ai")).toBe("all");
    expect(trainingProgressScope(person("ADMIN", ["admin"]), "ai")).toBe("all");
    expect(trainingProgressScope(person("MEMBER", ["sales"], ["sales"]), "ai")).toEqual(["sales"]);
    expect(trainingProgressScope(person("MEMBER", ["sales"]), "ai")).toBeNull();
  });
});

describe("steps", () => {
  it("turns an old steps text into cards", () => {
    expect(
      stepsFromText("1. Open the app\n\n2) Tap Leads\n- Reply in 5 min\n").map((s) => s.text),
    ).toEqual(["Open the app", "Tap Leads", "Reply in 5 min"]);
  });
});

describe("sections (a section is a group of boxes, owner 2026-11-28)", () => {
  it("drops broken saved groups/boxes instead of failing", () => {
    expect(readTrainingSections([[{ text: "Ok" }, { text: "" }, 5, null]])).toEqual([
      [{ heading: "", text: "Ok", image: null }],
    ]);
    expect(readTrainingSections("nope")).toEqual([]);
    expect(readTrainingSections([[], [{ text: "Ok" }]])).toEqual([
      [{ heading: "", text: "Ok", image: null }],
    ]);
  });
  it("keeps multiple boxes in one section, and multiple sections", () => {
    expect(
      readTrainingSections([
        [
          { heading: "Title", text: "Alex AI Training" },
          { heading: "Subtitle", text: "How it works" },
        ],
        [{ heading: "Problem", text: "Leads go cold" }],
      ]),
    ).toEqual([
      [
        { heading: "Title", text: "Alex AI Training", image: null },
        { heading: "Subtitle", text: "How it works", image: null },
      ],
      [{ heading: "Problem", text: "Leads go cold", image: null }],
    ]);
  });
});

const people: TeamMember[] = [
  { id: "a", active: true, isHidden: false, mainTeamId: "sales", extraTeamIds: [] },
  { id: "b", active: true, isHidden: false, mainTeamId: "ads", extraTeamIds: ["sales"] },
  { id: "c", active: false, isHidden: false, mainTeamId: "sales", extraTeamIds: [] },
  { id: "d", active: true, isHidden: false, mainTeamId: "ads", extraTeamIds: [] },
];

describe("training audience (owner, 2026-12-08: a + button to add any one person)", () => {
  it("no department and no named person means company-wide", () => {
    expect(inTrainingAudience("z", people, [], [])).toBe(true);
  });
  it("a department member is in, an outsider is not", () => {
    expect(inTrainingAudience("a", people, ["sales"], [])).toBe(true);
    expect(inTrainingAudience("b", people, ["sales"], [])).toBe(true); // extra team
    expect(inTrainingAudience("d", people, ["sales"], [])).toBe(false);
  });
  it("a named person is in even outside every department, or with none set", () => {
    expect(inTrainingAudience("d", people, ["sales"], ["d"])).toBe(true);
    expect(inTrainingAudience("z", people, [], ["z"])).toBe(true);
  });
});

describe("training audience as a whole set (owner, 2026-12-14: who the tracker counts as 'should do this')", () => {
  it("no department and no named person means every active, non-hidden person", () => {
    expect(audienceOf([], [], people)).toEqual(new Set(["a", "b", "d"]));
  });
  it("a department means its active people, main or extra team — an inactive member is left out", () => {
    expect(audienceOf(["sales"], [], people)).toEqual(new Set(["a", "b"]));
  });
  it("a named person is added even outside every listed department", () => {
    expect(audienceOf(["sales"], ["d"], people)).toEqual(new Set(["a", "b", "d"]));
  });
});

describe("assignees", () => {
  it("a department means its active people (main or extra team), plus named people", () => {
    const who = assigneesOf(
      [
        { id: "1", trainingId: "t", teamId: "sales", employeeId: null, dueDate: "2026-11-30" },
        { id: "2", trainingId: "t", teamId: null, employeeId: "d", dueDate: null },
      ],
      people,
    );
    expect([...who.keys()].sort()).toEqual(["a", "b", "d"]);
    expect(who.get("a")).toBe("2026-11-30");
    expect(who.get("d")).toBeNull();
  });
  it("the earliest finish-by date wins", () => {
    const who = assigneesOf(
      [
        { id: "1", trainingId: "t", teamId: "sales", employeeId: null, dueDate: "2026-11-30" },
        { id: "2", trainingId: "t", teamId: null, employeeId: "a", dueDate: "2026-11-25" },
      ],
      people,
    );
    expect(who.get("a")).toBe("2026-11-25");
  });
});

describe("state and progress", () => {
  it("done, late, due today or to do", () => {
    expect(myTrainingState("2026-11-20", true, "2026-11-23")).toBe("done");
    expect(myTrainingState("2026-11-20", false, "2026-11-23")).toBe("late");
    expect(myTrainingState("2026-11-23", false, "2026-11-23")).toBe("dueToday");
    expect(myTrainingState(null, false, "2026-11-23")).toBe("todo");
  });
  it("counts per main department, only where the viewer may see", () => {
    const who = new Map([
      ["a", null],
      ["b", null],
      ["d", null],
    ]);
    const all = progressByTeam(who, new Set(["a"]), people, "all");
    expect(all.find((r) => r.teamId === "sales")).toEqual({
      teamId: "sales",
      done: 1,
      total: 1,
      pending: [],
    });
    expect(all.find((r) => r.teamId === "ads")).toMatchObject({ done: 0, total: 2 });
    // A Sales HOD also sees b (Sales is b's extra team), listed under Sales; not d (Ads).
    const hod = progressByTeam(who, new Set(["a"]), people, ["sales"]);
    expect(hod.map((r) => [r.teamId, r.total, r.done])).toEqual([["sales", 2, 1]]);
  });
});
