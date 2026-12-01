import "server-only";
import { addDays, istDate, startOfWeek, weekday } from "@/lib/dates";
import { hasCompanyView } from "@/lib/permissions";
import { periodKey, type Frequency } from "@/lib/routine";
import type { CurrentEmployee } from "@/lib/session";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { createSessionClient } from "@/lib/supabase/server";
import type { TaskStatus } from "@/lib/tasks/model";
import { istToIso } from "@/lib/when";
import { loadDirectory } from "./directory";
import { loadMeetings } from "./meetings";

/**
 * Past work for a period, read through the person's own session (Row Level
 * Security): Employee → own; HOD → their teams; leaders → everyone.
 * Messages are never included (owner's decision).
 */

export const HISTORY_KINDS = ["tasks", "routine", "meetings", "reminders"] as const;
export type HistoryKind = (typeof HISTORY_KINDS)[number];
export const SCOPES = ["mine", "team", "all"] as const;
export type Scope = (typeof SCOPES)[number];

export function allowedScopes(me: CurrentEmployee): Scope[] {
  if (hasCompanyView(me)) return ["mine", "team", "all"];
  return ["mine", "team"];
}

export type HistoryTask = {
  id: string;
  code: string;
  title: string;
  owner: string;
  givenBy: string;
  team: string;
  createdOn: string;
  dueDate: string;
  status: TaskStatus;
  doneOn: string | null;
  onTime: boolean | null;
};

export type HistoryRoutine = {
  person: string;
  item: string;
  frequency: Frequency;
  period: string; // day, week's Monday or month
  done: boolean;
};

export type HistoryMeeting = {
  id: string;
  date: string;
  time: string;
  title: string;
  organiser: string;
  myAnswer: string;
  people: number;
};

export type HistoryReminder = {
  date: string;
  time: string;
  message: string;
  forWhom: string;
  setBy: string;
  status: string;
};

export type History = {
  from: string;
  to: string;
  scope: Scope;
  tasks: HistoryTask[];
  routine: HistoryRoutine[];
  meetings: HistoryMeeting[];
  reminders: HistoryReminder[];
};

const isoDay = (iso: string | null) => (iso ? istDate(new Date(iso)) : null);
const isoTime = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));

