import { describe, expect, it } from "vitest";
import { PAGE_ROWS, fetchAll } from "./fetch-all";

const table = Array.from({ length: 2500 }, (_, i) => i);
const page = async (from: number, to: number) => ({ data: table.slice(from, to + 1), error: null });

describe("fetchAll", () => {
  it("reads past the 1,000-row limit", async () => {
    expect(await fetchAll(page)).toHaveLength(2500);
  });
  it("stops at the last short page", async () => {
    let calls = 0;
    await fetchAll(async (from, to) => {
      calls += 1;
      return page(from, to);
    });
    expect(calls).toBe(Math.ceil(2500 / PAGE_ROWS));
  });
  it("reports a failed read instead of returning a short list", async () => {
    await expect(
      fetchAll(async () => ({ data: null, error: { message: "boom" } })),
    ).rejects.toThrow("boom");
  });
});
