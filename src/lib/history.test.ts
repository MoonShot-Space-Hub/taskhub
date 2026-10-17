import { describe, expect, it } from "vitest";
import { periodRange } from "./periods";
import { buildXlsx } from "./xlsx";

// 2026-10-17 is a Saturday; the week started Monday 2026-10-12.
const TODAY = "2026-10-17";

describe("periodRange", () => {
  it("knows this week and last week (Monday to Sunday)", () => {
    expect(periodRange("this_week", TODAY)).toEqual({ from: "2026-10-12", to: TODAY });
    expect(periodRange("last_week", TODAY)).toEqual({ from: "2026-10-05", to: "2026-10-11" });
  });

  it("knows this month and last month", () => {
    expect(periodRange("this_month", TODAY)).toEqual({ from: "2026-10-01", to: TODAY });
    expect(periodRange("last_month", TODAY)).toEqual({ from: "2026-09-01", to: "2026-09-30" });
    expect(periodRange("last_month", "2026-03-10")).toEqual({
      from: "2026-02-01",
      to: "2026-02-28",
    });
  });

  it("keeps custom dates sensible", () => {
    expect(periodRange("custom", TODAY, { from: "2026-10-10", to: "2026-10-01" })).toEqual({
      from: "2026-10-01",
      to: "2026-10-10",
    });
    expect(periodRange("custom", TODAY, { from: "2020-01-01", to: "2030-01-01" }).to).toBe(TODAY);
    expect(periodRange("custom", TODAY, { from: "bad", to: "" }).to).toBe(TODAY);
  });
});

describe("buildXlsx", () => {
  it("makes a zip file that starts like every .xlsx", () => {
    const bytes = buildXlsx([
      {
        name: "Tasks",
        rows: [
          ["Title", "Days"],
          ["रील स्क्रिप्ट", 3],
        ],
      },
      { name: "Tasks", rows: [["Same name twice"]] },
    ]);
    expect(bytes[0]).toBe(0x50); // "P"
    expect(bytes[1]).toBe(0x4b); // "K"
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain("रील स्क्रिप्ट");
    expect(text).toContain("<v>3</v>");
    expect(text).toContain('name="Tasks 2"');
  });
});
