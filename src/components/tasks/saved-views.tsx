"use client";

import { Bookmark, BookmarkPlus, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { removeViewAction, saveViewAction } from "@/app/(app)/tasks/actions";
import { cn } from "@/lib/utils";

/**
 * A person's own one-tap filters ("Content · High · this week"). "Save this view"
 * keeps the filters that are on now; × removes one (kept in the database). Renders
 * its own chips only (no wrapping row) — the caller shares one row with the label
 * chips above it, so the filter area has one fewer stacked row (owner, 2026-11-26:
 * the filter area "looking too messy").
 */
export function SavedViews({
  views,
  currentQuery,
}: {
  views: { id: string; name: string; query: string }[];
  currentQuery: string;
}) {
  const t = useTranslations("taskList");
  const te = useTranslations("errors");
  const [pending, startTransition] = useTransition();

  const save = () => {
    const name = window.prompt(t("saveViewName"))?.trim();
    if (!name) return;
    startTransition(async () => {
      const result = await saveViewAction(name, currentQuery);
      if (result.ok) toast.success(t("viewSaved"));
      else toast.error(result.error === "notAllowed" ? t("tooManyViews") : te("generic"));
    });
  };
  const remove = (id: string, name: string) => {
    if (!window.confirm(t("removeViewConfirm", { name }))) return;
    startTransition(async () => {
      const result = await removeViewAction(id);
      if (!result.ok) toast.error(te("generic"));
    });
  };

  return (
    <>
      {views.map((v) => {
        const active = v.query === currentQuery;
        return (
          <span
            key={v.id}
            className={cn(
              "inline-flex shrink-0 items-center rounded-full border",
              active ? "border-ink bg-ink/10 text-ink" : "border-line bg-surface",
            )}
          >
            <Link
              href={`/tasks?${v.query}`}
              aria-current={active ? "true" : undefined}
              className="inline-flex min-h-11 items-center gap-1.5 pr-1 pl-4 font-semibold whitespace-nowrap"
            >
              <Bookmark className="size-4" aria-hidden />
              {v.name}
            </Link>
            <button
              type="button"
              disabled={pending}
              onClick={() => remove(v.id, v.name)}
              aria-label={t("removeView", { name: v.name })}
              className="flex size-11 items-center justify-center rounded-full text-muted hover:text-red"
            >
              <X className="size-4" aria-hidden />
            </button>
          </span>
        );
      })}
      <button
        type="button"
        disabled={pending}
        onClick={save}
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-line px-4 font-semibold whitespace-nowrap text-muted hover:bg-sunken"
      >
        <BookmarkPlus className="size-4" aria-hidden />
        {t("saveView")}
      </button>
    </>
  );
}
