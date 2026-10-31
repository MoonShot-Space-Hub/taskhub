import { describe, expect, it } from "vitest";
import {
  HIT_KINDS,
  SEARCH_FILTERS,
  cleanQuery,
  isSearchFilter,
  likePattern,
  perKind,
  taskCodeOf,
} from "./search";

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

describe("search filters", () => {
  it("All shows every kind of result", () => {
    expect([...SEARCH_FILTERS.all].sort()).toEqual([...HIT_KINDS].sort());
  });

  it("every kind can be reached from at least one other filter", () => {
    const covered = new Set(
      Object.entries(SEARCH_FILTERS)
        .filter(([key]) => key !== "all")
        .flatMap(([, kinds]) => kinds),
    );
    expect(HIT_KINDS.filter((k) => !covered.has(k))).toEqual([]);
  });

  it("Projects includes project tasks and sub tasks", () => {
    expect(SEARCH_FILTERS.projects).toEqual(["project", "projectTask", "subtask"]);
  });

  it("only known filters are accepted", () => {
    expect(isSearchFilter("projects")).toBe(true);
    expect(isSearchFilter("constructor")).toBe(false);
    expect(isSearchFilter(undefined)).toBe(false);
  });

  it("a picked filter shows more results than All", () => {
    expect(perKind("tasks")).toBeGreaterThan(perKind("all"));
  });
});
