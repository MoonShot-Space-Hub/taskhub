import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";

function keys(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe("translations", () => {
  it("English has no empty texts", () => {
    const empty = keys(en).filter((k) => {
      const value = k
        .split(".")
        .reduce<unknown>((o, part) => (o as Record<string, unknown>)[part], en);
      return typeof value === "string" && value.trim() === "";
    });
    expect(empty).toEqual([]);
  });
});
