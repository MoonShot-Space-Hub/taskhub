import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Phones (Version 2.7.1): a `grid` with columns only from sm:/lg: has no column rule on
 * phones, so one long line of text stretches the page sideways. Every grid needs a base
 * column rule (`grid-cols-1` = one column that can shrink) or its own sideways scroller.
 */
function tsxFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? tsxFiles(join(dir, e.name))
      : e.name.endsWith(".tsx")
        ? [join(dir, e.name)]
        : [],
  );
}

describe("phone layout", () => {
  it("every grid has a column rule that works on phones", () => {
    const bad: string[] = [];
    for (const file of tsxFiles("src")) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/className="([^"]*)"|cn\(\s*"([^"]*)"/g)) {
        const tokens = (m[1] ?? m[2] ?? "").split(/\s+/);
        if (!tokens.includes("grid")) continue;
        const ok = tokens.some(
          (t) =>
            t.startsWith("grid-cols-") || t.startsWith("auto-cols") || t.startsWith("grid-rows"),
        );
        if (!ok) bad.push(`${file}: ${tokens.join(" ")}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
