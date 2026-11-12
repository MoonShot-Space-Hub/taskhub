"use client";

import { Archive, ExternalLink, Save } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  itemHistoryAction,
  saveItemAction,
  setItemArchivedAction,
} from "@/app/(app)/trackers/actions";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import type { Tracker, TrackerItem } from "@/lib/trackers";
import type { ItemHistory } from "@/server/trackers";

/** Add or change one tracker item: title, column, who, by when, and the tracker's boxes. */
export function ItemSheet({
  tracker,
  item,
  stage,
  team,
  names,
  meId,
  onClose,
}: {
  tracker: Tracker;
  item?: TrackerItem;
  stage?: string;
  team: { id: string; name: string }[];
  names: Record<string, string>;
  meId: string;
  onClose: () => void;
}) {
  const t = useTranslations("trackers");
  const format = useFormatter();
  const [title, setTitle] = useState(item?.title ?? "");
  const [stageKey, setStageKey] = useState(item?.stage ?? stage ?? tracker.stages[0]!.key);
  const [ownerId, setOwnerId] = useState(item ? (item.ownerId ?? "") : meId);
  const [dueDate, setDueDate] = useState(item?.dueDate ?? "");
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(item?.values ?? {}).map(([k, v]) => [k, String(v)])),
  );
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<ItemHistory | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (item) itemHistoryAction(item.id).then(setHistory);
  }, [item]);

  const label = (key: string) => {
    if (["title", "stage", "owner_id", "due_date", "created", "archived"].includes(key)) {
      return t(`historyFields.${key}` as "historyFields.title");
    }
    return tracker.fields.find((f) => f.key === key)?.label ?? key;
  };
  const shown = (key: string, value: string | null) => {
    if (value === null || value === "") return "—";
    if (key === "stage") return tracker.stages.find((s) => s.key === value)?.label ?? value;
    if (key === "owner_id") return names[value] ?? "—";
    return value;
  };

  function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await saveItemAction({
        id: item?.id ?? null,
        trackerId: tracker.id,
        title,
        stage: stageKey,
        ownerId: ownerId || null,
        dueDate: dueDate || null,
        values,
      });
      if (!result.ok) {
        const box =
          "field" in result && result.field
            ? tracker.fields.find((f) => f.key === result.field)
            : null;
        setError(
          box ? t("errors.valueInvalidBox", { box: box.label }) : t(`errors.${result.error}`),
        );
        return;
      }
      toast.success(t("saved"));
      onClose();
    });
  }

  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={item ? `#${item.number} · ${item.title}` : t("add", { item: tracker.itemLabel })}
      description={tracker.name}
    >
      <form onSubmit={save} className="flex flex-col gap-4">
        <Field label={t("titleField")}>
          <Input
            required
            autoFocus={!item}
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <Field label={t("stage")}>
          <Select value={stageKey} onChange={(e) => setStageKey(e.target.value)}>
            {tracker.stages.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t("who")}>
            <Select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
              <option value="">{t("nobody")}</option>
              {!team.some((p) => p.id === ownerId) && ownerId && (
                <option value={ownerId}>{names[ownerId] ?? "—"}</option>
              )}
              {team.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("due")}>
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
        </div>

        {tracker.fields.map((f) => (
          <Field key={f.key} label={f.label}>
            {f.type === "choice" ? (
              <Select
                value={values[f.key] ?? ""}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              >
                <option value="">—</option>
                {(f.options ?? []).map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </Select>
            ) : f.type === "text" ? (
              <Textarea
                rows={2}
                maxLength={2000}
                value={values[f.key] ?? ""}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              />
            ) : (
              <span className="flex items-center gap-2">
                <Input
                  type={
                    f.type === "date"
                      ? "date"
                      : f.type === "link"
                        ? "url"
                        : f.type === "phone"
                          ? "tel"
                          : "text"
                  }
                  inputMode={f.type === "number" || f.type === "money" ? "decimal" : undefined}
                  value={values[f.key] ?? ""}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                  placeholder={f.type === "link" ? "https://…" : undefined}
                />
                {f.type === "link" && /^https?:\/\//i.test(values[f.key] ?? "") && (
                  <a
                    href={values[f.key]}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t("open")}
                    className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-line hover:bg-sunken"
                  >
                    <ExternalLink className="size-4" aria-hidden />
                  </a>
                )}
              </span>
            )}
          </Field>
        ))}

        {error && <ErrorText>{error}</ErrorText>}
        <Button type="submit" size="lg" block disabled={pending || !title.trim()}>
          <Save /> {t("save")}
        </Button>
      </form>

      {item && (
        <div className="mt-6 flex flex-col gap-4">
          <section>
            <h3 className="mb-2 font-semibold">{t("history")}</h3>
            {history === null ? (
              <p className="text-sm text-muted">{t("loading")}</p>
            ) : (
              <ul className="flex flex-col gap-1.5 text-sm">
                {history.map((h) => (
                  <li key={h.id} className="border-l-2 border-line pl-3">
                    <span className="font-semibold">
                      {h.actorLabel === "Manual"
                        ? t("manual")
                        : h.actorId
                          ? (names[h.actorId] ?? "—")
                          : "—"}
                    </span>{" "}
                    {h.field === "created"
                      ? t("historyCreated")
                      : h.field === "archived"
                        ? t(h.newValue === "restored" ? "historyRestored" : "historyArchived")
                        : t("historyChanged", {
                            field: label(h.field),
                            from: shown(h.field, h.oldValue),
                            to: shown(h.field, h.newValue),
                          })}
                    <span className="text-muted">
                      {" · "}
                      {format.dateTime(new Date(h.createdAt), {
                        day: "numeric",
                        month: "short",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <Button
            variant="danger"
            disabled={pending}
            onClick={() => {
              if (!window.confirm(t("archiveConfirm"))) return;
              startTransition(async () => {
                const result = await setItemArchivedAction(item.id, true);
                if (!result.ok) {
                  toast.error(t(`errors.${result.error}`));
                  return;
                }
                toast.success(t("archived"));
                onClose();
              });
            }}
          >
            <Archive /> {t("archive")}
          </Button>
        </div>
      )}
    </Sheet>
  );
}
