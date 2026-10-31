import { describe, expect, it } from "vitest";
import { dueDateInPeriod, periodKey, previousPeriodKey, showsOn, startedBy } from "./routine";
import { isoToIst, istToIso, nextMeetingTime, nextRepeat, reminderChips } from "./when";

// 2026-10-16 is a Friday; the week starts Monday 2026-10-12.
describe("routine periods", () => {
  it("groups ticks by day, week (Monday) and month", () => {
    expect(periodKey("daily", "2026-10-16")).toBe("2026-10-16");
    expect(periodKey("weekly", "2026-10-16")).toBe("2026-10-12");
    expect(periodKey("monthly", "2026-10-16")).toBe("2026-10");
  });

  it("finds the period before (Saturday before Monday for daily)", () => {
    expect(previousPeriodKey("daily", "2026-10-19")).toBe("2026-10-17");
    expect(previousPeriodKey("weekly", "2026-10-16")).toBe("2026-10-05");
    expect(previousPeriodKey("monthly", "2026-01-10")).toBe("2025-12");
  });

  it("daily items rest on Sunday", () => {
    expect(showsOn("daily", "2026-10-18")).toBe(false);
    expect(showsOn("weekly", "2026-10-18")).toBe(true);
  });

  it("knows the due day inside the period", () => {
    expect(
      dueDateInPeriod({ frequency: "weekly", dueWeekday: 3, dueDay: null }, "2026-10-16"),
    ).toBe("2026-10-14");
    expect(
      dueDateInPeriod({ frequency: "monthly", dueWeekday: null, dueDay: 5 }, "2026-10-16"),
    ).toBe("2026-10-05");
  });

  it("a new item does not count as missed before it existed", () => {
    expect(startedBy("daily", "2026-10-16", "2026-10-15")).toBe(false);
    expect(startedBy("weekly", "2026-10-16", "2026-10-12")).toBe(true);
  });
});

describe("India times", () => {
  it("converts both ways", () => {
    expect(istToIso("2026-10-16", "09:30")).toBe("2026-10-16T04:00:00.000Z");
    expect(isoToIst("2026-10-16T18:45:00.000Z")).toEqual({ date: "2026-10-17", time: "00:15" });
  });

  it("repeats reminders, daily on working days only", () => {
    const now = new Date("2026-10-17T05:00:00Z"); // Saturday 10:30 IST
    expect(nextRepeat("2026-10-17T04:30:00.000Z", "daily", now)).toBe("2026-10-19T04:30:00.000Z");
    // Friday → Monday, and a Monday holiday moves it to Tuesday.
    const friday = new Date("2026-10-30T05:00:00Z");
    expect(nextRepeat("2026-10-30T04:30:00.000Z", "daily", friday)).toBe(
      "2026-11-02T04:30:00.000Z",
    );
    expect(
      nextRepeat("2026-10-30T04:30:00.000Z", "daily", friday, { "2026-11-02": "holiday" }),
    ).toBe("2026-11-03T04:30:00.000Z");
    expect(nextRepeat("2026-10-17T04:30:00.000Z", "weekly", now)).toBe("2026-10-24T04:30:00.000Z");
    expect(nextRepeat("2026-10-17T04:30:00.000Z", "none", now)).toBeNull();
  });

  it("offers 'this evening' only before 6 pm", () => {
    expect(reminderChips(new Date("2026-10-16T06:00:00Z")).thisEvening).toBe(
      "2026-10-16T12:30:00.000Z",
    );
    expect(reminderChips(new Date("2026-10-16T13:00:00Z")).thisEvening).toBeNull();
  });
});

describe("repeating meetings", () => {
  it("weekly keeps the India time", () => {
    expect(nextMeetingTime("2026-10-30T04:30:00.000Z", "weekly")).toBe("2026-11-06T04:30:00.000Z");
  });

  it("monthly keeps the day, or the month's last day", () => {
    // 31 Jan 10:00 IST → 28 Feb 10:00 IST (not 3 Mar).
    expect(nextMeetingTime("2027-01-31T04:30:00.000Z", "monthly")).toBe("2027-02-28T04:30:00.000Z");
    expect(nextMeetingTime("2026-12-15T04:30:00.000Z", "monthly")).toBe("2027-01-15T04:30:00.000Z");
    // 00:30 IST on 1 Nov is still 31 Oct in UTC: the India date counts.
    expect(nextMeetingTime("2026-10-31T19:00:00.000Z", "monthly")).toBe("2026-11-30T19:00:00.000Z");
  });
});
