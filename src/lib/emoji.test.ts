import { describe, expect, it } from "vitest";
import { EMOJI_GROUPS, QUICK_REACTIONS, isReactionEmoji } from "./emoji";

describe("isReactionEmoji", () => {
  it("accepts every emoji the picker offers", () => {
    for (const e of [...QUICK_REACTIONS, ...EMOJI_GROUPS.flatMap((g) => g.emojis)]) {
      expect(isReactionEmoji(e), e).toBe(true);
    }
  });

  it("refuses text, digits and empty values", () => {
    expect(isReactionEmoji("")).toBe(false);
    expect(isReactionEmoji("ok")).toBe(false);
    expect(isReactionEmoji("1")).toBe(false);
    expect(isReactionEmoji("👍 nice")).toBe(false);
    expect(isReactionEmoji("👍".repeat(9))).toBe(false);
  });
});
