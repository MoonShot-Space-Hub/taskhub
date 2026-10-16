"use client";

import { Check, Settings2 } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { tickRoutineAction } from "@/app/actions/planner";
import { cn } from "@/lib/utils";
import type { MyRoutineItem } from "@/server/routine-queries";

/** Home: today's routine. Tap to tick; it resets by itself each day / week / month. */
export function RoutineCard({ items }: { items: MyRoutineItem[] }) {
  const t = useTranslations("routine");
  const te = useTranslations("errors");
  const format = useFormatter();
  const [shown, setShown] = useOptimistic(items, (list, change: { id: string; done: boolean }) =>
    list.map((i) => (i.id === change.id ? { ...i, done: change.done } : i)),
  );
  const [, startTransition] = useTransition();
  const doneCount = shown.filter((i) => i.done).length;

  function toggle(item: MyRoutineItem) {
    startTransition(async () => {
      setShown({ id: item.id, done: !item.done });
      const result = await tickRoutineAction(item.id, !item.done);
      if (!result.ok) toast.error(te("generic"));
    });
  }

  const groups = (["daily", "weekly", "monthly"] as const)
    .map((f) => ({ frequency: f, items: shown.filter((i) => i.frequency === f) }))
    .filter((g) => g.items.length > 0);

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface">
      <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <h2 className="font-semibold">
          {t("title")}{" "}
          {shown.length > 0 && (
            <span className="font-normal text-muted">
              {t("doneOf", { done: doneCount, total: shown.length })}
            </span>
          )}
        </h2>
        <Link
          href="/routine"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-ink hover:bg-sunken"
        >
          <Settings2 className="size-4" aria-hidden />
          {t("edit")}
        </Link>
      </header>

      {shown.length === 0 ? (
        <div className="flex flex-col items-start gap-3 px-4 py-4">
          <p className="text-muted">{t("empty")}</p>
          <Link
            href="/routine"
            className="inline-flex min-h-11 items-center rounded-xl bg-ink px-4 font-semibold text-ink-foreground"
          >
            {t("addFirst")}
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-1 px-2 py-2">
          {groups.map((g) => (
            <div key={g.frequency}>
              {groups.length > 1 && (
                <p className="px-2 pt-1 text-xs font-semibold tracking-wide text-muted uppercase">
                  {t(`groups.${g.frequency}`)}
                </p>
              )}
              <ul>
                {g.items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={item.done}
                      onClick={() => toggle(item)}
                      className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left hover:bg-sunken"
                    >
                      <span
                        className={cn(
                          "flex size-6 shrink-0 items-center justify-center rounded-md border-2",
                          item.done ? "border-green bg-green text-white" : "border-line",
                        )}
                        aria-hidden
                      >
                        {item.done && <Check className="size-4" strokeWidth={3} />}
                      </span>
                      <span className={cn("flex-1", item.done && "text-muted line-through")}>
                        {item.title}
                      </span>
                      {item.frequency !== "daily" && !item.done && (
                        <span
                          className={cn(
                            "shrink-0 text-xs font-medium",
                            item.late ? "text-red" : "text-muted",
                          )}
                        >
                          {item.late
                            ? t("late")
                            : t("byDay", {
                                date: format.dateTime(new Date(`${item.dueDate}T00:00:00+05:30`), {
                                  weekday: "short",
                                  day: "numeric",
                                  month: "short",
                                }),
                              })}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
