"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import type { Cell } from "@/lib/xlsx";

/**
 * One History table. Computers: a full table (sort by tapping a heading). Phones: one
 * card per row with the first column as the heading. Long tables show 50 rows first.
 */
export function HistoryTable({
  title,
  rows,
  empty,
}: {
  title: string;
  rows: Cell[][];
  empty: string;
}) {
  const [sortBy, setSortBy] = useState<{ col: number; up: boolean } | null>(null);
  const [all, setAll] = useState(false);
  const head = rows[0] ?? [];
  let body = rows.slice(1);
  if (sortBy) {
    body = [...body].sort((a, b) => {
      const x = String(a[sortBy.col] ?? "");
      const y = String(b[sortBy.col] ?? "");
      return (sortBy.up ? 1 : -1) * x.localeCompare(y, undefined, { numeric: true });
    });
  }
  const shown = all ? body : body.slice(0, 50);

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface">
      <h2 className="border-b border-line px-4 py-2.5 font-semibold">
        {title} <span className="font-normal text-muted">({body.length})</span>
      </h2>
      {body.length === 0 ? (
        <p className="px-4 py-4 text-muted">{empty}</p>
      ) : (
        <>
          {/* Computers */}
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-sunken text-left">
                  {head.map((h, i) => (
                    <th key={i} scope="col" className="px-3 py-2 font-semibold whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          setSortBy((s) => ({ col: i, up: s?.col === i ? !s.up : true }))
                        }
                        className="inline-flex min-h-8 items-center gap-1 hover:text-ink"
                      >
                        {h}
                        {sortBy?.col === i && (
                          <ChevronDown
                            className={sortBy.up ? "size-3.5 rotate-180" : "size-3.5"}
                            aria-hidden
                          />
                        )}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((row, r) => (
                  <tr key={r} className="hover:bg-sunken/60">
                    {row.map((c, i) => (
                      <td key={i} className="px-3 py-2 align-top">
                        {c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Phones */}
          <ul className="divide-y divide-line lg:hidden">
            {shown.map((row, r) => (
              <li key={r} className="px-4 py-3">
                <p className="font-semibold break-words">{row[1] ?? row[0]}</p>
                <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 text-sm">
                  {row.map((c, i) =>
                    i === 1 || c === null || c === "" ? null : (
                      <div key={i} className="contents">
                        <dt className="text-muted">{head[i]}</dt>
                        <dd className="break-words">{c}</dd>
                      </div>
                    ),
                  )}
                </dl>
              </li>
            ))}
          </ul>
          {!all && body.length > 50 && (
            <button
              type="button"
              onClick={() => setAll(true)}
              className="min-h-11 w-full border-t border-line font-semibold text-ink hover:bg-sunken"
            >
              +{body.length - 50}
            </button>
          )}
        </>
      )}
    </section>
  );
}
