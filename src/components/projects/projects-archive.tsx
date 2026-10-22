"use client";

import { Archive, ArchiveRestore } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { restoreProjectItemAction } from "@/app/(app)/tasks/projects/actions";
import { DeleteForever } from "@/components/delete-forever";
import { Button } from "@/components/ui/button";
import type { ArchivedProjectItem } from "@/server/projects";

/** Archived projects and tasks: Restore (AI Automation) · Delete forever (Super Admin). */
export function ProjectsArchive({
  items,
  canEdit,
  canPurge,
}: {
  items: ArchivedProjectItem[];
  canEdit: boolean;
  canPurge: boolean;
}) {
  const t = useTranslations("projects");
  const te = useTranslations("errors");
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  if (items.length === 0) return null;
  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-11 items-center gap-2 text-left font-bold"
      >
        <Archive className="size-5 text-muted" aria-hidden />
        <span className="flex-1">{t("archiveTitle", { count: items.length })}</span>
        <span className="text-sm font-normal text-ink">{open ? t("hide") : t("open")}</span>
      </button>
      {open && (
        <ul className="divide-y divide-line">
          {items.map((item) => (
            <li key={`${item.level}-${item.id}`} className="flex flex-wrap items-center gap-2 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{item.name}</span>
                <span className="block truncate text-xs text-muted">
                  {item.level === "project"
                    ? t("levelProject")
                    : `${t("levelTask")} · ${item.parent}`}{" "}
                  · {format.dateTime(new Date(item.archivedAt), { day: "numeric", month: "short" })}
                </span>
              </span>
              {canEdit && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const r = await restoreProjectItemAction(item.level, item.id);
                      if (r.ok) toast.success(t("restored"));
                      else toast.error(te("generic"));
                    })
                  }
                >
                  <ArchiveRestore /> {t("restore")}
                </Button>
              )}
              {canPurge && (
                <DeleteForever
                  kind={item.level === "project" ? "project" : "projectTask"}
                  id={item.id}
                  name={item.name}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
