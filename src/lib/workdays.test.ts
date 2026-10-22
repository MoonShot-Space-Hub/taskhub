import { describe, expect, it } from "vitest";
import { isWorkingDay, nextWorkingDay, workingDaysInclusive, workingDueChips } from "./workdays";

// 2026-10-24 is a Saturday, 2026-10-25 a Sunday.
describe("work calendar", () => {
  it("Mon–Fri work; Saturday and Sunday off by default", () => {
    expect(isWorkingDay("2026-10-23")).toBe(true);
    expect(isWorkingDay("2026-10-24")).toBe(false);
    expect(isWorkingDay("2026-10-25")).toBe(false);
  });
  it("a working Saturday and a holiday override the default", () => {
    const cal = { "2026-10-24": "working", "2026-10-23": "holiday" } as const;
    expect(isWorkingDay("2026-10-24", cal)).toBe(true);
    expect(isWorkingDay("2026-10-23", cal)).toBe(false);
    expect(isWorkingDay("2026-10-24", { "2026-10-24": "normal" })).toBe(false);
  });
  it("NOD counts only working days", () => {
    expect(workingDaysInclusive("2026-10-19", "2026-10-25")).toBe(5);
    expect(workingDaysInclusive("2026-10-19", "2026-10-25", { "2026-10-24": "working" })).toBe(6);
    expect(workingDaysInclusive("2026-10-19", "2026-10-25", { "2026-10-21": "holiday" })).toBe(4);
    expect(workingDaysInclusive("2026-10-24", "2026-10-25")).toBe(0);
    expect(workingDaysInclusive("2026-10-20", "2026-10-19")).toBeNull();
  });
  it("due chips skip off days", () => {
    expect(nextWorkingDay("2026-10-24")).toBe("2026-10-26");
    expect(workingDueChips("2026-10-23").tomorrow).toBe("2026-10-26");
    expect(workingDueChips("2026-10-23", { "2026-10-24": "working" }).tomorrow).toBe("2026-10-24");
  });
});
