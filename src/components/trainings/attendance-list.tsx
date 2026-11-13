"use client";

import { Check, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { markAttendanceAction } from "@/app/actions/planner";
import { cn } from "@/lib/utils";

type Row = { employeeId: string; name: string; attended: boolean | null };

/** Training attendance: the Super Admin taps Attended / Absent for each person. */
export function AttendanceList({
  meetingId,
  rows,
  canMark,
}: {
  meetingId: string;
  rows: Row[];
  canMark: boolean;
}) {
  const t = useTranslations("trainings");
  const [list, setList] = useState(rows);
  const [busy, startTransition] = useTransition();
  const attended = list.filter((r) => r.attended === true).length;

  const mark = (row: Row, value: boolean) => {
    const next = row.attended === value ? null : value;
    setList((l) => l.map((r) => (r.employeeId === row.employeeId ? { ...r, attended: next } : r)));
    startTransition(async () => {
      const result = await markAttendanceAction(meetingId, row.employeeId, next);
      if (!result.ok) {
        toast.error(t("markFailed"));
        setList((l) =>
          l.map((r) => (r.employeeId === row.employeeId ? { ...r, attended: row.attended } : r)),
        );
      }
    });
  };

  const button = (active: boolean, tone: "green" | "red") =>
    cn(
      "inline-flex min-h-11 items-center gap-1 rounded-xl border px-3 text-sm font-semibold",
      active
        ? tone === "green"
          ? "border-green bg-green/10 text-green"
          : "border-red bg-red/10 text-red"
        : "border-line bg-surface text-muted hover:bg-sunken",
    );

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface">
      <h2 className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-2.5 font-semibold">
        {t("attendance")}
        <span className="text-sm font-normal text-muted">
          {t("attendedCount", { done: attended, total: list.length })}
        </span>
      </h2>
      <ul className="divide-y divide-line">
        {list.map((row) => (
          <li
            key={row.employeeId}
            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2"
          >
            <span className="min-w-0 [overflow-wrap:anywhere]">{row.name}</span>
            {canMark ? (
              <span className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  aria-pressed={row.attended === true}
                  onClick={() => mark(row, true)}
                  className={button(row.attended === true, "green")}
                >
                  <Check className="size-4" aria-hidden /> {t("attended")}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  aria-pressed={row.attended === false}
                  onClick={() => mark(row, false)}
                  className={button(row.attended === false, "red")}
                >
                  <X className="size-4" aria-hidden /> {t("absent")}
                </button>
              </span>
            ) : (
              <span
                className={cn(
                  "text-sm font-semibold",
                  row.attended === true
                    ? "text-green"
                    : row.attended === false
                      ? "text-red"
                      : "text-muted",
                )}
              >
                {row.attended === true
                  ? t("attended")
                  : row.attended === false
                    ? t("absent")
                    : t("notMarked")}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
