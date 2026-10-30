import { describe, expect, it } from "vitest";
import { cleanQuery, likePattern, taskCodeOf } from "./search";

describe("search helpers", () => {
  it("tidies the query", () => {
    expect(cleanQuery("  reel   script ")).toBe("reel script");
    expect(cleanQuery("x".repeat(100))).toHaveLength(80);
  });
  it("matches % and _ literally", () => {
    expect(likePattern("50%_off")).toBe("%50\\%\\_off%");
    expect(likePattern("a\\b")).toBe("%a\\\\b%");
  });
  it("reads task codes", () => {
    expect(taskCodeOf("T-42")).toBe("T-00042");
    expect(taskCodeOf("t42")).toBe("T-00042");
    expect(taskCodeOf("T-00142")).toBe("T-00142");
    expect(taskCodeOf("reel")).toBeNull();
  });
});
