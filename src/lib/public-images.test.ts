import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Code files under `dir`, tests left out (they use made-up image names). */
function codeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return codeFiles(path);
    return /\.(tsx?|css)$/.test(e.name) && !e.name.includes(".test.") ? [path] : [];
  });
}

describe("images the app shows", () => {
  // 2027-01-02: a tab icon was replaced and the side menu, which also used it, broke.
  it("every image in the code is really in public/", () => {
    const missing = [...codeFiles("src"), "public/sw.js"].flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/["'(`](\/[\w/-]+\.(?:svg|png|jpe?g|webp|ico))/g)]
        .map((m) => m[1] ?? "")
        .filter((src) => !existsSync(join("public", src)))
        .map((src) => `${file}: ${src}`),
    );
    expect(missing).toEqual([]);
  });
});
