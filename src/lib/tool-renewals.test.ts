import { describe, expect, it } from "vitest";
import { dueRenewalStages } from "./tool-renewals";

const none = { "1d": null, eve: null, day: null };

describe("renewal reminders (day before 11:00, day before 18:00, on the day 11:00)", () => {
  it("nothing before 11:00", () => {
    expect(dueRenewalStages("2026-11-02", "2026-11-01", 10, none)).toEqual([]);
  });
  it("day before at 11:00, then at 18:00", () => {
    expect(dueRenewalStages("2026-11-02", "2026-11-01", 11, none)).toEqual(["1d"]);
    expect(
      dueRenewalStages("2026-11-02", "2026-11-01", 18, { ...none, "1d": "2026-11-02" }),
    ).toEqual(["eve"]);
  });
  it("a date set in the evening sends one reminder, marks both", () => {
    expect(dueRenewalStages("2026-11-02", "2026-11-01", 19, none)).toEqual(["1d", "eve"]);
  });
  it("on the day at 11:00, once", () => {
    expect(dueRenewalStages("2026-11-02", "2026-11-02", 11, none)).toEqual(["day"]);
    expect(
      dueRenewalStages("2026-11-02", "2026-11-02", 15, { ...none, day: "2026-11-02" }),
    ).toEqual([]);
  });
  it("a new renewal date is reminded again", () => {
    expect(
      dueRenewalStages("2026-12-02", "2026-12-01", 12, { ...none, "1d": "2026-11-02" }),
    ).toEqual(["1d"]);
  });
  it("far away dates wait", () => {
    expect(dueRenewalStages("2026-11-10", "2026-11-01", 12, none)).toEqual([]);
  });
});
