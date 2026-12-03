import { describe, expect, test, vi } from "vitest";
import { DAILY_LIMIT, underDailyLimit } from "./ai";

/** A minimal stand-in for the query chain underDailyLimit() actually calls. */
function fakeDb(count: number | null, error: { message: string } | null = null) {
  const chain = {
    from: () => chain,
    select: () => chain,
    eq: () => chain,
    gte: async () => ({ count, error }),
  };
  return chain as unknown as Parameters<typeof underDailyLimit>[0];
}

const assistantLimit = DAILY_LIMIT.assistant ?? 0;

describe("underDailyLimit", () => {
  // PR-03 (AP-033): the one new behavior this fix adds.
  test("fails closed for a feature name not in DAILY_LIMIT, even with zero runs today", async () => {
    expect(await underDailyLimit(fakeDb(0), "emp-1", "some_future_feature")).toBe(false);
  });

  test("allows a known feature under its own limit", async () => {
    expect(await underDailyLimit(fakeDb(assistantLimit - 1), "emp-1", "assistant")).toBe(true);
  });

  test("blocks a known feature once its own limit is reached", async () => {
    expect(await underDailyLimit(fakeDb(assistantLimit), "emp-1", "assistant")).toBe(false);
  });

  test("fails closed when the count itself cannot be read (unchanged, pre-existing behavior)", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await underDailyLimit(fakeDb(null, { message: "boom" }), "emp-1", "assistant")).toBe(
      false,
    );
    spy.mockRestore();
  });
});
