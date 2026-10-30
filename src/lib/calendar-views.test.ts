import { describe, expect, it } from "vitest";
import { calendarDayOf, daysFor, monthStart } from "./calendar-views";

describe("calendar views", () => {
  it("day shows one day", () => {
    expect(daysFor("day", "2026-10-29")).toEqual(["2026-10-29"]);
  });
  it("week shows Monday to Sunday", () => {
    const days = daysFor("week", "2026-10-29");
    expect(days).toHaveLength(7);
    expect(days[0]).toBe("2026-10-26");
    expect(days[6]).toBe("2026-11-01");
  });
  it("month shows full weeks covering the whole month", () => {
    const days = daysFor("month", "2026-10-15");
    expect(days[0]).toBe("2026-09-28"); // Monday before 1 Oct
    expect(days[days.length - 1]).toBe("2026-11-01"); // Sunday after 31 Oct
    expect(days.length % 7).toBe(0);
    expect(days).toContain("2026-10-01");
    expect(days).toContain("2026-10-31");
  });
  it("month steps across years", () => {
    expect(monthStart("2026-12-20", 1)).toBe("2027-01-01");
    expect(monthStart("2026-01-05", -1)).toBe("2025-12-01");
  });
});

describe("calendarDayOf", () => {
  it("puts a done task on the India day it was finished", () => {
    // 20:00 UTC on 29 Oct is already 30 Oct in India.
    expect(
      calendarDayOf({ status: "done", dueDate: "2026-11-02", doneAt: "2026-10-29T20:00:00Z" }),
    ).toBe("2026-10-30");
  });
  it("keeps open tasks on their due date", () => {
    expect(calendarDayOf({ status: "in_progress", dueDate: "2026-11-02", doneAt: null })).toBe(
      "2026-11-02",
    );
  });
});
