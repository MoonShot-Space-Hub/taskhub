"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setWorkDayAction } from "@/app/(app)/me/calendar/actions";
import { useWorkCalendar } from "@/components/work-calendar-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { addDays, weekday } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { isWorkingDay } from "@/lib/workdays";

/**
 * One month at a time. Each day says "Work" or "Off" in words (colour only helps).
 * HR, Admin & Accounts, Admins and the Super Admin tap a day to mark it a working day,
 * a holiday, or back to normal.
 */
export function WorkCalendarView({
  today,
  canEdit,
  notes,
}: {
  today: string;
  canEdit: boolean;
  notes: Record<string, string>;
}) {
  const t = useTranslations("workCalendar");
  const te = useTranslations("errors");
  const format = useFormatter();
  const calendar = useWorkCalendar();
  const [month, setMonth] = useState(today.slice(0, 7)); // "2026-10"
  const [picked, setPicked] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const first = `${month}-01`;
  const lead = (weekday(first) + 6) % 7; // Monday first
  const days: string[] = [];
  for (let d = first; d.startsWith(month); d = addDays(d, 1)) days.push(d);
  const shift = (n: number) => {
    const [y, m] = month.split("-").map(Number);
    const next = new Date(Date.UTC(y!, m! - 1 + n, 1));
    setMonth(next.toISOString().slice(0, 7));
    setPicked(null);
  };
  const working = days.filter((d) => isWorkingDay(d, calendar)).length;
  const label = (d: string) =>
    format.dateTime(new Date(`${d}T00:00:00+05:30`), {
      weekday: "long",
      day: "numeric",
      month: "long",
    });

  function save(day: string, kind: "working" | "holiday" | "normal") {
    startTransition(async () => {
      const r = await setWorkDayAction({ day, kind, note: kind === "normal" ? "" : note });
      if (r.ok) {
        toast.success(t("saved"));
        setPicked(null);
        setNote("");
      } else toast.error(te("generic"));
    });
  }

  return (
    <div className="flex flex-col gap-4 lg:max-w-5xl">
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" size="icon" onClick={() => shift(-1)} aria-label={t("prev")}>
          <ChevronLeft />
        </Button>
        <h2 className="text-lg font-bold">
          {format.dateTime(new Date(`${first}T00:00:00+05:30`), { month: "long", year: "numeric" })}
        </h2>
        <Button variant="ghost" size="icon" onClick={() => shift(1)} aria-label={t("next")}>
          <ChevronRight />
        </Button>
      </div>
      <p className="text-center text-sm text-muted">{t("workingCount", { count: working })}</p>

      <div className="grid grid-cols-7 gap-1 text-center text-xs font-bold text-muted">
        {[1, 2, 3, 4, 5, 6, 0].map((w) => (
          <span key={w}>{t(`weekdays.${w}`)}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: lead }).map((_, i) => (
          <span key={`lead-${i}`} />
        ))}
        {days.map((d) => {
          const work = isWorkingDay(d, calendar);
          const mark = calendar[d];
          return (
            <button
              key={d}
              type="button"
              disabled={!canEdit}
              onClick={() => {
                setPicked(d);
                setNote(notes[d] ?? "");
              }}
              aria-label={`${label(d)}: ${work ? t("work") : mark === "holiday" ? t("holiday") : t("off")}`}
              className={cn(
                "flex min-h-14 flex-col items-center justify-center rounded-xl border text-sm disabled:cursor-default",
                work ? "border-line bg-surface" : "border-transparent bg-sunken text-muted",
                mark === "holiday" && "border-red/40 bg-red/10 text-red",
                mark === "working" && "border-green/50 bg-green/10 text-green",
                d === today && "ring-2 ring-ink",
                picked === d && "ring-2 ring-haldi",
              )}
            >
              <span className="font-bold tabular-nums">{Number(d.slice(8))}</span>
              <span className="text-[10px] leading-tight font-semibold">
                {mark === "holiday" ? t("holiday") : work ? t("work") : t("off")}
              </span>
            </button>
          );
        })}
      </div>

      {picked && canEdit && (
        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
          <p className="font-bold">{label(picked)}</p>
          <Input
            value={note}
            maxLength={120}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t("notePlaceholder")}
            aria-label={t("note")}
          />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={pending} onClick={() => save(picked, "working")}>
              {t("makeWorking")}
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={pending}
              onClick={() => save(picked, "holiday")}
            >
              {t("makeHoliday")}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={() => save(picked, "normal")}
            >
              {t("makeNormal")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setPicked(null)}>
              {t("cancel")}
            </Button>
          </div>
        </div>
      )}

      <ul className="flex flex-col gap-1 text-sm">
        {days
          .filter((d) => calendar[d] === "holiday" || calendar[d] === "working")
          .map((d) => (
            <li key={d} className="flex gap-2">
              <span
                className={cn(
                  "font-semibold",
                  calendar[d] === "holiday" ? "text-red" : "text-green",
                )}
              >
                {calendar[d] === "holiday" ? t("holiday") : t("workingSaturday")}
              </span>
              <span>{label(d)}</span>
              {notes[d] && <span className="text-muted">· {notes[d]}</span>}
            </li>
          ))}
      </ul>
    </div>
  );
}