export async function loadHistory(
  me: CurrentEmployee,
  range: { from: string; to: string },
  scope: Scope,
  kinds: readonly HistoryKind[] = HISTORY_KINDS,
): Promise<History> {
  const supabase = await createSessionClient();
  const { teams, people } = await loadDirectory();
  const personName = (id: string | null) => people.find((p) => p.id === id)?.name ?? "—";
  const teamName = (id: string | null) => teams.find((t) => t.id === id)?.name ?? "—";
  const startIso = istToIso(range.from, "00:00");
  const endIso = istToIso(addDays(range.to, 1), "00:00");
  const myTeams = [...new Set([...me.teamIds, ...me.leadTeamIds])];
  const inScope = people.filter((p) =>
    scope === "mine"
      ? p.id === me.id
      : scope === "team"
        ? [p.mainTeamId, ...p.extraTeamIds].some((t) => myTeams.includes(t))
        : !p.isHidden,
  );

  const empty = { tasks: [], routine: [], meetings: [], reminders: [] };
  const result: History = { from: range.from, to: range.to, scope, ...empty };

  // --- tasks: due, finished or given in the period ---------------------------------
  if (kinds.includes("tasks")) {
    const data = await fetchAll((from, to) => {
      let query = supabase
        .from("tasks")
        .select(
          "id, code, title, owner_id, created_by, team_id, due_date, status, done_at, created_at",
        )
        .or(
          `and(due_date.gte.${range.from},due_date.lte.${range.to}),` +
            `and(done_at.gte.${startIso},done_at.lt.${endIso}),` +
            `and(created_at.gte.${startIso},created_at.lt.${endIso})`,
        );
      if (scope === "mine") query = query.or(`owner_id.eq.${me.id},created_by.eq.${me.id}`);
      if (scope === "team") {
        query = query.in("team_id", myTeams.length ? myTeams : [me.mainTeamId]);
      }
      return query.order("due_date").order("id").range(from, to);
    });
    result.tasks = (data ?? []).map((t) => {
      const doneOn = isoDay(t.done_at as string | null);
      return {
        id: t.id as string,
        code: t.code as string,
        title: t.title as string,
        owner: personName(t.owner_id as string),
        givenBy: personName(t.created_by as string),
        team: teamName(t.team_id as string),
        createdOn: isoDay(t.created_at as string)!,
        dueDate: t.due_date as string,
        status: t.status as TaskStatus,
        doneOn,
        onTime: doneOn ? doneOn <= (t.due_date as string) : null,
      };
    });
  }

  // --- routine: every period each item was due, ticked or missed --------------------
  if (kinds.includes("routine") && inScope.length) {
    const ids = inScope.map((p) => p.id);
    const today = istDate();
    const lastDay = range.to < today ? range.to : today;
    // Ticks are read page by page: a team's month is thousands of rows, and one read
    // stops silently at 1,000 — ticked items then showed as missed (2026-12-01).
    const [{ data: items }, checks] = await Promise.all([
      supabase
        .from("routine_items")
        .select("id, title, frequency, employee_id, team_id, created_at, archived_at"),
      fetchAll<{ item_id: string; employee_id: string; period_key: string }>((from, to) =>
        supabase
          .from("routine_checks")
          .select("item_id, employee_id, period_key")
          .in("employee_id", ids)
          .gte("period_key", periodKey("monthly", range.from))
          .not("done_at", "is", null)
          .order("employee_id")
          .order("item_id")
          .order("period_key")
          .range(from, to),
      ),
    ]);
    const done = new Set(checks.map((c) => `${c.employee_id}:${c.item_id}:${c.period_key}`));
    for (const p of inScope) {
      const teamIds = [p.mainTeamId, ...p.extraTeamIds];
      for (const item of items ?? []) {
        const applies =
          item.employee_id === p.id || (item.team_id && teamIds.includes(item.team_id as string));
        if (!applies) continue;
        const frequency = item.frequency as Frequency;
        const start = isoDay(item.created_at as string)!;
        const stop = item.archived_at ? isoDay(item.archived_at as string)! : lastDay;
        const keys = new Set<string>();
        for (let d = range.from; d <= lastDay; d = addDays(d, 1)) {
          if (d < start || d > stop) continue;
          if (frequency === "daily" && weekday(d) === 0) continue;
          keys.add(periodKey(frequency, d));
        }
        for (const key of keys) {
          result.routine.push({
            person: p.name,
            item: item.title as string,
            frequency,
            period: frequency === "weekly" ? startOfWeek(key) : key,
            done: done.has(`${p.id}:${item.id}:${key}`),
          });
        }
      }
    }
    result.routine.sort(
      (a, b) => a.period.localeCompare(b.period) || a.person.localeCompare(b.person),
    );
  }

  // --- meetings (only meetings this person was invited to or organised) -------------
  if (kinds.includes("meetings")) {
    const meetings = await loadMeetings(startIso, endIso);
    result.meetings = meetings.map((m) => ({
      id: m.id,
      date: isoDay(m.startsAt)!,
      time: isoTime(m.startsAt),
      title: m.title,
      organiser: personName(m.createdBy),
      myAnswer: m.attendees.find((a) => a.employeeId === me.id)?.response ?? "pending",
      people: m.attendees.length,
    }));
  }

  // --- reminders for me or set by me ---------------------------------------------------
  if (kinds.includes("reminders")) {
    const { data } = await supabase
      .from("followups")
      .select("message, due_at, employee_id, created_by, status")
      .gte("due_at", startIso)
      .lt("due_at", endIso)
      .order("due_at")
      .limit(2000);
    result.reminders = (data ?? []).map((r) => ({
      date: isoDay(r.due_at as string)!,
      time: isoTime(r.due_at as string),
      message: r.message as string,
      forWhom: personName(r.employee_id as string),
      setBy: personName(r.created_by as string | null),
      status: r.status as string,
    }));
  }

  return result;
}
