"use client";

import { CalendarDays, Columns3, Plus, Settings2, Table2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition, type DragEvent } from "react";
import { toast } from "sonner";
import { moveItemAction } from "@/app/(app)/trackers/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import type { Tracker, TrackerField, TrackerItem } from "@/lib/trackers";
import { cn } from "@/lib/utils";
import { ItemSheet } from "./item-sheet";
import { SetupSheet } from "./setup-sheet";

/** At most this many cards in a final column (Published, Converted…); newest first. */
const END_COLUMN_LIMIT = 20;

/** How a box value reads on a card or in the table. */
export function showValue(
  field: TrackerField,
  value: string | number | undefined,
  format: ReturnType<typeof useFormatter>,
): string {
  if (value === undefined || value === "") return "";
  if (field.type === "money") return `₹${format.number(Number(value))}`;
  if (field.type === "number") return format.number(Number(value));
  if (field.type === "date") {
    return format.dateTime(new Date(`${value}T00:00:00+05:30`), { day: "numeric", month: "short" });
  }
  return String(value);
}

export function TrackerView({
  tracker,
  items,
  team,
  names,
  meId,
  today,
  canSetUp,
  openItemId,
}: {
  tracker: Tracker;
  items: TrackerItem[];
  team: { id: string; name: string }[];
  names: Record<string, string>;
  meId: string;
  today: string;
  canSetUp: boolean;
  openItemId: string | null;
}) {
  const t = useTranslations("trackers");
  const format = useFormatter();
  const router = useRouter();
  const [layout, setLayout] = useState<"board" | "table">("board");
  const [onlyMine, setOnlyMine] = useState(false);
  const [query, setQuery] = useState("");
  const [sheet, setSheet] = useState<null | { item?: TrackerItem; stage?: string }>(() => {
    const item = openItemId ? items.find((i) => i.id === openItemId) : undefined;
    return item ? { item } : null;
  });
  const [setup, setSetup] = useState(false);
  // Moves shown at once, before the server answers (item id → stage).
  const [moved, setMoved] = useState<Record<string, string>>({});
  const [over, setOver] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const q = query.trim().toLowerCase();
  const shown = items
    .map((i) => (moved[i.id] ? { ...i, stage: moved[i.id]! } : i))
    .filter((i) => !onlyMine || i.ownerId === meId)
    .filter(
      (i) =>
        !q ||
        i.title.toLowerCase().includes(q) ||
        `#${i.number}` === q ||
        Object.values(i.values).some((v) => String(v).toLowerCase().includes(q)),
    );
  const cardFields = tracker.fields.filter((f) => f.type === "choice").slice(0, 2);

  const move = (itemId: string, stage: string) => {
    const item = shown.find((i) => i.id === itemId);
    if (!item || item.stage === stage) return;
    setMoved((m) => ({ ...m, [itemId]: stage }));
    startTransition(async () => {
      const result = await moveItemAction(itemId, stage);
      if (!result.ok) toast.error(t(`errors.${result.error}`));
      setMoved((m) => {
        const next = { ...m };
        delete next[itemId];
        return next;
      });
      router.refresh();
    });
  };
  const onDrop = (stage: string) => (e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData("text/plain");
    if (id) move(id, stage);
  };

  const due = (item: TrackerItem) => {
    if (!item.dueDate) return null;
    const end = tracker.stages.find((s) => s.key === item.stage)?.end;
    const late = !end && item.dueDate < today;
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1",
          late ? "font-semibold text-red" : "text-muted",
        )}
      >
        <CalendarDays className="size-3.5" aria-hidden />
        {format.dateTime(new Date(`${item.dueDate}T00:00:00+05:30`), {
          day: "numeric",
          month: "short",
        })}
        {late && ` · ${t("late")}`}
      </span>
    );
  };

  const card = (item: TrackerItem) => (
    <button
      type="button"
      onClick={() => setSheet({ item })}
      className="flex w-full flex-col gap-1.5 rounded-xl border border-line bg-surface p-3 text-left shadow-xs hover:shadow-md focus-visible:outline-2 focus-visible:outline-ink"
    >
      <span className="text-xs font-semibold text-muted tabular-nums">#{item.number}</span>
      <span className="leading-snug font-semibold [overflow-wrap:anywhere]">{item.title}</span>
      {cardFields.some((f) => item.values[f.key]) && (
        <span className="flex flex-wrap gap-1">
          {cardFields.map((f) =>
            item.values[f.key] ? (
              <span
                key={f.key}
                className="rounded-md bg-sunken px-1.5 py-0.5 text-xs font-semibold"
              >
                {String(item.values[f.key])}
              </span>
            ) : null,
          )}
        </span>
      )}
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {due(item)}
        {item.ownerId && <span className="text-muted">{names[item.ownerId] ?? "—"}</span>}
      </span>
    </button>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold lg:text-3xl">{tracker.name}</h1>
        <div className="flex flex-wrap items-center gap-2">
          {canSetUp && (
            <Button variant="secondary" onClick={() => setSetup(true)}>
              <Settings2 /> {t("setUp")}
            </Button>
          )}
          <Button onClick={() => setSheet({})}>
            <Plus /> {t("add", { item: tracker.itemLabel })}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-xl bg-sunken p-1" role="group" aria-label={t("view")}>
          {(["board", "table"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={layout === k}
              onClick={() => setLayout(k)}
              className={cn(
                "inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold",
                layout === k ? "bg-surface text-ink shadow-xs" : "text-muted",
              )}
            >
              {k === "board" ? (
                <Columns3 className="size-4" aria-hidden />
              ) : (
                <Table2 className="size-4" aria-hidden />
              )}
              {t(`views.${k}`)}
            </button>
          ))}
        </div>
        <div className="inline-flex rounded-xl bg-sunken p-1" role="group" aria-label={t("whose")}>
          {([false, true] as const).map((mine) => (
            <button
              key={String(mine)}
              type="button"
              aria-pressed={onlyMine === mine}
              onClick={() => setOnlyMine(mine)}
              className={cn(
                "min-h-11 rounded-lg px-3 text-sm font-semibold",
                onlyMine === mine ? "bg-surface text-ink shadow-xs" : "text-muted",
              )}
            >
              {mine ? t("mine") : t("everyone")}
            </button>
          ))}
        </div>
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          className="w-auto min-w-40 flex-1"
        />
      </div>

      {layout === "board" ? (
        <div className="-mx-4 overflow-x-auto px-4 pb-2 lg:mx-0 lg:px-0">
          <p className="mb-2 hidden text-sm text-muted lg:block">{t("boardHint")}</p>
          <div className="grid auto-cols-[minmax(15rem,1fr)] grid-flow-col gap-3">
            {tracker.stages.map((stage) => {
              const all = shown
                .filter((i) => i.stage === stage.key)
                .sort((a, b) =>
                  stage.end
                    ? b.updatedAt.localeCompare(a.updatedAt)
                    : (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"),
                );
              const list = stage.end ? all.slice(0, END_COLUMN_LIMIT) : all;
              return (
                <section
                  key={stage.key}
                  aria-labelledby={`stage-${stage.key}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOver(stage.key);
                  }}
                  onDragLeave={() => setOver((o) => (o === stage.key ? null : o))}
                  onDrop={onDrop(stage.key)}
                  className={cn(
                    "flex min-h-40 flex-col gap-2 rounded-2xl border-2 bg-sunken/60 p-2",
                    over === stage.key ? "border-dashed border-ink bg-ink/5" : "border-transparent",
                  )}
                >
                  <h2
                    id={`stage-${stage.key}`}
                    className="flex items-center gap-2 px-1 pt-1 text-sm font-bold tracking-wide uppercase"
                  >
                    {stage.label}
                    <span className="rounded-full bg-surface px-2 py-0.5 text-xs text-muted tabular-nums">
                      {all.length}
                    </span>
                  </h2>
                  <ul className="flex flex-col gap-2">
                    {list.map((item) => (
                      <li
                        key={item.id}
                        draggable
                        onDragStart={(e) => e.dataTransfer.setData("text/plain", item.id)}
                        onDragEnd={() => setOver(null)}
                        className="cursor-grab active:cursor-grabbing"
                      >
                        {card(item)}
                      </li>
                    ))}
                  </ul>
                  {all.length > list.length && (
                    <p className="px-1 text-xs text-muted">
                      {t("more", { count: all.length - list.length })}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => setSheet({ stage: stage.key })}
                    className="mt-auto inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm font-semibold text-muted hover:bg-surface hover:text-text"
                  >
                    <Plus className="size-4" aria-hidden /> {t("addHere")}
                  </button>
                </section>
              );
            })}
          </div>
        </div>
      ) : shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line bg-surface p-8 text-center text-muted">
          {t("empty")}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-line bg-sunken text-left text-muted">
              <tr>
                <th scope="col" className="px-3 py-2">
                  #
                </th>
                <th scope="col" className="px-3 py-2">
                  {t("titleField")}
                </th>
                <th scope="col" className="px-3 py-2">
                  {t("stage")}
                </th>
                <th scope="col" className="px-3 py-2">
                  {t("who")}
                </th>
                <th scope="col" className="px-3 py-2">
                  {t("due")}
                </th>
                {tracker.fields.map((f) => (
                  <th key={f.key} scope="col" className="px-3 py-2 whitespace-nowrap">
                    {f.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((item) => (
                <tr key={item.id} className="border-b border-line last:border-0 hover:bg-sunken/60">
                  <td className="px-3 py-2 text-muted tabular-nums">{item.number}</td>
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => setSheet({ item })}
                      className="min-h-11 text-left font-semibold hover:text-ink hover:underline"
                    >
                      {item.title}
                    </button>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {tracker.stages.find((s) => s.key === item.stage)?.label ?? item.stage}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {item.ownerId ? (names[item.ownerId] ?? "—") : ""}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">{due(item)}</td>
                  {tracker.fields.map((f) => (
                    <td key={f.key} className="px-3 py-2">
                      {f.type === "link" && item.values[f.key] ? (
                        <a
                          href={String(item.values[f.key])}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-ink underline"
                        >
                          {t("open")}
                        </a>
                      ) : (
                        showValue(f, item.values[f.key], format)
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {sheet && (
        <ItemSheet
          key={sheet.item?.id ?? `new-${sheet.stage ?? ""}`}
          tracker={tracker}
          item={sheet.item}
          stage={sheet.stage}
          team={team}
          names={names}
          meId={meId}
          onClose={() => {
            setSheet(null);
            router.refresh();
          }}
        />
      )}
      {setup && <SetupSheet tracker={tracker} onClose={() => setSetup(false)} />}
    </div>
  );
}
