import { describe, expect, it } from "vitest";
import { parseBlocks, parseInline, safeHref, toggleCheck } from "./markdown";

describe("docs formatting", () => {
  it("reads headings, lists, checklists, quotes and lines", () => {
    const blocks = parseBlocks(
      "# Title\nSome text\nmore text\n\n- one\n- two\n1. first\n- [x] done\n- [ ] todo\n> note\n---",
    );
    expect(blocks.map((b) => b.kind)).toEqual(["h1", "p", "ul", "ol", "ul", "quote", "hr"]);
    const p = blocks[1]!;
    expect(p.kind === "p" && p.inline[0]).toEqual({ kind: "text", text: "Some text more text" });
    const checks = blocks[4]!;
    expect(checks.kind === "ul" && checks.items.map((i) => i.checked)).toEqual([true, false]);
  });

  it("reads bold, italic, code and links", () => {
    expect(parseInline("a **b** _c_ `d` [e](https://x.com)")).toEqual([
      { kind: "text", text: "a " },
      { kind: "bold", text: "b" },
      { kind: "text", text: " " },
      { kind: "italic", text: "c" },
      { kind: "text", text: " " },
      { kind: "code", text: "d" },
      { kind: "text", text: " " },
      { kind: "link", text: "e", href: "https://x.com" },
    ]);
  });

  it("never makes unsafe links", () => {
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("//evil.com")).toBeNull();
    expect(safeHref("/\\evil.com")).toBeNull();
    expect(safeHref("/a\\b")).toBeNull();
    expect(safeHref("/docs/abc")).toBe("/docs/abc");
    expect(safeHref("/tasks")).toBe("/tasks");
    expect(parseInline("[x](javascript:alert(1))")[0]!.kind).toBe("text");
  });

  it("ticks the right checklist item", () => {
    expect(toggleCheck("- [ ] a\ntext\n- [ ] b", 1)).toBe("- [ ] a\ntext\n- [x] b");
    expect(toggleCheck("- [x] a", 0)).toBe("- [ ] a");
  });
});
