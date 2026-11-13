import { NextResponse } from "next/server";
import { getCurrentEmployee } from "@/lib/session";
import { IMPORT_COLUMNS, MAX_IMPORT_ROWS } from "@/lib/task-import";
import { buildXlsx } from "@/lib/xlsx";

/** The sample Excel for "Import tasks": an empty Tasks sheet + how to fill it. */
export async function GET() {
  await getCurrentEmployee(); // signed-in people only
  const bytes = buildXlsx([
    { name: "Tasks", rows: [IMPORT_COLUMNS.map((c) => c.header)] },
    {
      name: "How to fill",
      rows: [
        ["Column", "Must fill?", "What to write"],
        ["What", "Yes", "The task, in a few words (up to 300 letters)."],
        ["Who (email)", "Yes", "The work email of the person who will do it, as in MV Connect."],
        [
          "By when (DD-MM-YYYY)",
          "Yes",
          "The due date, e.g. 20-11-2026. Today or later, up to 2 years ahead.",
        ],
        ["Priority", "No", "Low, Medium or High. Empty = Medium."],
        ["Details", "No", "Anything else the person should know."],
        [],
        ["Rules"],
        ['• Fill the sheet called "Tasks". Keep the first row (the column names) as it is.'],
        ["• One row = one task. Empty rows are skipped."],
        [`• Up to ${MAX_IMPORT_ROWS} tasks in one file.`],
        ["• You can only give tasks to people you can give tasks to in the app."],
        ["• If any row is wrong, nothing is imported — the app shows which row and column to fix."],
        [],
        ["Example rows (copy the style, not these names)"],
        ["What", "Who (email)", "By when (DD-MM-YYYY)", "Priority", "Details"],
        [
          "Design the festival poster",
          "name@yourcompany.com",
          "20-11-2026",
          "High",
          "Use the new logo",
        ],
        ["Send the weekly report", "name@yourcompany.com", "21-11-2026", "", ""],
      ],
    },
  ]);
  return new NextResponse(bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="MV-Connect-task-import-sample.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
