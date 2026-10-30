"use client";

import { Diamond, Plus, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  removeMilestoneAction,
  saveMilestoneAction,
  setMilestoneDoneAction,
} from "@/app/(app)/tasks/projects/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import type { Milestone } from "@/server/projects";

/** Key dates of a project ("Launch – 15 Nov"). Ticked when reached; ◆ on the Timeline. */
export function Milestones({
  projectId,
  milestones,
  canEdit,
  today,
}: {
  projectId: string;
  milestones: Milestone[];
  canEdit: boolean;
  today: string;
}) {
  const t = useTranslations("projects");
  const format = useFormatter();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [pending, startTransition] = useTransition();

  if (milestones.length === 0 && !canEdit) return null;

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    startTransition(async () => {
      const result = await fn();
      if (result.ok) after?.();
      else toast.error(t(`errors.${result.error ?? "generic"}`));
    });
  const day = (d: string) =>
    format.dateTime(new Date(`${d}T00:00:00+05:30`), {
      day: "numeric",
      month: "short",
      weekday: "short",
    });

  return (
    <section aria-label={t("milestones")} className="rounded-xl border border-line p-3">
      <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold">
        <Diamond className="size-4 text-haldi" aria-hidden /> {t("milestones")}
      </h3>
      {milestones.length === 0 && <p className="text-sm text-muted">{t("noMilestones")}</p>}
      <ul className="flex flex-col">
        {milestones.map((m) => {
          const late = !m.done && m.dueDate < today;
          return (
            <li key={m.id} className="flex items-center gap-2">
              <label className="flex min-h-11 flex-1 items-center gap-3">
                <input
                  type="checkbox"
                  className="size-5 accent-[var(--ink)]"
                  checked={m.done}
                  disabled={!canEdit || pending}
                  onChange={(e) => run(() => setMilestoneDoneAction(m.id, e.target.checked))}
                />
                <span className={cn("flex-1", m.done && "text-muted line-through")}>{m.title}</span>
                <span className={cn("text-sm", late ? "font-semibold text-red" : "text-muted")}>
                  {day(m.dueDate)}
                  {late && ` · ${t("late")}`}
                </span>
              </label>
              {canEdit && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    if (window.confirm(t("removeMilestoneConfirm", { title: m.title }))) {
                      run(() => removeMilestoneAction(m.id));
                    }
                  }}
                  aria-label={t("removeMilestone", { title: m.title })}
                  className="flex size-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-sunken hover:text-red"
                >
                  <X className="size-4" aria-hidden />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {canEdit && (
        <form
          className="mt-2 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => saveMilestoneAction({ projectId, title, dueDate: date }),
              () => {
                setTitle("");
                setDate("");
              },
            );
          }}
        >
          <Input
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t("milestonePlaceholder")}
            aria-label={t("milestoneTitle")}
            className="min-w-40 flex-1"
          />
          <Input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-label={t("milestoneDate")}
            className="w-auto"
          />
          <Button
            type="submit"
            size="sm"
            variant="secondary"
            disabled={pending || !title.trim() || !date}
          >
            <Plus /> {t("addMilestone")}
          </Button>
        </form>
      )}
    </section>
  );
}
