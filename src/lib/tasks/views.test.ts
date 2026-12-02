import { describe, expect, it } from "vitest";
import type { TaskRow } from "./model";
import { boardColumns, boardTasks, cleanViewQuery, moveAction, sortTasks } from "./views";

const base: TaskRow = {
  id: "1",
  code: "T-00001",
  title: "B task",
  ownerId: "p1",
  createdById: "p1",
  teamId: "t1",
  dueDate: "2026-10-30",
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
};
const task = (over: Partial<TaskRow>): TaskRow => ({ ...base, ...over });

describe("moveAction", () => {
  it("maps a move to the matching button", () => {
    expect(moveAction("not_started", "in_progress")).toBe("start");
    expect(moveAction("blocked", "in_progress")).toBe("reopen");
    expect(moveAction("in_progress", "done")).toBe("done");
    expect(moveAction("in_progress", "on_hold")).toBe("hold");
  });
  it("refuses going back to Not started, onto Overdue, or staying put", () => {
    expect(moveAction("in_progress", "not_started")).toBeNull();
    expect(moveAction("in_progress", "overdue")).toBeNull();
    expect(moveAction("done", "done")).toBeNull();
    // Blocked and On hold share one column now, so dropping a Blocked task there
    // is "staying put", not a real move (owner, 2026-12-01/02).
    expect(moveAction("blocked", "on_hold")).toBeNull();
  });
});

describe("board", () => {
  it("keeps open tasks and tasks done in the last 7 days", () => {
    const list = [
      task({ id: "a" }),
      task({ id: "b", status: "done", doneAt: "2026-10-27T06:00:00Z" }),
      task({ id: "c", status: "done", doneAt: "2026-10-01T06:00:00Z" }),
      task({ id: "d", status: "cancelled" }),
    ];
    expect(boardTasks(list, "2026-10-29").map((t) => t.id)).toEqual(["a", "b"]);
  });
  it("puts each task in its column, soonest first — To do, In progress, Done, Overdue, On hold", () => {
    const cols = boardColumns(
      [
        task({ id: "late", dueDate: "2026-11-05" }),
        task({ id: "soon", dueDate: "2026-10-22" }),
        task({ id: "x", status: "blocked", dueDate: "2026-12-01" }),
        task({ id: "y", status: "on_hold", dueDate: "2026-12-01" }),
      ],
      "2026-10-20",
    );
    expect(cols.map((c) => c.column)).toEqual([
      "not_started",
      "in_progress",
      "done",
      "overdue",
      "on_hold",
    ]);
    expect(cols[0]!.tasks.map((t) => t.id)).toEqual(["soon", "late"]);
    // Blocked and On hold share the same column.
    expect(cols[4]!.tasks.map((t) => t.id)).toEqual(["x", "y"]);
  });
  it("overdue wins over a task's own status column", () => {
    const cols = boardColumns(
      [
        task({ id: "late-not-started", dueDate: "2026-10-01" }),
        task({ id: "late-on-hold", status: "on_hold", dueDate: "2026-10-01" }),
        task({
          id: "late-done",
          status: "done",
          dueDate: "2026-10-01",
          doneAt: "2026-10-28T00:00:00Z",
        }),
      ],
      "2026-10-30",
    );
    const overdue = cols.find((c) => c.column === "overdue")!;
    expect(overdue.tasks.map((t) => t.id).sort()).toEqual(["late-not-started", "late-on-hold"]);
    // A done task is never overdue, however late its due date was.
    expect(cols.find((c) => c.column === "done")!.tasks.map((t) => t.id)).toEqual(["late-done"]);
  });
});

describe("sortTasks", () => {
  const names = { people: { p1: "Zara", p2: "Amit" }, teams: {} };
  const list = [
    task({ id: "1", code: "T-00010", title: "B", ownerId: "p1", priority: "low" }),
    task({ id: "2", code: "T-00002", title: "A", ownerId: "p2", priority: "high" }),
  ];
  it("sorts codes by number, not text", () => {
    expect(sortTasks(list, "code", true, names).map((t) => t.id)).toEqual(["2", "1"]);
  });
  it("sorts by person name and priority, both ways", () => {
    expect(sortTasks(list, "owner", true, names).map((t) => t.id)).toEqual(["2", "1"]);
    expect(sortTasks(list, "priority", false, names).map((t) => t.id)).toEqual(["1", "2"]);
  });
  it("does not change the list it was given", () => {
    sortTasks(list, "title", true, names);
    expect(list.map((t) => t.id)).toEqual(["1", "2"]);
  });
});

describe("cleanViewQuery", () => {
  it("keeps known filters in a fixed order", () => {
    expect(cleanViewQuery("?show=overdue&view=team&layout=board")).toBe(
      "view=team&show=overdue&layout=board",
    );
  });
  it("drops unknown keys and odd values", () => {
    expect(cleanViewQuery("view=mine&task=abc&team=a%20b&x=1")).toBe("view=mine");
    expect(cleanViewQuery("team=<script>")).toBe("");
  });
});
