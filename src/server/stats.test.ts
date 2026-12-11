import { describe, expect, test } from "vitest";
import { resolveStatsRange } from "./stats";

const TODAY = "2026-12-11";

describe("resolveStatsRange", () => {
  test("today/week/month ignore from/to and end on today", () => {
    expect(resolveStatsRange({ range: "today" }, TODAY)).toEqual({ from: TODAY, to: TODAY });
    expect(resolveStatsRange({ range: "month" }, TODAY)).toEqual({ from: "2026-12-01", to: TODAY });
  });

  test("custom range uses the given from/to", () => {
    expect(
      resolveStatsRange({ range: "custom", from: "2026-12-01", to: "2026-12-05" }, TODAY),
    ).toEqual({ from: "2026-12-01", to: "2026-12-05" });
  });

  // Owner, 2026-12-11: "I want to see of that date" — a single day is just a custom
  // range where from === to.
  test("custom range with the same from and to is a single day", () => {
    expect(
      resolveStatsRange({ range: "custom", from: "2026-12-05", to: "2026-12-05" }, TODAY),
    ).toEqual({ from: "2026-12-05", to: "2026-12-05" });
  });

  test("custom range falls back to today for missing or malformed dates", () => {
    expect(resolveStatsRange({ range: "custom" }, TODAY)).toEqual({ from: TODAY, to: TODAY });
    expect(resolveStatsRange({ range: "custom", from: "not-a-date" }, TODAY)).toEqual({
      from: TODAY,
      to: TODAY,
    });
  });

  test("custom range never reaches past today, even if asked to", () => {
    expect(resolveStatsRange({ range: "custom", to: "2099-01-01" }, TODAY)).toEqual({
      from: TODAY,
      to: TODAY,
    });
  });

  test("custom range clamps a from that lands after to", () => {
    expect(
      resolveStatsRange({ range: "custom", from: "2026-12-10", to: "2026-12-05" }, TODAY),
    ).toEqual({ from: "2026-12-05", to: "2026-12-05" });
  });
});
