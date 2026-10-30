import { describe, expect, it } from "vitest";
import { MAX_DAYS, barOf, daysBetween, solid, timelineRange } from "./timeline";

describe("timeline", () => {
  it("counts days", () => {
    expect(daysBetween("2026-10-30", "2026-11-02")).toBe(3);
    expect(daysBetween("2026-11-02", "2026-11-02")).toBe(0);
  });

  it("makes a one-day bar when a date is missing", () => {
    expect(solid({ start: null, end: "2026-11-02" })).toEqual({
      start: "2026-11-02",
      end: "2026-11-02",
    });
    expect(solid({ start: null, end: null })).toBeNull();
  });

  it("covers every bar and today, with two days of room", () => {
    expect(
      timelineRange(
        [
          { start: "2026-11-01", end: "2026-11-10" },
          { start: null, end: "2026-11-20" },
        ],
        "2026-10-30",
      ),
    ).toEqual({ from: "2026-10-28", to: "2026-11-22" });
  });

  it("never gets longer than the maximum", () => {
    const range = timelineRange([{ start: "2026-01-01", end: "2027-12-31" }], "2026-10-30");
    expect(daysBetween(range.from, range.to) + 1).toBe(MAX_DAYS);
    expect(range.from <= "2026-10-30" && range.to >= "2026-10-30").toBe(true);
  });

  it("places and cuts bars", () => {
    const range = { from: "2026-10-28", to: "2026-11-05" };
    expect(barOf({ start: "2026-10-30", end: "2026-11-02" }, range)).toEqual({
      offset: 2,
      length: 4,
    });
    expect(barOf({ start: "2026-10-20", end: "2026-10-29" }, range)).toEqual({
      offset: 0,
      length: 2,
    });
    expect(barOf({ start: "2026-12-01", end: "2026-12-05" }, range)).toBeNull();
  });
});
