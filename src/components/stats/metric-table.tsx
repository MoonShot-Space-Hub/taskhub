import { cn } from "@/lib/utils";

export type MetricColumn = { key: string; label: string; total?: boolean };
export type MetricRow = { key: string; label: string; values: Record<string, string> };
export type MetricSection = { title?: string; rows: MetricRow[] };

/**
 * A clean report table (owner, 2026-12-18: "structured… not all boxes"): one row per
 * number, one column per campaign part or person, the total last in bold. Numbers the
 * team typed in come first, the worked-out ones (CPL, ROAS…) under their own heading.
 * Used by Home → Team Stats and Generate report for templates with worked-out numbers.
 */
export function MetricTable({
  corner,
  columns,
  sections,
}: {
  /** The top-left heading, over the row names. */
  corner: string;
  columns: MetricColumn[];
  sections: MetricSection[];
}) {
  const span = columns.length + 1;
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full text-sm">
        <thead className="bg-sunken text-xs text-muted">
          <tr>
            <th className="sticky left-0 z-10 bg-sunken px-3 py-2 text-left font-semibold">
              {corner}
            </th>
            {columns.map((c) => (
              <th
                key={c.key}
                className={cn(
                  "px-3 py-2 text-right font-semibold whitespace-nowrap",
                  c.total && "text-text",
                )}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        {sections.map((s, i) =>
          s.rows.length === 0 ? null : (
            <tbody key={i} className="divide-y divide-line border-t border-line">
              {s.title && (
                <tr>
                  <th
                    colSpan={span}
                    className="bg-surface px-3 pt-2.5 pb-1 text-left text-[11px] font-semibold tracking-wide text-muted uppercase"
                  >
                    {s.title}
                  </th>
                </tr>
              )}
              {s.rows.map((r) => (
                <tr key={r.key}>
                  <td className="sticky left-0 z-10 bg-surface px-3 py-1.5 text-muted">
                    {r.label}
                  </td>
                  {columns.map((c) => {
                    const v = r.values[c.key] ?? "—";
                    return (
                      <td
                        key={c.key}
                        className={cn(
                          "px-3 py-1.5 text-right whitespace-nowrap tabular-nums",
                          c.total && "bg-sunken/50 font-semibold",
                          v.startsWith("-") && "text-red",
                        )}
                      >
                        {v}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          ),
        )}
      </table>
    </div>
  );
}
