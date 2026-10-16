import { getTranslations } from "next-intl/server";
import type { PersonRoutine } from "@/server/routine-queries";

/** HOD / leaders: routine done today per person (or per team) and what was missed yesterday. */
export async function TeamRoutine({
  rows,
  nameOf,
}: {
  rows: (PersonRoutine & { label?: string })[];
  nameOf: (id: string) => string;
}) {
  const t = await getTranslations("routine");
  const shown = rows.filter((r) => r.total > 0 || r.missedYesterday.length > 0);
  if (shown.length === 0) return <p className="px-4 py-4 text-muted">{t("teamEmpty")}</p>;
  return (
    <ul className="divide-y divide-line">
      {shown.map((r) => {
        const pct = r.total ? Math.round((r.done / r.total) * 100) : 0;
        return (
          <li key={r.personId} className="flex flex-col gap-1.5 px-4 py-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-semibold">{r.label ?? nameOf(r.personId)}</span>
              <span className="text-sm text-muted tabular-nums">
                {t("doneOf", { done: r.done, total: r.total })}
              </span>
            </div>
            <div
              className="h-2 overflow-hidden rounded-full bg-sunken"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              aria-label={t("doneOf", { done: r.done, total: r.total })}
            >
              <div className="h-full rounded-full bg-green" style={{ width: `${pct}%` }} />
            </div>
            {r.missedYesterday.length > 0 && (
              <p className="text-sm text-red">
                {t("missedYesterday", { count: r.missedYesterday.length })}:{" "}
                <span className="text-text">{r.missedYesterday.join(", ")}</span>
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
