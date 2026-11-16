import { describe, expect, it } from "vitest";
import {
  addDays,
  dayName,
  dueDateChips,
  earliestNewTaskDate,
  isOverdue,
  istDate,
  istHour,
  startOfWeek,
  workingDaysBetween,
} from "./dates";

describe("India dates", () => {
  it("names every day, Sunday included", () => {
    expect(dayName("2026-11-01")).toBe("Sunday");
    expect(dayName("2026-11-02")).toBe("Monday");
    expect(dayName("2026-10-31")).toBe("Saturday");
    expect(startOfWeek("2026-11-01")).toBe("2026-10-26"); // Sunday → the Monday before
  });

  it("uses the India date, not UTC, around midnight", () => {
    // 20:00 UTC on 14 Oct is already 01:30 on 15 Oct in India.
    expect(istDate(new Date("2026-10-14T20:00:00Z"))).toBe("2026-10-15");
    // 18:00 UTC is 23:30 in India: still the 14th.
    expect(istDate(new Date("2026-10-14T18:00:00Z"))).toBe("2026-10-14");
  });

  it("gives Today / Tomorrow / In a week chips in India time", () => {
    expect(dueDateChips(new Date("2026-12-31T19:00:00Z"))).toEqual({
      today: "2027-01-01",
      tomorrow: "2027-01-02",
      inAWeek: "2027-01-08",
    });
  });

  it("adds days across months and leap years", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("is overdue only after the due date has passed in India", () => {
    const lateEvening = new Date("2026-10-15T18:00:00Z"); // 23:30 IST on the 15th
    expect(isOverdue("2026-10-15", lateEvening)).toBe(false);
    expect(isOverdue("2026-10-14", lateEvening)).toBe(true);
  });

  it("starts weeks on Monday", () => {
    expect(startOfWeek("2026-10-15")).toBe("2026-10-12"); // Thursday -> Monday
    expect(startOfWeek("2026-10-18")).toBe("2026-10-12"); // Sunday -> Monday
    expect(startOfWeek("2026-10-12")).toBe("2026-10-12");
  });

  it("counts working days Monday to Saturday", () => {
    // Fri 16 -> Mon 19 Oct 2026: Saturday and Monday count, Sunday doesn't.
    expect(workingDaysBetween("2026-10-16", "2026-10-19")).toBe(2);
    expect(workingDaysBetween("2026-10-15", "2026-10-15")).toBe(0);
  });

  it("reads the hour in India", () => {
    expect(istHour(new Date("2026-10-15T04:00:00Z"))).toBe(9); // 09:30 IST
  });
});

describe("earliestNewTaskDate", () => {
  it("is 15 days back in India time", () => {
    // 20:00 UTC on 15 Nov = 01:30 on 16 Nov in India.
    expect(earliestNewTaskDate(new Date("2026-11-15T20:00:00Z"))).toBe("2026-11-01");
  });
});
