import { NextResponse, type NextRequest } from "next/server";
import { readHistoryParams } from "@/lib/history-params";
import { getCurrentEmployee } from "@/lib/session";
import { buildXlsx } from "@/lib/xlsx";
import { allowedScopes, loadHistory } from "@/server/history";
import { historyTables, logExport } from "@/server/history-export";

/** Excel download of my History (only what I may see; the download is recorded). */
export async function GET(request: NextRequest) {
  const me = await getCurrentEmployee();
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const { range, scope, kinds } = readHistoryParams(params, allowedScopes(me));

  const history = await loadHistory(me, range, scope, kinds);
  const bytes = buildXlsx(await historyTables(history, kinds));
  await logExport(me, kinds, scope, range, "xlsx");

  const name = `MV-Connect-${range.from}-to-${range.to}.xlsx`;
  return new NextResponse(bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
