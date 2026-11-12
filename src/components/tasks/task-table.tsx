"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Stamp } from "@/components/stamp";
import { istDate } from "@/lib/dates";
import { isOverdue, type TaskRow } from "@/lib/tasks/model";
import { SORT_KEYS, sortTasks, type SortKey } from "@/lib/tasks/views";
import { cn } from "@/lib/utils";
import { LabelChip } from "./label-chip";
import { useTaskLabels } from "./labels-context";
import { TaskItem } from "./task-list";
import { useTaskSheet } from "./task-sheet-provider";

/**
 * Table: every task in one sortable list. Tap a column name to sort (again to reverse).
 * Phones get the same order as cards, with a "Sort by" choice, so nothing scrolls sideways.
 */
export function TaskTable({ tasks }: { tasks: TaskRow[] }) {
  const t = useTranslations("taskList");
  const tp = useTranslations("priority");
  const format = useFormatter();
  const { openTask, names } = useTaskSheet();
  const [key, setKey] = useState<SortKey>("due");
  const [ascending, setAscending] = useState(true);
  const today = istDate();

  if (tasks.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line bg-surface p-8 text-center text-muted">
        {t("empty")}
      </p>
    );
  }

  const rows = sortTasks(tasks, key, ascending, names);
  const sortBy = (k: SortKey) => {
    if (k === key) setAscending((a) => !a);
    else {
      setKey(k);
      setAscending(true);
    }
  };
  const date = (d: string) =>
    format.dateTime(new Date(`${d}T00:00:00+05:30`), { day: "numeric", month: "short" });
  const updated = (iso: string) =>
    format.dateTime(new Date(iso), { day: "numeric", month: "short" });

  const header = (k: SortKey, className?: string) => (
    <th
      scope="col"
      aria-sort={key === k ? (ascending ? "ascending" : "descending") : undefined}
      className={cn("px-2 py-1 text-left font-semibold", className)}
    >
      <button
        type="button"
        onClick={() => sortBy(k)}
        className="inline-flex min-h-11 items-center gap-1 rounded-lg px-1 hover:text-ink"
      >
        {t(`columns.${k}`)}
        {key === k &&
          (ascending ? (
            <ArrowUp className="size-4" aria-hidden />
          ) : (
            <ArrowDown className="size-4" aria-hidden />
          ))}
      </button>
    </th>
  );

  return (
    <>
      {/* Phones: cards in the chosen order. */}
      <div className="lg:hidden">
        <label className="mb-3 flex items-center gap-2 text-sm font-semibold">
          {t("sortBy")}
          <select
            value={`${key}:${ascending ? "up" : "down"}`}
            onChange={(e) => {
              const [k, dir] = e.target.value.split(":");
              setKey(k as SortKey);
              setAscending(dir === "up");
            }}
            className="min-h-11 flex-1 rounded-xl border border-line bg-surface px-3 text-base font-normal"
          >
            {SORT_KEYS.flatMap((k) => [
              <option key={`${k}:up`} value={`${k}:up`}>
                {t(`columns.${k}`)} ↑
              </option>,
              <option key={`${k}:down`} value={`${k}:down`}>
                {t(`columns.${k}`)} ↓
              </option>,
            ])}
          </select>
        </label>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {rows.map((task) => (
            <li key={task.id}>
              <TaskItem task={task} />
            </li>
          ))}
        </ul>
      </div>

      {/* Computers: a real table. */}
      <div className="hidden overflow-hidden rounded-2xl border border-line bg-surface lg:block">
        <table className="w-full text-sm">
          <thead className="border-b border-line bg-sunken text-muted">
            <tr>
              {header("code", "w-24")}
              {header("title")}
              {header("owner")}
              {header("team")}
              {header("due")}
              {header("priority")}
              {header("status")}
              {header("updated")}
            </tr>
          </thead>
          <tbody>
            {rows.map((task) => {
              const late = isOverdue(task, today);
              return (
                <tr key={task.id} className="border-b border-line last:border-0 hover:bg-sunken/60">
                  <td className="px-3 py-2 text-muted tabular-nums">{task.code}</td>
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => openTask(task.id)}
                      className="min-h-11 text-left font-semibold [overflow-wrap:anywhere] hover:text-ink hover:underline"
                    >
                      {task.title}
                    </button>
                    <RowLabels ids={task.labelIds} />
                  </td>
                  <td className="px-3 py-2">{names.people[task.ownerId] ?? "—"}</td>
                  <td className="px-3 py-2">{names.teams[task.teamId] ?? "—"}</td>
                  <td
                    className={cn("px-3 py-2 whitespace-nowrap", late && "font-semibold text-red")}
                  >
                    {date(task.dueDate)}
                    {late && <span> · {t("late")}</span>}
                  </td>
                  <td
                    className={cn(
                      "px-3 py-2",
                      task.priority === "high" && "font-semibold text-red",
                    )}
                  >
                    {tp(task.priority)}
                  </td>
                  <td className="px-3 py-2">
                    <Stamp status={task.status} />
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-muted">
                    {updated(task.lastUpdateAt)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function RowLabels({ ids }: { ids: string[] | undefined }) {
  const labels = useTaskLabels(ids);
  if (labels.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1 pb-1">
      {labels.map((l) => (
        <LabelChip key={l.id} label={l} />
      ))}
    </span>
  );
}
