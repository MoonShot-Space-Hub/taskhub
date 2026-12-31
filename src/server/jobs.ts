import "server-only";
import { isWorkingDay, nextWorkingDay, type WorkCalendar } from "@/lib/workdays";
import { loadWorkCalendar } from "./work-calendar";
import { addDays } from "@/lib/dates";
import type { Alert } from "@/lib/notifications";
import { periodKey, showsOn, type Frequency } from "@/lib/routine";
import { createServiceClient } from "@/lib/supabase/admin";
import { isoToIst, nextMeetingTime, nextRepeat } from "@/lib/when";
import { notify } from "./notify";
import { toolsHousekeeping } from "./tools";
import { statsAskReminders, statsAutoApprove, statsDueReminders } from "./stats";
import { sendTrainingDueReminders } from "./trainings";
import { sendNewsDigest } from "./research-news";
import { transcribeWaiting } from "./recordings";
import { refreshFeeds } from "./update-feeds";

/**
 * The 5-minute timer (Supabase pg_cron → /api/cron/tick). Every step "claims" its
 * rows first (update … where still waiting), so two runs at once never send twice.
 * Daily jobs run once per India date thanks to job_runs (job, run_key) being unique.
 */

type Db = ReturnType<typeof createServiceClient>;
const SYSTEM = "system"; // no person: everyone affected gets the alert

export async function runTick(now = new Date()) {
  const db = createServiceClient(null);
  const report: Record<string, number | string> = {};
  // One step failing never stops the others (e.g. the morning list still goes out).
  const step = async <T>(name: string, work: () => Promise<T>): Promise<T | "failed"> => {
    try {
      return await work();
    } catch (error) {
      console.error(`Tick step ${name} failed:`, error instanceof Error ? error.message : error);
      return "failed";
    }
  };
  const calendar = await loadWorkCalendar(db);
  report.reminders = await step("reminders", () => sendDueReminders(db, now, calendar));
  report.meetingsSoon = await step("meetingsSoon", () => sendMeetingSoon(db, now));
  report.nextMeetings = await step("nextMeetings", () => makeNextMeetings(db, now));
  const tools = await step("tools", () => toolsHousekeeping(db, now));
  report.toolsRevoked = tools === "failed" ? tools : tools.revoked;
  report.toolRenewals = tools === "failed" ? tools : tools.renewals;
  // Meeting pieces the phone could not get transcribed (no signal, AI busy): retry.
  report.transcribed = await step("transcribe", () => transcribeWaiting(db, 35_000));
  // Updates → Data and Trends: fetch again when due (hourly / daily).
  report.updateFeeds = await step("updateFeeds", () => refreshFeeds(now.getTime()));

  const { date, time } = isoToIst(now.toISOString());
  // Working day from the work calendar (Mon–Fri + working Saturdays, minus holidays).
  const workingDay = isWorkingDay(date, calendar);
  if (workingDay && time >= "09:30" && time < "12:00") {
    report.morning =
      (await runDaily(db, "routine_morning", date, () =>
        sendDaySummary(db, date, "morning", calendar),
      )) ?? "already sent";
  }
  // Trainings whose "finish by" day is today (any day, holidays too): one reminder to
  // whoever has not finished.
  if (time >= "09:30" && time < "12:00") {
    report.trainingsDue =
      (await runDaily(db, "training_due", date, () => sendTrainingDueReminders(db, date))) ??
      "already sent";
  }
  // Updates (MV Research Lab): one "N new updates for you" a day, every day, from 10:00
  // (owner, 2026-12-16: "updates should be displayed to notifications too").
  if (time >= "10:00" && time < "13:00") {
    report.newsDigest =
      (await runDaily(db, "news_digest", date, () => sendNewsDigest(db))) ?? "already sent";
  }
  // Event stats (owner, 2026-12-12): once an event's send-by time passes each of its
  // days, one reminder to every picked caller who hasn't sent yet (and isn't on leave).
  report.statsDue = await step("statsDue", () => sendStatsDue(db, date, time));
  // Stats templates (owner, 2026-12-16): "Submit your stats today" at each template's
  // ask time, and days the HOD didn't approve are approved at its auto-approve time.
  report.statsAsk = await step("statsAsk", () => sendStatsAsk(db, date, time, calendar));
  report.statsAutoApproved = await step("statsAutoApprove", () => statsAutoApprove(db, date, time));
  if (workingDay && time >= "18:00" && time < "21:00") {
    report.evening =
      (await runDaily(db, "routine_evening", date, () =>
        sendDaySummary(db, date, "evening", calendar),
      )) ?? "already sent";
  }
  return report;
}

