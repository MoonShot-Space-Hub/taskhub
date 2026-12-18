import { describe, expect, it } from "vitest";
import { shortenBody } from "./long-message";

describe("shortenBody", () => {
  it("leaves a normal message whole", () => {
    expect(shortenBody("hello there")).toBeNull();
    expect(shortenBody("a".repeat(650))).toBeNull();
  });
  it("cuts a long message at a word", () => {
    const body = "word ".repeat(400);
    const short = shortenBody(body)!;
    expect(short.length).toBeLessThanOrEqual(600);
    expect(short.endsWith("word")).toBe(true);
  });
  it("cuts a message with many lines", () => {
    const body = Array.from({ length: 30 }, (_, i) => `line ${i}`).join("\n");
    expect(shortenBody(body)!.split("\n")).toHaveLength(12);
  });
});
