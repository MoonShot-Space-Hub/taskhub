"use client";

import { ArrowDown, ArrowUp, Plus, Save, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveTrackerSetupAction } from "@/app/(app)/trackers/actions";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import {
  FIELD_TYPES,
  keyFromLabel,
  type FieldType,
  type Tracker,
  type TrackerField,
  type TrackerStage,
} from "@/lib/trackers";

type FieldDraft = Omit<TrackerField, "options"> & { options: string };

/**
 * HOD / Manager / Admins: rename the tracker, change its columns (stages) and boxes.
 * Keys never change once made, so old items keep their values. A column that still has
 * items can't be removed (the server says so).
 */
export function SetupSheet({ tracker, onClose }: { tracker: Tracker; onClose: () => void }) {
  const t = useTranslations("trackers");
  const router = useRouter();
  const [name, setName] = useState(tracker.name);
  const [stages, setStages] = useState<TrackerStage[]>(tracker.stages);
  const [fields, setFields] = useState<FieldDraft[]>(
    tracker.fields.map((f) => ({ ...f, options: (f.options ?? []).join("\n") })),
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const moveStage = (i: number, by: number) =>
    setStages((list) => {
      const next = [...list];
      const [s] = next.splice(i, 1);
      next.splice(i + by, 0, s!);
      return next;
    });

  function save() {
    setError(null);
    startTransition(async () => {
      const result = await saveTrackerSetupAction(tracker.id, {
        name,
        stages: stages.map((s) => ({ ...s, end: s.end ?? null })),
        fields: fields.map((f) => ({
          key: f.key,
          label: f.label,
          type: f.type,
          ...(f.type === "choice"
            ? {
                options: f.options
                  .split(/\n|,/)
                  .map((o) => o.trim())
                  .filter(Boolean),
              }
            : {}),
        })),
      });
      if (!result.ok) return setError(t(`errors.${result.error}`));
      toast.success(t("saved"));
      router.refresh();
      onClose();
    });
  }

  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("setUp")}
      description={t("setUpHint")}
    >
      <div className="flex flex-col gap-5">
        <Field label={t("trackerName")}>
          <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        </Field>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 font-semibold">{t("columns")}</legend>
          {stages.map((s, i) => (
            <div
              key={s.key}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-2"
            >
              <Input
                value={s.label}
                maxLength={40}
                aria-label={t("columnName")}
                onChange={(e) =>
                  setStages((list) =>
                    list.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)),
                  )
                }
                className="min-w-32 flex-1"
              />
              <Select
                value={s.end ?? ""}
                aria-label={t("columnKind")}
                onChange={(e) =>
                  setStages((list) =>
                    list.map((x, j) =>
                      j === i ? { ...x, end: (e.target.value || null) as TrackerStage["end"] } : x,
                    ),
                  )
                }
                className="w-auto"
              >
                <option value="">{t("kinds.open")}</option>
                <option value="won">{t("kinds.won")}</option>
                <option value="lost">{t("kinds.lost")}</option>
              </Select>
              <span className="flex">
                <Button
                  size="icon"
                  variant="ghost"
                  disabled={i === 0}
                  onClick={() => moveStage(i, -1)}
                  aria-label={t("moveUp")}
                >
                  <ArrowUp />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  disabled={i === stages.length - 1}
                  onClick={() => moveStage(i, 1)}
                  aria-label={t("moveDown")}
                >
                  <ArrowDown />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="text-red"
                  disabled={stages.length <= 2}
                  onClick={() => setStages((list) => list.filter((_, j) => j !== i))}
                  aria-label={t("removeColumn", { name: s.label })}
                >
                  <X />
                </Button>
              </span>
            </div>
          ))}
          <div>
            <Button
              size="sm"
              variant="secondary"
              disabled={stages.length >= 20}
              onClick={() =>
                setStages((list) => [
                  ...list,
                  {
                    key: keyFromLabel(
                      t("newColumn"),
                      list.map((x) => x.key),
                    ),
                    label: t("newColumn"),
                  },
                ])
              }
            >
              <Plus /> {t("addColumn")}
            </Button>
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 font-semibold">{t("boxes")}</legend>
          {fields.map((f, i) => (
            <div key={f.key} className="flex flex-col gap-2 rounded-xl border border-line p-2">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={f.label}
                  maxLength={40}
                  aria-label={t("boxName")}
                  onChange={(e) =>
                    setFields((list) =>
                      list.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)),
                    )
                  }
                  className="min-w-32 flex-1"
                />
                <Select
                  value={f.type}
                  aria-label={t("boxType")}
                  onChange={(e) =>
                    setFields((list) =>
                      list.map((x, j) =>
                        j === i ? { ...x, type: e.target.value as FieldType } : x,
                      ),
                    )
                  }
                  className="w-auto"
                >
                  {FIELD_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {t(`types.${type}`)}
                    </option>
                  ))}
                </Select>
                <Button
                  size="icon"
                  variant="ghost"
                  className="text-red"
                  onClick={() => setFields((list) => list.filter((_, j) => j !== i))}
                  aria-label={t("removeBox", { name: f.label })}
                >
                  <X />
                </Button>
              </div>
              {f.type === "choice" && (
                <Textarea
                  rows={3}
                  value={f.options}
                  aria-label={t("choices")}
                  placeholder={t("choicesHint")}
                  onChange={(e) =>
                    setFields((list) =>
                      list.map((x, j) => (j === i ? { ...x, options: e.target.value } : x)),
                    )
                  }
                />
              )}
            </div>
          ))}
          <div>
            <Button
              size="sm"
              variant="secondary"
              disabled={fields.length >= 20}
              onClick={() =>
                setFields((list) => [
                  ...list,
                  {
                    key: keyFromLabel(
                      t("newBox"),
                      list.map((x) => x.key),
                    ),
                    label: t("newBox"),
                    type: "text",
                    options: "",
                  },
                ])
              }
            >
              <Plus /> {t("addBox")}
            </Button>
          </div>
        </fieldset>

        {error && <ErrorText>{error}</ErrorText>}
        <Button size="lg" block disabled={pending || !name.trim()} onClick={save}>
          <Save /> {t("save")}
        </Button>
      </div>
    </Sheet>
  );
}
