import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import hi from "../../messages/hi.json";
import mr from "../../messages/mr.json";

function keys(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe("translations", () => {
  const english = keys(en).sort();

  it.each([
    ["Marathi", mr],
    ["Hindi", hi],
  ])("%s has exactly the same texts as English", (_name, messages) => {
    expect(keys(messages).sort()).toEqual(english);
  });

  it.each([
    ["Marathi", mr],
    ["Hindi", hi],
  ])("%s has no empty texts", (_name, messages) => {
    const empty = keys(messages).filter((k) => {
      const value = k
        .split(".")
        .reduce<unknown>((o, part) => (o as Record<string, unknown>)[part], messages);
      return typeof value === "string" && value.trim() === "";
    });
    expect(empty).toEqual([]);
  });
});
