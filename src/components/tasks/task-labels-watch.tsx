"use client";

import { Eye, EyeOff, Plus, Tag } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  createLabelAction,
  setTaskLabelAction,
  setWatchingAction,
} from "@/app/(app)/tasks/actions";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import type { Label } from "@/lib/tasks/model";
import { LABEL_DOT, LabelChip } from "./label-chip";

const COLORS = ["gray", "red", "orange", "amber", "green", "teal", "blue", "purple"] as const;

/**
 * Labels on the task (owner or managers change them; HODs and leaders can make new
 * ones) and Watch / Stop watching (anyone who can see the task).
 */
export function TaskLabelsWatch({
  taskId,
  labelIds,
  allLabels,
  watcherIds,
  meId,
  names,
  canLabel,
  canMakeLabels,
  canWatch,
  onChanged,
}: {
  taskId: string;
  labelIds: string[];
  allLabels: Label[];
  watcherIds: string[];
  meId: string;
  names: Record<string, string>;
  canLabel: boolean;
  canMakeLabels: boolean;
  canWatch: boolean;
  onChanged: () => void;
}) {
  const t = useTranslations("taskSheet");
  const te = useTranslations("errors");
  const [pending, startTransition] = useTransition();
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState<(typeof COLORS)[number]>("blue");

  const on = new Set(labelIds);
  const current = allLabels.filter((l) => on.has(l.id));
  const watching = watcherIds.includes(meId);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) {
        const known = ["nameTaken", "nameRequired"];
        toast.error(
          known.includes(result.error ?? "")
            ? t(`labelErrors.${result.error}` as "labelErrors.nameTaken")
            : te(`task.${result.error === "notAllowed" ? "notAllowed" : "generic"}`),
        );
      } else after?.();
      onChanged();
    });

  return (
    <div className="flex flex-col gap-3">
      {(current.length > 0 || canLabel) && (
        <div>
          <p className="mb-1 flex items-center gap-1.5 text-sm text-muted">
            <Tag className="size-4" aria-hidden /> {t("labels")}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {current.length === 0 && <span className="text-sm text-muted">{t("noLabels")}</span>}
            {current.map((l) => (
              <LabelChip key={l.id} label={l} className="text-sm" />
            ))}
          </div>
          {canLabel && (
            <details className="mt-2 rounded-xl border border-line px-3">
              <summary className="flex min-h-11 cursor-pointer items-center font-semibold">
                {t("editLabels")}
              </summary>
              {allLabels.length === 0 && (
                <p className="pb-2 text-sm text-muted">{t("noLabelsYet")}</p>
              )}
              <ul className="flex flex-col pb-2">
                {allLabels.map((l) => (
                  <li key={l.id}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3">
                      <input
                        type="checkbox"
                        className="size-5 accent-[var(--ink)]"
                        checked={on.has(l.id)}
                        disabled={pending}
                        onChange={(e) =>
                          run(() => setTaskLabelAction(taskId, l.id, e.target.checked))
                        }
                      />
                      <span
                        className={`size-3 rounded-full ${LABEL_DOT[l.color] ?? LABEL_DOT.gray}`}
                        aria-hidden
                      />
                      {l.name}
                    </label>
                  </li>
                ))}
              </ul>
              {canMakeLabels && (
                <form
                  className="flex flex-wrap items-end gap-2 border-t border-line py-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(
                      () => createLabelAction(newName, newColor),
                      () => setNewName(""),
                    );
                  }}
                >
                  <label className="flex min-w-40 flex-1 flex-col gap-1 text-sm font-semibold">
                    {t("newLabel")}
                    <Input
                      value={newName}
                      maxLength={40}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder={t("newLabelPlaceholder")}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-semibold">
                    {t("labelColor")}
                    <Select
                      value={newColor}
                      onChange={(e) => setNewColor(e.target.value as (typeof COLORS)[number])}
                    >
                      {COLORS.map((c) => (
                        <option key={c} value={c}>
                          {t(`colors.${c}`)}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <Button type="submit" variant="secondary" disabled={pending || !newName.trim()}>
                    <Plus /> {t("addLabel")}
                  </Button>
                </form>
              )}
            </details>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {canWatch && (
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={() => run(() => setWatchingAction(taskId, !watching))}
          >
            {watching ? <EyeOff /> : <Eye />} {watching ? t("stopWatching") : t("watch")}
          </Button>
        )}
        {watcherIds.length > 0 && (
          <p className="text-sm text-muted">
            {t("watchers", {
              names: watcherIds
                .map((id) => (id === meId ? t("you") : (names[id] ?? "—")))
                .join(", "),
            })}
          </p>
        )}
      </div>
    </div>
  );
}
