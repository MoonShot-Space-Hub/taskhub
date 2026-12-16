import { useEffect, useState } from "react";
import { api, qs } from "../api";
import { useIsAdmin } from "../role";
import { Card, ErrorNote, fmt } from "../ui";

interface Day {
  day: string;
  total: number;
  new_leads: number;
  customers: number;
  students: number;
  hot: number;
  warm: number;
  cold: number;
}

const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

export default function DailySheets() {
  const isAdmin = useIsAdmin();
  const [data, setData] = useState<{ today: string; days: Day[] } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [days, setDays] = useState(30);

  useEffect(() => {
    api.get<{ today: string; days: Day[] }>(`/api/leads/daily${qs({ days })}`).then(setData).catch(setError);
  }, [days]);

  async function download(key: string, date_from: string, date_to: string) {
    setBusy(key);
    setError(null);
    try {
      await api.download(`/api/leads/export.xlsx${qs({ date_from, date_to })}`, `leads-${date_from}.xlsx`);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  }

  // The newest selectable day is yesterday: today's sheet is ready after midnight (IST)
  const yesterday = data ? new Date(new Date(`${data.today}T00:00:00`).getTime() - 86_400_000).toLocaleDateString("en-CA") : undefined;
  const rangeBad = !!from && !!to && from > to;

  return (
    <div className="flex flex-col gap-4 max-w-5xl">
      <header>
        <h1 className="text-2xl font-semibold">Daily sheets</h1>
        <p className="text-sm text-ink-2">
          New WhatsApp leads are added every minute. Each day's Excel sheet is ready once the day is over (midnight, India time).
        </p>
      </header>

      <ErrorNote error={error} />

      {isAdmin && <Card title="Download a date range">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-ink-2 flex flex-col gap-1">
            From
            <input type="date" className="field" value={from} max={to || yesterday} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="text-xs text-ink-2 flex flex-col gap-1">
            To
            <input type="date" className="field" value={to} min={from || undefined} max={yesterday} onChange={(e) => setTo(e.target.value)} />
          </label>
          <button className="btn btn-primary" disabled={!from || !to || rangeBad || busy !== null}
            onClick={() => download("range", from, to)}>
            {busy === "range" ? "Preparing…" : "Download Excel"}
          </button>
          {rangeBad && <span className="text-sm text-bad">"From" must be before "To".</span>}
        </div>
        <p className="text-xs text-muted mt-2">One sheet with every lead in the range (oldest first) plus a "By day" summary sheet.</p>
      </Card>}

      <Card
        title="One sheet per day"
        action={
          <select className="field text-sm" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="How many days">
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-ink-2 border-b border-line">
              <tr>
                <th className="font-medium px-3 py-2">Day</th>
                <th className="font-medium px-3 py-2 text-right">Total</th>
                <th className="font-medium px-3 py-2 text-right">New leads</th>
                <th className="font-medium px-3 py-2 text-right" title="Already paid / registered or asking for help">Customers / support</th>
                <th className="font-medium px-3 py-2 text-right">Existing students</th>
                <th className="font-medium px-3 py-2 text-right">Hot</th>
                <th className="font-medium px-3 py-2 text-right">Warm</th>
                <th className="font-medium px-3 py-2 text-right">Cold</th>
                <th className="px-3 py-2"><span className="sr-only">Download</span></th>
              </tr>
            </thead>
            <tbody>
              {data?.days.map((d) => (
                <tr key={d.day} className="border-b border-line last:border-0">
                  <td className="px-3 py-2 whitespace-nowrap">{dayLabel(d.day)}</td>
                  <td className="px-3 py-2 text-right tabular font-medium">{fmt(d.total)}</td>
                  <td className="px-3 py-2 text-right tabular">{fmt(d.new_leads)}</td>
                  <td className="px-3 py-2 text-right tabular">{fmt(d.customers)}</td>
                  <td className="px-3 py-2 text-right tabular">{fmt(d.students)}</td>
                  <td className="px-3 py-2 text-right tabular">{fmt(d.hot)}</td>
                  <td className="px-3 py-2 text-right tabular">{fmt(d.warm)}</td>
                  <td className="px-3 py-2 text-right tabular">{fmt(d.cold)}</td>
                  <td className="px-3 py-2 text-right">
                    {isAdmin && (
                      <button className="btn text-sm" disabled={!d.total || busy !== null} onClick={() => download(d.day, d.day, d.day)}>
                        {busy === d.day ? "Preparing…" : d.total ? "Excel" : "No leads"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {!data && !error && (
                <tr><td colSpan={9} className="px-3 py-10 text-center text-muted">Loading…</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
