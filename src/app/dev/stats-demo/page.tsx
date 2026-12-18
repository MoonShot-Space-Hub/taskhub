import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MyStatsCard, type MyStatsCardTeam } from "@/components/stats/my-stats-card";
import { TeamStatsCard, type TeamStatsCardData } from "@/components/stats/team-stats-card";
import { leadSummary, type StatsField } from "@/lib/stats";

export const metadata: Metadata = { title: "Stats demo", robots: { index: false } };

/**
 * A look at the MV Stats Home rows with made-up numbers (shaped like Sagar's own
 * "ABCT Dec 2026" call report) — what a caller, the HOD and Management each see. Reads
 * and writes nothing. Only on a developer's own computer (`next dev`), never live.
 */

const FIELDS: StatsField[] = [
  ["calls_done", "Calls Done"],
  ["connected", "Connected"],
  ["not_connected", "Not Connected"],
  ["not_interested", "Not Interested"],
  ["interested", "Interested"],
  ["paid", "Paid"],
  ["calling_duration", "Calling Duration (minutes)"],
].map(([key, label]) => ({
  key: key!,
  label: label!,
  type: "number",
  required: true,
  aggregation: "sum",
  showOnHome: true,
  showOnChatSummary: false,
}));

const LEAD_FIELDS = { callsField: null, convertedField: null };
const EVENT = { startDate: "2026-12-10", endDate: "2026-12-20" };

// One row per caller: leads given, calls made so far, paid so far, today's numbers.
const CALLERS = [
  {
    id: "harrsh",
    name: "Harrsh H Trivedi",
    leads: 221,
    made: 68,
    paid: 3,
    today: [60, 34, 26, 62, 3, 3, 180],
  },
  { id: "hemant", name: "Hemant", leads: 227, made: 119, paid: 6, today: null },
  {
    id: "mitali",
    name: "Mitali",
    leads: 193,
    made: 92,
    paid: 3,
    today: [22, 12, 10, 89, 0, 3, 60],
  },
  {
    id: "rahul",
    name: "Rahul",
    leads: 213,
    made: 122,
    paid: 3,
    today: [48, 38, 10, 117, 2, 3, 180],
  },
  { id: "rishi", name: "Rishi", leads: 200, made: 9, paid: 1, today: null, onLeave: true },
  { id: "sagar", name: "Sagar", leads: 201, made: 55, paid: 4, today: [26, 10, 16, 51, 0, 4, 120] },
];

const totalsOf = (values: number[]) =>
  Object.fromEntries(FIELDS.map((f, i) => [f.key, values[i]!]));

function teamData(reviewer: boolean): TeamStatsCardData {
  const sent = CALLERS.filter((c) => c.today);
  const sum = FIELDS.map((_, i) => sent.reduce((a, c) => a + c.today![i]!, 0));
  const all = { leads: 0, made: 0, paid: 0 };
  for (const c of CALLERS) {
    all.leads += c.leads;
    all.made += c.made;
    all.paid += c.paid;
  }
  return {
    teamId: "demo-sales",
    templateId: "demo-event",
    templates: [
      { id: "demo-daily", name: "Daily Stats", archived: false },
      { id: "demo-event", name: "ABCT Dec 2026", archived: false },
    ],
    fields: FIELDS,
    campaigns: [],
    consolidated: [{ campaign: "", totals: totalsOf(sum), connectionRate: sum[1]! / sum[0]! }],
    employees: CALLERS.map((c) => ({
      employeeId: c.id,
      name: c.name,
      submittedToday: Boolean(c.today),
      onLeaveToday: Boolean(c.onLeave),
      leaveDays: c.onLeave ? 1 : 0,
      daysSent: c.today ? 1 : 0,
      campaigns: c.today
        ? [{ campaign: "", totals: totalsOf(c.today), connectionRate: c.today[1]! / c.today[0]! }]
        : [],
      lead: leadSummary(c.leads, { calls_done: c.made, paid: c.paid }, LEAD_FIELDS),
    })),
    reviewer,
    approvedOnly: !reviewer,
    waitingDates: reviewer ? ["2026-12-12"] : [],
    event: EVENT,
    lead: leadSummary(all.leads, { calls_done: all.made, paid: all.paid }, LEAD_FIELDS),
    leadFields: LEAD_FIELDS,
    from: EVENT.startDate,
    to: "2026-12-12",
    daysReported: 3,
    entries: [],
    formulas: [],
    meta: {
      name: "ABCT Dec 2026",
      frequency: "daily",
      startDate: EVENT.startDate,
      endDate: EVENT.endDate,
      startTime: "10:00",
      endTime: "19:00",
      deadlineTime: "19:00",
      status: "running",
      callerCount: CALLERS.length,
      archived: false,
    },
  };
}

