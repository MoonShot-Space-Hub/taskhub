import "server-only";
import { getTranslations } from "next-intl/server";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import type { Cell, Sheet } from "@/lib/xlsx";
import type { History, HistoryKind, Scope } from "./history";

/** Turns a History into tables (Excel sheets and the printable PDF use the same). */
export async function historyTables(
  history: History,
  kinds: readonly HistoryKind[],
): Promise<Sheet[]> {
  const t = await getTranslations("history");
  const ts = await getTranslations("status");
  const tr = await getTranslations("routine");
  const tp = await getTranslations("planner");
  const yes = t("yes");
  const no = t("no");
  const sheets: Sheet[] = [];

  if (kinds.includes("tasks")) {
    sheets.push({
      name: t("kinds.tasks"),
      rows: [
        [
          t("col.code"),
          t("col.title"),
          t("col.owner"),
          t("col.givenBy"),
          t("col.team"),
          t("col.created"),
          t("col.due"),
          t("col.status"),
          t("col.done"),
          t("col.onTime"),
        ],
        ...history.tasks.map((x): Cell[] => [
          x.code,
          x.title,
          x.owner,
          x.givenBy,
          x.team,
          x.createdOn,
          x.dueDate,
          ts(x.status),
          x.doneOn,
          x.onTime === null ? "" : x.onTime ? yes : no,
        ]),
      ],
    });
  }
  if (kinds.includes("routine")) {
    sheets.push({
      name: t("kinds.routine"),
      rows: [
        [t("col.period"), t("col.person"), t("col.item"), t("col.howOften"), t("col.doneQ")],
        ...history.routine.map((x): Cell[] => [
          x.period,
          x.person,
          x.item,
          tr(`frequency.${x.frequency}`),
          x.done ? yes : t("missed"),
        ]),
      ],
    });
  }
  if (kinds.includes("meetings")) {
    sheets.push({
      name: t("kinds.meetings"),
      rows: [
        [
          t("col.date"),
          t("col.time"),
          t("col.title"),
          t("col.organiser"),
          t("col.myAnswer"),
          t("col.people"),
        ],
        ...history.meetings.map((x): Cell[] => [
          x.date,
          x.time,
          x.title,
          x.organiser,
          x.myAnswer === "pending" ? tp("notAnswered") : tp(`response.${x.myAnswer as "yes"}`),
          x.people,
        ]),
      ],
    });
  }
  if (kinds.includes("reminders")) {
    sheets.push({
      name: t("kinds.reminders"),
      rows: [
        [
          t("col.date"),
          t("col.time"),
          t("col.reminder"),
          t("col.forWhom"),
          t("col.setBy"),
          t("col.status"),
        ],
        ...history.reminders.map((x): Cell[] => [
          x.date,
          x.time,
          x.message,
          x.forWhom,
          x.setBy,
          t(`reminderStatus.${x.status as "sent"}`),
        ]),
      ],
    });
  }
  return sheets;
}

/** Every download is recorded (who, what, which dates, format). */
export async function logExport(
  me: CurrentEmployee,
  kinds: readonly HistoryKind[],
  scope: Scope,
  range: { from: string; to: string },
  format: "xlsx" | "pdf",
) {
  const { error } = await createServiceClient(me.id)
    .from("data_exports")
    .insert({
      employee_id: me.id,
      kinds: [...kinds],
      scope,
      period_from: range.from,
      period_to: range.to,
      format,
    });
  if (error) console.error("Could not record download:", error.message);
}
