import { describe, expect, it } from "vitest";
import { periodRange, summarizeTasks, type ReportTask } from "./ai-reports";

const task = (over: Partial<ReportTask>): ReportTask => ({
  code: "T-00001",
  title: "Task",
  status: "not_started",
  dueDate: "2026-11-12",
  doneAt: null,
  createdAt: "2026-11-01T05:00:00Z",
  ownerId: "a",
  blocker: null,
  ...over,
});

describe("periodRange", () => {
  it("last 7 days includes today", () => {
    expect(periodRange("last7", "2026-11-12")).toEqual({ start: "2026-11-06", end: "2026-11-12" });
  });
  it("this month starts on the 1st", () => {
    expect(periodRange("thisMonth", "2026-11-12")).toEqual({
      start: "2026-11-01",
      end: "2026-11-12",
    });
  });
  it("last month, also across a new year", () => {
    expect(periodRange("lastMonth", "2026-11-12")).toEqual({
      start: "2026-10-01",
      end: "2026-10-31",
    });
    expect(periodRange("lastMonth", "2027-01-05")).toEqual({
      start: "2026-12-01",
      end: "2026-12-31",
    });
  });
});

describe("summarizeTasks", () => {
  const range = { start: "2026-11-06", end: "2026-11-12" };
  const today = "2026-11-12";

  it("counts done in the period, on time, open, overdue and blocked", () => {
    const n = summarizeTasks(
      [
        // Done on time inside the period (India day = 2026-11-10).
        task({
          code: "T-1",
          status: "done",
          dueDate: "2026-11-10",
          doneAt: "2026-11-10T06:00:00Z",
        }),
        // Done late inside the period.
        task({
          code: "T-2",
          status: "done",
          dueDate: "2026-11-08",
          doneAt: "2026-11-09T06:00:00Z",
        }),
        // Done before the period: not counted.
        task({
          code: "T-3",
          status: "done",
          dueDate: "2026-11-01",
          doneAt: "2026-11-01T06:00:00Z",
        }),
        task({ code: "T-4", status: "in_progress", dueDate: "2026-11-09" }), // 3 days late
        task({
          code: "T-5",
          status: "blocked",
          dueDate: "2026-11-20",
          blocker: "Waiting for client",
          ownerId: "b",
        }),
        task({ code: "T-6", status: "cancelled", dueDate: "2026-11-01" }),
      ],
      range,
      today,
    );
    expect(n.done).toBe(2);
    expect(n.doneOnTime).toBe(1);
    expect(n.onTimePercent).toBe(50);
    expect(n.openNow).toBe(2);
    expect(n.overdueNow).toBe(1);
    expect(n.overdueList[0]).toMatchObject({ code: "T-4", daysLate: 3 });
    expect(n.blockedNow).toBe(1);
    expect(n.blockedList[0]!.blocker).toBe("Waiting for client");
    expect(n.people.find((p) => p.id === "a")).toMatchObject({ done: 2, open: 1, overdue: 1 });
  });

  it("uses the India day for late-night finishes", () => {
    // 19:00 UTC on the 12th is 00:30 on the 13th in India: outside the period.
    const n = summarizeTasks(
      [task({ status: "done", dueDate: "2026-11-13", doneAt: "2026-11-12T19:00:00Z" })],
      range,
      today,
    );
    expect(n.done).toBe(0);
  });

  it("no finished tasks means no on-time percent", () => {
    expect(summarizeTasks([], range, today).onTimePercent).toBeNull();
  });
});