const harrsh = CALLERS[0]!;
const HARRSH_STATS: MyStatsCardTeam[] = [
  {
    templateId: "demo-event",
    templateName: "ABCT Dec 2026",
    teamId: "demo-sales",
    teamName: "Sales",
    fields: FIELDS,
    submittedToday: true,
    campaigns: [
      {
        campaign: "",
        totals: totalsOf(harrsh.today!),
        connectionRate: harrsh.today![1]! / harrsh.today![0]!,
      },
    ],
    event: EVENT,
    lead: leadSummary(harrsh.leads, { calls_done: harrsh.made, paid: harrsh.paid }, LEAD_FIELDS),
    leadsGivenBy: "Sagar Pinjarkar",
  },
  {
    templateId: "demo-daily",
    templateName: "Daily Stats",
    teamId: "demo-sales",
    teamName: "Sales",
    fields: FIELDS,
    submittedToday: false,
    campaigns: [],
    event: null,
    lead: null,
  },
];

const roster = CALLERS.map((c) => ({ id: c.id, name: c.name }));
const teamChoices = [{ id: "demo-sales", name: "Sales" }];

function Part({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-lg font-bold">{title}</h2>
        <p className="text-sm text-muted">{note}</p>
      </div>
      {children}
    </section>
  );
}

export default function StatsDemoPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-10 px-4 py-8">
      <div>
        <h1 className="text-2xl font-bold">MV Stats — demo with sample numbers</h1>
        <p className="mt-1 text-muted">
          Made-up numbers shaped like Sagar&apos;s &quot;ABCT Dec 2026&quot; call report (event 10 –
          20 Dec). Nothing here is real or saved. Tap a row to open or close it.
        </p>
      </div>

      <Part
        title="1 · Harrsh's Home (a picked caller)"
        note="Closed, the row already says his leads and how many are left. Open, he sees his own leads, calls made, pending and conversion for the event, and today's numbers. Daily Stats shows below it."
      >
        <MyStatsCard teams={HARRSH_STATS} range="today" basePath="/dev/stats-demo" />
        <MyStatsCard teams={HARRSH_STATS} range="today" basePath="/dev/stats-demo" defaultOpen />
      </Part>

      <Part
        title="2 · Sagar's Home (HOD)"
        note="Every caller's numbers, a reminder that a day is waiting for his approval, and — under Individual — the leads table like his call report. Hemant hasn't sent today; Rishi is on leave."
      >
        <TeamStatsCard
          data={teamData(true)}
          range="event"
          teamId="demo-sales"
          teamChoices={teamChoices}
          roster={roster}
          basePath="/dev/stats-demo"
          defaultOpen
        />
      </Part>

      <Part
        title="3 · Management's Home (Manager / Admins)"
        note="The same team view, but only days Sagar has approved are counted."
      >
        <TeamStatsCard
          data={teamData(false)}
          range="event"
          teamId="demo-sales"
          teamChoices={teamChoices}
          roster={roster}
          basePath="/dev/stats-demo"
        />
      </Part>
    </main>
  );
}
