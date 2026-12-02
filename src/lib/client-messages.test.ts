import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import { SERVER_ONLY_MESSAGES } from "./client-messages";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sourceFiles(join(dir, e.name))
      : /\.(tsx?|jsx?)$/.test(e.name) && !e.name.includes(".test.")
        ? [join(dir, e.name)]
        : [],
  );
}

describe("words sent to the browser", () => {
  it("no useTranslations() asks for a namespace kept on the server", () => {
    const bad: string[] = [];
    for (const file of sourceFiles("src")) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/useTranslations\(\s*"([^".]+)/g)) {
        const ns = m[1] ?? "";
        if (SERVER_ONLY_MESSAGES.has(ns)) bad.push(`${file}: ${ns}`);
      }
      // A namespace-less useTranslations() reads keys from every namespace.
      if (/useTranslations\(\s*\)/.test(text)) bad.push(`${file}: useTranslations()`);
    }
    expect(bad).toEqual([]);
  });

  it("every server-only namespace exists (no stale names)", () => {
    for (const ns of SERVER_ONLY_MESSAGES) expect(Object.keys(en)).toContain(ns);
  });
});
