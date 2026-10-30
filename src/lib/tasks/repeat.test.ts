import { describe, expect, it } from "vitest";
import { nextDueDate } from "./repeat";

describe("nextDueDate", () => {
  it("does nothing for tasks that do not repeat", () => {
    expect(nextDueDate("none", "2026-10-15", "2026-10-15")).toBeNull();
  });

  it("daily goes to the next working day (Mon–Fri)", () => {
    expect(nextDueDate("daily", "2026-10-15", "2026-10-15")).toBe("2026-10-16"); // Thu → Fri
    expect(nextDueDate("daily", "2026-10-30", "2026-10-30")).toBe("2026-11-02"); // Fri → Mon
    expect(nextDueDate("daily", "2026-10-17", "2026-10-17")).toBe("2026-10-19"); // Sat → Mon
  });

  it("daily follows the work calendar (holidays, working Saturdays)", () => {
    const calendar = { "2026-11-02": "holiday", "2026-10-31": "working" } as const;
    expect(nextDueDate("daily", "2026-10-30", "2026-10-30", calendar)).toBe("2026-10-31");
    expect(nextDueDate("daily", "2026-10-31", "2026-10-31", calendar)).toBe("2026-11-03");
  });

  it("weekly adds seven days", () => {
    expect(nextDueDate("weekly", "2026-10-15", "2026-10-15")).toBe("2026-10-22");
  });

  it("monthly keeps the day, or the month's last day", () => {
    expect(nextDueDate("monthly", "2026-10-15", "2026-10-15")).toBe("2026-11-15");
    expect(nextDueDate("monthly", "2026-01-31", "2026-01-31")).toBe("2026-02-28");
    expect(nextDueDate("monthly", "2026-12-10", "2026-12-10")).toBe("2027-01-10");
  });

  it("a task finished late does not make an overdue next one", () => {
    expect(nextDueDate("daily", "2026-10-01", "2026-10-15")).toBe("2026-10-15");
    expect(nextDueDate("weekly", "2026-09-01", "2026-10-15")).toBe("2026-10-20");
  });
});