/** A run that has been "running" this long is taken as crashed and may be retried. */
const STUCK_MS = 15 * 60_000;

/**
 * Runs a once-a-day job safely:
 * - "running" is written first (one row per job per day), so two ticks never both send;
 * - "succeeded" only after the work is done; a failure is recorded with its reason;
 * - a failed (or stuck) run is picked up again by the next tick, still inside its window.
 * Returns the job's result, "skipped" (done already, or another tick has it) or "failed".
 */
async function runDaily<T>(
  db: Db,
  job: string,
  runKey: string,
  work: () => Promise<T>,
): Promise<T | "skipped" | "failed"> {
  const id = await claimDaily(db, job, runKey);
  if (!id) return "skipped";
  try {
    const result = await work();
    const finished = {
      status: "succeeded",
      finished_at: new Date().toISOString(),
      details: { result },
    };
    // If this write is lost the run looks stuck and would be sent again: try twice.
    const { error } = await db.from("job_runs").update(finished).eq("id", id);
    if (error) {
      const retry = await db.from("job_runs").update(finished).eq("id", id);
      if (retry.error)
        console.error(`Daily job ${job} could not be marked done:`, retry.error.message);
    }
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Daily job ${job} failed:`, message);
    await db
      .from("job_runs")
      .update({
        status: "failed",
        finished_at: new Date().toISOString(),
        details: { error: message },
      })
      .eq("id", id);
    return "failed";
  }
}

/** Takes today's run of a job; returns its row id, or null when it is done / in hand. */
async function claimDaily(db: Db, job: string, runKey: string): Promise<string | null> {
  const findRow = () =>
    db
      .from("job_runs")
      .select("id, status, started_at")
      .eq("job", job)
      .eq("run_key", runKey)
      .maybeSingle<{ id: string; status: string; started_at: string }>();
  // Look first: most ticks find today's run already done, and a blind insert would log
  // a "duplicate key" error in the database every 5 minutes.
  let { data: row } = await findRow();
  if (!row) {
    const { data: fresh } = await db
      .from("job_runs")
      .insert({ job, run_key: runKey, status: "running" })
      .select("id")
      .maybeSingle<{ id: string }>();
    if (fresh) return fresh.id;
    ({ data: row } = await findRow()); // another tick made it a moment ago
  }

  // Already there: take it over only if it failed, or got stuck while running.
  if (!row || row.status === "succeeded") return null;
  if (row.status === "running" && Date.now() - Date.parse(row.started_at) < STUCK_MS) return null;
  const { data: taken } = await db
    .from("job_runs")
    .update({ status: "running", started_at: new Date().toISOString(), finished_at: null })
    .eq("id", row.id)
    .eq("status", row.status)
    .eq("started_at", row.started_at) // only one tick wins the retry
    .select("id");
  return taken?.length ? row.id : null;
}

/** ⏰ Reminders whose time has come. Repeating ones get their next time. */
async function sendDueReminders(db: Db, now: Date, calendar: WorkCalendar) {
  const { data: due } = await db
    .from("followups")
    .update({ status: "sent", sent_at: now.toISOString() })
    .eq("status", "pending")
    .lte("due_at", now.toISOString())
    .select("id, employee_id, created_by, task_id, message, due_at, repeat");
  if (!due?.length) return 0;

  // The next time of each repeating reminder is saved BEFORE anyone is alerted. If that
  // fails, the claimed reminders go back to waiting (sent again next tick, never lost).
  const next = due.flatMap((r) => {
    const at = nextRepeat(
      r.due_at as string,
      r.repeat as "none" | "daily" | "weekly",
      now,
      calendar,
    );
    return at
      ? [
          {
            employee_id: r.employee_id,
            created_by: r.created_by,
            task_id: r.task_id,
            message: r.message,
            due_at: at,
            repeat: r.repeat,
          },
        ]
      : [];
  });
  if (next.length) {
    const { error } = await db.from("followups").insert(next);
    if (error) {
      console.error("Reminders: could not save the next times:", error.message);
      await db
        .from("followups")
        .update({ status: "pending", sent_at: null })
        .in(
          "id",
          due.map((r) => r.id as string),
        );
      return 0;
    }
  }

  const makers = [
    ...new Set(due.map((r) => r.created_by as string | null).filter(Boolean)),
  ] as string[];
  const { data: names } = makers.length
    ? await db.from("employees").select("id, name").in("id", makers)
    : { data: [] };
  const nameOf = new Map((names ?? []).map((n) => [n.id as string, n.name as string]));

  await notify(
    db,
    SYSTEM,
    due.map((r): Alert => ({
      to: r.employee_id as string,
      kind: "reminder",
      link: r.task_id ? `/tasks?task=${r.task_id}` : "/",
      params: {
        from:
          r.created_by && r.created_by !== r.employee_id
            ? (nameOf.get(r.created_by as string) ?? "none")
            : "none",
        text: r.message as string,
      },
      tag: `reminder-${r.id}`,
    })),
  );
  return due.length;
}

/** "Meeting in 10 minutes" with the Join link, to everyone who did not say No. */
async function sendMeetingSoon(db: Db, now: Date) {
  const soon = new Date(now.getTime() + 10 * 60_000).toISOString();
  const { data: meetings } = await db
    .from("meetings")
    .update({ reminded_at: now.toISOString() })
    .is("reminded_at", null)
    .is("cancelled_at", null)
    .lte("starts_at", soon)
    .gte("starts_at", new Date(now.getTime() - 5 * 60_000).toISOString())
    .select("id, title, starts_at");
  if (!meetings?.length) return 0;

  const { data: attendees } = await db
    .from("meeting_attendees")
    .select("meeting_id, employee_id, response")
    .in(
      "meeting_id",
      meetings.map((m) => m.id as string),
    )
    .is("removed_at", null)
    .neq("response", "no");
  await notify(
    db,
    SYSTEM,
    (attendees ?? []).map((a): Alert => {
      const m = meetings.find((x) => x.id === a.meeting_id)!;
      return {
        to: a.employee_id as string,
        kind: "meeting_soon",
        link: `/meetings/${m.id}`,
        params: { title: m.title as string, at: m.starts_at as string },
        tag: `meeting-${m.id}`,
      };
    }),
  );
  return meetings.length;
}

/** A weekly / monthly meeting that has ended gets its next date, same people. */
async function makeNextMeetings(db: Db, now: Date) {
  const { data: ended } = await db
    .from("meetings")
    .select(
      "id, title, starts_at, ends_at, place, link, agenda, repeat, created_by, kind, team_ids",
    )
    .neq("repeat", "none")
    .is("cancelled_at", null)
    .lt("ends_at", now.toISOString())
    .gte("ends_at", new Date(now.getTime() - 40 * 86_400_000).toISOString());
  // Skip the ones whose next meeting already exists. Before, every 5-minute tick tried
  // to insert all of them again and the unique index refused each one (~1,400 failed
  // writes a day per weekly series).
  const endedIds = (ended ?? []).map((m) => m.id as string);
  const { data: successors } = endedIds.length
    ? await db.from("meetings").select("repeated_from").in("repeated_from", endedIds)
    : { data: [] };
  const hasNext = new Set((successors ?? []).map((s) => s.repeated_from as string));
  let made = 0;
  for (const m of (ended ?? []).filter((x) => !hasNext.has(x.id as string))) {
    const shift = (iso: string) => nextMeetingTime(iso, m.repeat as "weekly" | "monthly");
    const { data: next } = await db
      .from("meetings")
      .insert({
        title: m.title,
        starts_at: shift(m.starts_at as string),
        ends_at: shift(m.ends_at as string),
        place: m.place,
        link: m.link,
        agenda: m.agenda,
        repeat: m.repeat,
        repeated_from: m.id,
        created_by: m.created_by,
        kind: m.kind,
        team_ids: m.team_ids,
      })
      .select("id")
      .maybeSingle<{ id: string }>();
    if (!next) continue; // already made (unique repeated_from)
    const { data: people } = await db
      .from("meeting_attendees")
      .select("employee_id")
      .eq("meeting_id", m.id)
      .is("removed_at", null);
    const ids = new Set((people ?? []).map((p) => p.employee_id as string));
    // A repeating training follows its departments: people who joined since are invited.
    const teamIds = (m.team_ids as string[] | null) ?? [];
    if (m.kind === "training" && teamIds.length) {
      const [{ data: main }, { data: extra }] = await Promise.all([
        db
          .from("employees")
          .select("id")
          .in("main_team_id", teamIds)
          .eq("active", true)
          .eq("is_hidden", false),
        db
          .from("employee_teams")
          .select("employee_id")
          .in("team_id", teamIds)
          .is("removed_at", null),
      ]);
      for (const r of main ?? []) ids.add(r.id as string);
      const { data: activeExtra } = await db
        .from("employees")
        .select("id")
        .in(
          "id",
          (extra ?? []).map((r) => r.employee_id as string),
        )
        .eq("active", true)
        .eq("is_hidden", false);
      for (const r of activeExtra ?? []) ids.add(r.id as string);
    }
    await db.from("meeting_attendees").insert(
      [...ids].map((id) => ({
        meeting_id: next.id,
        employee_id: id,
        response: id === m.created_by ? "yes" : "pending",
      })),
    );
    made += 1;
  }
  return made;
}

/** 9:30 "your day" and 6 pm "before you go", one alert per person. */
async function sendDaySummary(
  db: Db,
  today: string,
  when: "morning" | "evening",
  calendar: WorkCalendar,
) {
  // Evening: what is due on the next working day (Friday evening → Monday).
  const dueDay = when === "morning" ? today : nextWorkingDay(addDays(today, 1), calendar);
  const [{ data: people }, { data: extras }, { data: items }, { data: tasks }] = await Promise.all([
    db.from("employees").select("id, main_team_id").eq("active", true).eq("is_hidden", false),
    db.from("employee_teams").select("employee_id, team_id").is("removed_at", null),
    db.from("routine_items").select("id, frequency, employee_id, team_id").is("archived_at", null),
    db
      .from("tasks")
      .select("owner_id")
      .in("status", ["not_started", "in_progress", "blocked"])
      .eq("due_date", dueDay),
  ]);
  const { data: checks } = await db
    .from("routine_checks")
    .select("item_id, employee_id, period_key")
    .not("done_at", "is", null)
    .in("period_key", [
      periodKey("daily", today),
      periodKey("weekly", today),
      periodKey("monthly", today),
    ]);
  const done = new Set((checks ?? []).map((c) => `${c.employee_id}:${c.item_id}:${c.period_key}`));
  const taskCount = new Map<string, number>();
  for (const t of tasks ?? []) {
    taskCount.set(t.owner_id as string, (taskCount.get(t.owner_id as string) ?? 0) + 1);
  }

  const alerts: Alert[] = [];
  for (const p of people ?? []) {
    const id = p.id as string;
    const teamIds = [
      p.main_team_id as string,
      ...(extras ?? []).filter((e) => e.employee_id === id).map((e) => e.team_id as string),
    ];
    const open = (items ?? []).filter((i) => {
      const freq = i.frequency as Frequency;
      const applies = i.employee_id === id || (i.team_id && teamIds.includes(i.team_id as string));
      return (
        applies && showsOn(freq, today) && !done.has(`${id}:${i.id}:${periodKey(freq, today)}`)
      );
    }).length;
    const due = taskCount.get(id) ?? 0;
    if (open === 0 && due === 0) continue;
    alerts.push({
      to: id,
      kind: when === "morning" ? "routine_morning" : "routine_evening",
      link: "/",
      params: { routine: String(open), tasks: String(due) },
      tag: `day-${when}`,
    });
  }
  await notify(db, SYSTEM, alerts);
  return alerts.length;
}

/** One "Submit your stats today" per template per reporting day, after its ask time. */
async function sendStatsAsk(
  db: Db,
  date: string,
  time: string,
  calendar: WorkCalendar,
): Promise<number> {
  let sent = 0;
  for (const ask of await statsAskReminders(db, date, time, calendar)) {
    const result = await runDaily(db, "stats_ask", `${ask.templateId}:${date}`, async () => {
      await notify(
        db,
        SYSTEM,
        ask.to.map((to) => ({
          to,
          kind: "stats_ask" as const,
          link: ask.link,
          params: { title: ask.title },
          tag: `stats-ask-${ask.templateId}`,
        })),
      );
      return ask.to.length;
    });
    if (typeof result === "number") sent += result;
  }
  return sent;
}

/** One "send your stats" reminder per event template per day, after its send-by time. */
async function sendStatsDue(db: Db, date: string, time: string): Promise<number> {
  let sent = 0;
  for (const due of await statsDueReminders(db, date, time)) {
    const result = await runDaily(db, "stats_due", `${due.templateId}:${date}`, async () => {
      await notify(
        db,
        SYSTEM,
        due.to.map((to) => ({
          to,
          kind: "stats_due" as const,
          link: due.link,
          params: { title: due.title, time: due.time },
          tag: `stats-due-${due.templateId}`,
        })),
      );
      return due.to.length;
    });
    if (typeof result === "number") sent += result;
  }
  return sent;
}
