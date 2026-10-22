"use client";

import { Archive, ArchiveRestore, Search } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { restoreAccountAction, restoreToolAction } from "@/app/(app)/tools/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { DeleteForever } from "@/components/delete-forever";
import type { ArchivedItem } from "@/server/tool-queries";

/**
 * Archive (AI Automation, Devang, Admins): archived tools and accounts, with a search
 * box and "Restore". Nothing is ever deleted, so everything can come back from here.
 */
export function ArchiveSection({
  items,
  canPurge = false,
}: {
  items: ArchivedItem[];
  /** Super Admin: "Delete forever". */
  canPurge?: boolean;
}) {
  const t = useTranslations("tools");
  const te = useTranslations("errors");
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pending, startTransition] = useTransition();

  const q = query.trim().toLowerCase();
  const shown = items.filter(
    (i) => !q || i.name.toLowerCase().includes(q) || i.toolName.toLowerCase().includes(q),
  );

  function restore(item: ArchivedItem) {
    startTransition(async () => {
      const result =
        item.kind === "tool"
          ? await restoreToolAction(item.id)
          : await restoreAccountAction(item.id);
      if (result.ok) toast.success(t("restoredToast", { name: item.name }));
      else toast.error(te(`tool.${result.error}`));
    });
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-11 items-center gap-2 text-left text-lg font-semibold"
      >
        <Archive className="size-5 text-muted" aria-hidden />
        <span className="flex-1">{t("archiveTitle", { count: items.length })}</span>
        <span className="text-sm font-normal text-ink">{open ? t("hide") : t("open")}</span>
      </button>

      {open && (
        <>
          <label className="relative block">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
              aria-hidden
            />
            <Input
              type="search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("searchArchive")}
              aria-label={t("searchArchive")}
              className="pl-9"
            />
          </label>
          {shown.length === 0 ? (
            <p className="py-4 text-center text-muted">
              {items.length === 0 ? t("archiveEmpty") : t("noMatch")}
            </p>
          ) : (
            <ul className="max-h-[32rem] divide-y divide-line overflow-y-auto">
              {shown.map((item) => (
                <li
                  key={`${item.kind}-${item.id}`}
                  className="flex flex-wrap items-center gap-2 py-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{item.name}</span>
                    <span className="block truncate text-xs text-muted">
                      {item.kind === "tool" ? t("archivedTool") : item.toolName} ·{" "}
                      {format.dateTime(new Date(item.archivedAt), {
                        day: "numeric",
                        month: "short",
                      })}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={pending}
                    onClick={() => restore(item)}
                  >
                    <ArchiveRestore /> {t("restore")}
                  </Button>
                  {canPurge && (
                    <DeleteForever
                      kind={item.kind === "tool" ? "tool" : "toolAccount"}
                      id={item.id}
                      name={item.name}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
