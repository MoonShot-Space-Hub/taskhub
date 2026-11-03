import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AutoPrint } from "@/components/history/auto-print";
import { readHistoryParams } from "@/lib/history-params";
import { getCurrentEmployee } from "@/lib/session";
import { allowedScopes, loadHistory } from "@/server/history";
import { historyTables, logExport } from "@/server/history-export";

export const metadata: Metadata = { title: "MV Connect report", robots: { index: false } };

/**
 * The PDF download: a clean printable report that opens the phone's / computer's
 * "Save as PDF". The browser draws Marathi and Hindi text correctly.
 */
export default async function PrintHistoryPage({ searchParams }: PageProps<"/print/history">) {
  const me = await getCurrentEmployee();
  const t = await getTranslations("history");
  const params = await searchParams;
  const { range, scope, kinds } = readHistoryParams(params, allowedScopes(me));
  const history = await loadHistory(me, range, scope, kinds);
  const tables = await historyTables(history, kinds);
  await logExport(me, kinds, scope, range, "pdf");

  return (
    <main className="mx-auto max-w-5xl bg-white p-6 text-black print:p-0">
      <AutoPrint label={t("printAgain")} />
      <header className="mb-4 border-b-2 border-black pb-2">
        <h1 className="text-2xl font-bold">MV Connect · {t("title")}</h1>
        <p>
          {me.name} · {range.from} → {range.to} · {t(`scopes.${scope}`)}
        </p>
      </header>
      {tables.map((sheet) => (
        <section key={sheet.name} className="mb-6 break-inside-avoid-page">
          <h2 className="mb-1 text-lg font-bold">
            {sheet.name} ({Math.max(0, sheet.rows.length - 1)})
          </h2>
          {sheet.rows.length <= 1 ? (
            <p className="text-sm">{t("nothing")}</p>
          ) : (
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr>
                  {sheet.rows[0]!.map((h, i) => (
                    <th key={i} className="border border-black/40 bg-black/5 px-1.5 py-1 text-left">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sheet.rows.slice(1).map((row, r) => (
                  <tr key={r} className="break-inside-avoid">
                    {row.map((c, i) => (
                      <td key={i} className="border border-black/40 px-1.5 py-1 align-top">
                        {c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      ))}
    </main>
  );
}
