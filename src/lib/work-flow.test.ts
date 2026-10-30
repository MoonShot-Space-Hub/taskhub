import { describe, expect, it } from "vitest";
import { MAX_STAGE_TEXT, cleanFlow, hasFlow } from "./work-flow";

describe("project way of working", () => {
  it("keeps only the six steps, trimmed, without empty ones", () => {
    expect(cleanFlow({ goal: " One reel a day ", plan: "", hack: "x", tool: 5 })).toEqual({
      goal: "One reel a day",
    });
    expect(cleanFlow("nonsense")).toEqual({});
    expect(cleanFlow({ deliver: "x".repeat(5000) }).deliver).toHaveLength(MAX_STAGE_TEXT);
  });
  it("knows when nothing is filled", () => {
    expect(hasFlow({})).toBe(false);
    expect(hasFlow({ verify: "Check twice" })).toBe(true);
  });
});
