import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { DailyLeadsChart, ProgramTemperatureChart, StudentsByProgramChart, TemperatureSplit } from "../charts";
import type { Stats } from "../types";
import { Card, ErrorNote, INTENT_LABEL, StatTile, ago, fmt } from "../ui";

export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api.get<Stats>("/api/stats").then(setStats).catch(setError), []);
  useEffect(() => {
    load();
  }, [load]);

  async function rescore() {
    setBusy(true);
    try {
      await api.post("/api/scoring/run");
      await load();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  if (error && !stats) return <ErrorNote error={error} />;
  if (!stats) return <p className="text-ink-2">Loading…</p>;

  const intents = Object.entries(stats.by_intent).sort((a, b) => b[1] - a[1]);

  return (
    <div className="flex flex-col gap-6 max-w-7xl">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Dashboard</h1>
          <p className="text-sm text-ink-2">
            Updated {ago(stats.last_scored_at)} · {stats.model.ready ? "rules + AI model" : "rules"} · next automatic update 7:00 AM
          </p>
        </div>
        <button className="btn btn-primary" onClick={rescore} disabled={busy} title="Score new chats and update every number on this page">
          {busy ? "Refreshing…" : "↻ Refresh"}
        </button>
      </header>
      <ErrorNote error={error} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatTile label="WhatsApp users" value={fmt(stats.bot_users)} hint={`${fmt(stats.bot_users_7d)} active in the last 7 days`} />
        <StatTile label="Enrolled students" value={fmt(stats.enrolled_students)} hint={`${fmt(stats.enrollments)} course purchases`} />
        <StatTile label="Open prospects" value={fmt(stats.leads_prospects)} hint={`${fmt(stats.leads_new_7d)} new leads this week`} />
        <StatTile label="Converted" value={fmt(stats.converted)} hint="Bought a course after first contact" />
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <Card title="Open prospects by temperature" className="lg:col-span-2"
          action={<Link className="text-sm text-accent" to="/leads?temperature=hot">See hot leads →</Link>}>
          <TemperatureSplit counts={stats.by_temperature} />
        </Card>
        <Card title="What people write about">
          <ul className="flex flex-col gap-2 text-sm">
            {intents.map(([k, n]) => (
              <li key={k} className="flex justify-between gap-3">
                {k in INTENT_LABEL ? (
                  <Link className="hover:underline" to={`/leads?intent=${k}`}>{INTENT_LABEL[k as keyof typeof INTENT_LABEL]}</Link>
                ) : (
                  <span className="text-muted">{k === "not scored" ? "No chat yet" : k}</span>
                )}
                <span className="tabular font-medium">{fmt(n)}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted mt-3">Support, refund and complaint chats are existing customers. They are kept out of the hot/warm/cold counts.</p>
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card title="New leads per day (last 30 days)">
          <DailyLeadsChart data={stats.daily_new_leads} />
        </Card>
        <Card title="Open prospects by program">
          <ProgramTemperatureChart data={stats.leads_by_program} />
        </Card>
      </div>

      <Card title="Enrolled students by program">
        <StudentsByProgramChart data={stats.students_by_program} />
        <p className="text-xs text-muted mt-2">Counts people, not purchases. Enrollments whose batch name did not match a program are not shown.</p>
      </Card>
    </div>
  );
}
