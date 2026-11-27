import { describe, expect, it } from "vitest";
import {
  countTasks,
  groupOf,
  givenSummary,
  groupTasks,
  isGivenBy,
  matchesShow,
  needsAttention,
  topRisksOf,
  type TaskRow,
} from "./model";

const TODAY = "2026-10-15"; // Thursday; week starts Monday 2026-10-12

function task(over: Partial<TaskRow>): TaskRow {
  return {
    id: over.id ?? Math.random().toString(36).slice(2),
    code: "T-00001",
    title: "Fake task",
    ownerId: "a",
    createdById: "a",
    teamId: "t1",
    dueDate: TODAY,
    priority: "medium",
    status: "not_started",
    progress: 0,
    blocker: "",
    doneAt: null,
    createdAt: "2026-10-01T00:00:00Z",
    lastUpdateAt: "2026-10-01T00:00:00Z",
    stepsTotal: 0,
    stepsDone: 0,
    repeat: "none",
    kind: "task",
    ...over,
  };
}

describe("groupOf", () => {
  it("puts tasks in the right group", () => {
    expect(groupOf(task({ dueDate: "2026-10-14" }), TODAY)).toBe("overdue");
    expect(groupOf(task({}), TODAY)).toBe("today");
    expect(groupOf(task({ status: "blocked", dueDate: "2026-10-20" }), TODAY)).toBe("blocked");
    expect(groupOf(task({ status: "on_hold" }), TODAY)).toBe("blocked");
    expect(groupOf(task({ dueDate: "2026-10-22" }), TODAY)).toBe("week");
    expect(groupOf(task({ dueDate: "2026-10-23" }), TODAY)).toBe("later");
    expect(groupOf(task({ status: "done" }), TODAY)).toBe("finished");
    expect(groupOf(task({ status: "cancelled" }), TODAY)).toBe("finished");
  });

  it("an overdue blocked task counts as overdue", () => {
    expect(groupOf(task({ status: "blocked", dueDate: "2026-10-01" }), TODAY)).toBe("overdue");
  });
});

describe("groupTasks", () => {
  it("orders groups and sorts by due date then priority, skipping empty groups", () => {
    const groups = groupTasks(
      [
        task({ id: "later", dueDate: "2026-11-01" }),
        task({ id: "low", priority: "low" }),
        task({ id: "high", priority: "high" }),
        task({ id: "late", dueDate: "2026-10-10" }),
      ],
      TODAY,
    );
    expect(groups.map((g) => g.group)).toEqual(["overdue", "today", "later"]);
    expect(groups[1]!.tasks.map((t) => t.id)).toEqual(["high", "low"]);
  });
});

describe("matchesShow", () => {
  it("filters by the four chips", () => {
    const late = task({ dueDate: "2026-10-01" });
    const blocked = task({ status: "blocked" });
    const done = task({ status: "done" });
    expect(matchesShow(late, "overdue", TODAY)).toBe(true);
    expect(matchesShow(blocked, "blocked", TODAY)).toBe(true);
    expect(matchesShow(done, "open", TODAY)).toBe(false);
    expect(matchesShow(done, "finished", TODAY)).toBe(true);
  });
});

describe("countTasks", () => {
  it("counts this week and last week in India time, with on-time %", () => {
    const counts = countTasks(
      [
        task({}), // due today
        task({ dueDate: "2026-10-10" }), // overdue
        task({ status: "blocked", dueDate: "2026-10-20" }),
        // Done Tue 13 Oct, due 14 Oct -> on time, this week
        task({ status: "done", dueDate: "2026-10-14", doneAt: "2026-10-13T06:00:00Z" }),
        // Done Thu 15 Oct 00:30 IST (14 Oct UTC), due 14 Oct -> late, this week
        task({ status: "done", dueDate: "2026-10-14", doneAt: "2026-10-14T19:00:00Z" }),
        // Done last week, on time
        task({ status: "done", dueDate: "2026-10-09", doneAt: "2026-10-08T06:00:00Z" }),
      ],
      TODAY,
    );
    expect(counts).toEqual({
      open: 3,
      dueToday: 1,
      overdue: 1,
      blocked: 1,
      doneThisWeek: 2,
      doneLastWeek: 1,
      onTimeThisWeek: 50,
      onTimeLastWeek: 100,
    });
  });

  it("has no on-time % when nothing was finished", () => {
    expect(countTasks([task({})], TODAY).onTimeThisWeek).toBeNull();
  });
});

describe("needsAttention", () => {
  it("lists overdue and blocked tasks, oldest first", () => {
    const list = needsAttention(
      [
        task({ id: "ok" }),
        task({ id: "blocked", status: "blocked", dueDate: "2026-10-30" }),
        task({ id: "old", dueDate: "2026-10-01" }),
      ],
      TODAY,
    );
    expect(list.map((t) => t.id)).toEqual(["old", "blocked"]);
  });
});

describe("topRisksOf", () => {
  it("drops rows with no overdue or blocked work, worst first", () => {
    const rows = [
      { id: "calm", overdue: 0, blocked: 0 },
      { id: "worst", overdue: 3, blocked: 2 },
      { id: "blockedOnly", overdue: 0, blocked: 1 },
    ];
    expect(topRisksOf(rows).map((r) => r.id)).toEqual(["worst", "blockedOnly"]);
  });

  it("caps the result at the given limit", () => {
    const rows = Array.from({ length: 15 }, (_, i) => ({
      id: `t${i}`,
      overdue: i + 1,
      blocked: 0,
    }));
    expect(topRisksOf(rows, 3)).toHaveLength(3);
  });
});

describe("tasks I gave", () => {
  it("are tasks I made for someone else, not my own", () => {
    expect(isGivenBy(task({ createdById: "me", ownerId: "friend" }), "me")).toBe(true);
    expect(isGivenBy(task({ createdById: "me", ownerId: "me" }), "me")).toBe(false);
    expect(isGivenBy(task({ createdById: "boss", ownerId: "me" }), "me")).toBe(false);
  });

  it("are counted as open, late, blocked and finished", () => {
    const list = [
      task({ dueDate: "2026-10-14" }),
      task({ status: "blocked", dueDate: "2026-10-20" }),
      task({ status: "done", doneAt: "2026-10-14T05:00:00Z" }),
      task({}),
    ];
    expect(givenSummary(list, TODAY)).toEqual({ open: 3, overdue: 1, blocked: 1, done: 1 });
  });
});
