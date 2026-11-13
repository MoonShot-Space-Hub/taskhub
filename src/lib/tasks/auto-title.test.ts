import { describe, expect, it } from "vitest";
import { autoTaskTitle } from "./auto-title";

describe("autoTaskTitle", () => {
  it("uses the first name and the date", () => {
    expect(autoTaskTitle("Priya Kotian", "2026-11-20")).toBe("Task for Priya – 20 Nov");
  });
  it("works without a person or a date", () => {
    expect(autoTaskTitle(null, "2026-01-05")).toBe("Task – 5 Jan");
    expect(autoTaskTitle("Ravi", null)).toBe("Task for Ravi");
    expect(autoTaskTitle(null, null)).toBe("Task");
  });
});
