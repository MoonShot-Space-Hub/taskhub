import { describe, expect, it } from "vitest";
import { importDate, validateTaskImport, type ImportCell } from "./task-import";
import { buildXlsx } from "./xlsx";
import { readXlsx } from "./xlsx-read";

const HEADER = ["What", "Who (email)", "By when (DD-MM-YYYY)", "Priority", "Details"];
const people: Record<string, { id: string; name: string }> = {
  "asha@example.com": { id: "p1", name: "Asha" },
  "ravi@example.com": { id: "p2", name: "Ravi" },
};
const ctx = {
  today: "2026-11-13",
  findPerson: (email: string) => people[email] ?? null,
  canAssign: (id: string) => id === "p1",
};

describe("importDate", () => {
  it("reads Excel date numbers and common written dates", () => {
    expect(importDate(46344)).toBe("2026-11-18"); // Excel number for 18 Nov 2026
    expect(importDate("2026-11-20")).toBe("2026-11-20");
    expect(importDate("20-11-2026")).toBe("2026-11-20");
    expect(importDate("20/11/2026")).toBe("2026-11-20");
    expect(importDate("5.1.2027")).toBe("2027-01-05");
  });
  it("rejects dates that don't exist", () => {
    expect(importDate("31-02-2026")).toBeNull();
    expect(importDate("tomorrow")).toBeNull();
    expect(importDate(null)).toBeNull();
  });
});

describe("validateTaskImport", () => {
  it("accepts a correct sheet (any column order, blank rows skipped)", () => {
    const rows: ImportCell[][] = [
      ["Details", "What", "who", "BY WHEN", "Priority"],
      ["Use the new logo", "Diwali poster", "Asha@Example.com", "20-11-2026", "High"],
      [null, null, null, null, null],
      ["", "Reel script", "asha@example.com", 46344, ""],
    ];
    const result = validateTaskImport(rows, ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.tasks).toEqual([
      expect.objectContaining({
        row: 2,
        title: "Diwali poster",
        ownerId: "p1",
        dueDate: "2026-11-20",
        priority: "high",
        details: "Use the new logo",
      }),
      expect.objectContaining({
        row: 4,
        title: "Reel script",
        dueDate: "2026-11-18",
        priority: "medium",
      }),
    ]);
  });

  it("refuses the whole sheet when the columns are not the sample's", () => {
    const result = validateTaskImport(
      [
        ["Task", "Owner", "Due"],
        ["x", "y", "z"],
      ],
      ctx,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.map((e) => e.problem)).toEqual(
      expect.arrayContaining(["unknownColumn", "missingColumn"]),
    );
  });

  it("names the row and column of every problem, and imports nothing", () => {
    const rows: ImportCell[][] = [
      HEADER,
      ["", "asha@example.com", "20-11-2026", "", ""], // no title
      ["Call client", "nobody@example.com", "20-11-2026", "", ""], // unknown person
      ["Call client", "ravi@example.com", "20-11-2026", "", ""], // may not assign to Ravi
      ["Call client", "asha@example.com", "01-11-2026", "", ""], // date in the past
      ["Call client", "asha@example.com", "next week", "Urgent", ""], // bad date + priority
      ["Fine task", "asha@example.com", "20-11-2026", "", ""],
      ["Fine task", "asha@example.com", "2026-11-20", "", ""], // duplicate of row 7
    ];
    const result = validateTaskImport(rows, ctx);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual([
      { row: 2, column: "What", problem: "required" },
      { row: 3, column: "Who (email)", problem: "unknownPerson", value: "nobody@example.com" },
      { row: 4, column: "Who (email)", problem: "notAllowed", value: "Ravi" },
      { row: 5, column: "By when (DD-MM-YYYY)", problem: "datePast", value: "2026-11-01" },
      { row: 6, column: "By when (DD-MM-YYYY)", problem: "badDate", value: "next week" },
      { row: 6, column: "Priority", problem: "badPriority", value: "Urgent" },
      { row: 8, column: "What", problem: "duplicate", value: "7" },
    ]);
  });

  it("needs at least one task and at most 300", () => {
    expect(validateTaskImport([HEADER], ctx)).toEqual({
      ok: false,
      errors: [{ row: 0, column: "", problem: "noRows" }],
    });
    const many = Array.from({ length: 301 }, (_, i) => [`T${i}`, "asha@example.com", "20-11-2026"]);
    const result = validateTaskImport([HEADER, ...many], ctx);
    expect(result.ok).toBe(false);
  });
});

describe("readXlsx", () => {
  it("reads back an Excel file (text and numbers, empty cells kept in place)", () => {
    const bytes = buildXlsx([
      { name: "Tasks", rows: [HEADER, ["Poster", "asha@example.com", 46344, null, "Big"]] },
      { name: "How to fill", rows: [["Read me"]] },
    ]);
    expect(readXlsx(bytes, "Tasks")).toEqual([
      HEADER,
      ["Poster", "asha@example.com", 46344, null, "Big"],
    ]);
    expect(readXlsx(bytes, "How to fill")).toEqual([["Read me"]]);
  });

  it("refuses files that are not Excel", () => {
    expect(() => readXlsx(new TextEncoder().encode("name,email\nA,b"))).toThrow();
  });
});

describe("readXlsx empty rows", () => {
  it("an empty self-closing row doesn't swallow the next row", () => {
    // Build a sheet by hand: row 2 is <row r="2"/>.
    const bytes = buildXlsx([
      { name: "Tasks", rows: [HEADER, [], ["Poster", "asha@example.com", "20-11-2026"]] },
    ]);
    const rows = readXlsx(bytes, "Tasks");
    expect(rows[2]?.[0]).toBe("Poster");
  });
});
