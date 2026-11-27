import { describe, expect, it } from "vitest";
import { groupRows, lateBuckets, weeklyTrend } from "./analytics";
import type { TaskRow } from "./tasks/model";

const base: TaskRow = {
  id: "1",
  code: "T-1",
  title: "x",
  ownerId: "p1",
  createdById: "p1",
  teamId: "t1",
  dueDate: "2026-10-30",
  priority: "medium",
  status: "not_started",
  progress: 0,
  blocker: "",
  doneAt: null,
  createdAt: "2026-10-26T05:00:00Z",
  lastUpdateAt: "2026-10-26T05:00:00Z",
  stepsTotal: 0,
  stepsDone: 0,
  repeat: "none",
  kind: "task",
};
const task = (over: Partial<TaskRow>): TaskRow => ({ ...base, ...over });
const today = "2026-10-30"; // a Friday; the week starts Monday 26 Oct

describe("analytics", () => {
  it("counts done, on time and new per week", () => {
    const trend = weeklyTrend(
      [
        task({ status: "done", doneAt: "2026-10-27T06:00:00Z", dueDate: "2026-10-28" }),
        task({ status: "done", doneAt: "2026-10-29T06:00:00Z", dueDate: "2026-10-28" }),
        task({ status: "done", doneAt: "2026-10-20T06:00:00Z", dueDate: "2026-10-25" }),
      ],
      today,
      2,
    );
    expect(trend).toEqual([
      { weekStart: "2026-10-19", done: 1, onTime: 1, created: 0 },
      { weekStart: "2026-10-26", done: 2, onTime: 1, created: 3 },
    ]);
  });

  it("groups by team with open, late, blocked and on-time %", () => {
    const rows = groupRows(
      [
        task({ teamId: "a", dueDate: "2026-10-20" }),
        task({ teamId: "a", status: "blocked" }),
        task({
          teamId: "a",
          status: "done",
          doneAt: "2026-10-27T06:00:00Z",
          dueDate: "2026-10-28",
        }),
        task({ teamId: "b" }),
      ],
      today,
      (t) => t.teamId,
    );
    expect(rows[0]).toEqual({
      id: "a",
      open: 2,
      overdue: 1,
      blocked: 1,
      doneThisWeek: 1,
      onTimePct: 100,
    });
    expect(rows[1]!.onTimePct).toBeNull();
  });

  it("buckets late tasks by how late they are", () => {
    expect(
      lateBuckets(
        [
          task({ dueDate: "2026-10-29" }),
          task({ dueDate: "2026-10-25" }),
          task({ dueDate: "2026-09-01" }),
          task({ dueDate: "2026-10-01", status: "done", doneAt: "2026-10-02T00:00:00Z" }),
        ],
        today,
      ),
    ).toEqual({ "1-2": 1, "3-7": 1, "8-30": 0, "30+": 1 });
  });
});
