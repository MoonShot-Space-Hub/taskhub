import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { Card, ErrorNote, fmt } from "./ui";

interface Run {
  id: number;
  since: string;
  until: string;
  status: "listing" | "fetching" | "done" | "error" | "cancelled";
  contact_page: number;
  contacts_seen: number;
  numbers_found: number;
  numbers_done: number;
  messages_saved: number;
  last_error: string | null;
  started_by: string;
  updated_at: string;
  busy?: boolean;
}

const STEP_TIMEOUT_MS = 115_000;   // Vercel stops a call at 120 s
const MAX_RETRIES = 30;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("No answer within 2 minutes")), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

const STATUS: Record<Run["status"], string> = {
  listing: "Step 1 of 2: finding contacts who chatted",
  fetching: "Step 2 of 2: downloading their chats",
  done: "Finished",
  error: "Stopped with an error",
  cancelled: "Stopped",
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** "Fetch past chats from WATI": fills gaps when n8n was down and the webhook did not exist yet. */
export default function WatiBackfill() {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [since, setSince] = useState("2026-11-13");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [retrying, setRetrying] = useState<string | null>(null);
  const stop = useRef(false);

  useEffect(() => {
    api.get<{ configured: boolean; run: Run | null }>("/api/wati/backfill")
      .then((d) => { setConfigured(d.configured); setRun(d.run); })
      .catch(setError);
    return () => { stop.current = true; };
  }, []);

  // Keeps calling the API until the run is finished. A slow or failed call (Vercel cuts calls
  // at 2 minutes, WATI can be slow) is retried on its own; only a refused token stops it.
  async function work(start: Run) {
    setWorking(true);
    setError(null);
    setRetrying(null);
    stop.current = false;
    let current = start;
    let failures = 0;
    try {
      while (!stop.current && (current.status === "listing" || current.status === "fetching")) {
        let problem: unknown = null;
        try {
          const next = await withTimeout(api.postJson<Run>(`/api/wati/backfill/${current.id}/step`, {}), STEP_TIMEOUT_MS);
          setRun(next);
          current = next;
          if (next.busy) {                       // the previous call is still finishing on the server
            await sleep(5000);
            continue;
          }
          if (next.last_error) {
            if (/refused/i.test(next.last_error)) break;      // needs a person: token or scopes
            problem = next.last_error;
          }
        } catch (e) {
          problem = e;
        }
        if (problem === null) {
          failures = 0;
          setRetrying(null);
          continue;
        }
        failures += 1;
        if (failures > MAX_RETRIES) {
          setError(problem instanceof Error ? problem : new Error(String(problem)));
          break;
        }
        const wait = Math.min(60, 5 * failures);
        setRetrying(`Slow answer from WATI or the server. Trying again in ${wait} s (attempt ${failures} of ${MAX_RETRIES})…`);
        await sleep(wait * 1000);
      }
    } finally {
      setRetrying(null);
      setWorking(false);
    }
  }

  async function start() {
    try {
      const r = await api.postJson<Run>("/api/wati/backfill", { since });
      setRun(r);
      await work(r);
    } catch (e) {
      setError(e);
    }
  }

  async function cancel() {
    stop.current = true;
    if (run) setRun(await api.postJson<Run>(`/api/wati/backfill/${run.id}/cancel`, {}));
  }

  const active = run && (run.status === "listing" || run.status === "fetching");
  const pct = run && run.status === "fetching" && run.numbers_found
    ? Math.round((run.numbers_done / run.numbers_found) * 100) : null;

  return (
    <Card title="Fetch past chats from WATI">
      <p className="text-sm text-ink-2 max-w-3xl">
        Pulls WhatsApp chats from WATI for days when they were not saved here (for example while n8n was down).
        People who messaged you become leads within a minute, with their chats and scores. Chats already saved are skipped.
      </p>
      <ErrorNote error={error} />

      {configured === false && (
        <p className="text-sm mt-3">
          Not set up yet: add <code>WATI_API_URL</code> and <code>WATI_API_TOKEN</code> (from WATI → API Docs) to the API project in Vercel, then redeploy.
        </p>
      )}

      {configured && !active && (
        <div className="flex flex-wrap items-end gap-3 mt-3">
          <label className="text-xs text-ink-2 flex flex-col gap-1">
            Fetch chats from
            <input type="date" className="field" value={since} onChange={(e) => setSince(e.target.value)} />
          </label>
          <button className="btn btn-primary" disabled={!since || working} onClick={start}>Fetch chats</button>
          <span className="text-xs text-muted">Up to the moment the live webhook started saving messages.</span>
        </div>
      )}

      {run && (
        <div className="mt-4 rounded-lg border border-line p-3 text-sm flex flex-col gap-2" aria-live="polite">
          <div className="flex flex-wrap justify-between gap-2">
            <span className="font-medium">{STATUS[run.status]}</span>
            <span className="text-muted text-xs">
              {when(run.since)} → {when(run.until)} · started by {run.started_by}
            </span>
          </div>
          {pct !== null && (
            <div className="h-2 rounded-full bg-surface-2 overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full bg-ink" style={{ width: `${pct}%` }} />
            </div>
          )}
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-ink-2 tabular">
            <span>Contacts checked: {fmt(run.contacts_seen)}</span>
            <span>Chatted in this period: {fmt(run.numbers_found)}</span>
            <span>Chats downloaded: {fmt(run.numbers_done)}</span>
            <span>Messages saved: {fmt(run.messages_saved)}</span>
          </div>
          {run.last_error && !retrying && <p className="text-bad">Problem: {run.last_error}</p>}
          {retrying && <p className="text-ink-2">{retrying}</p>}
          {run.status === "done" && (
            <p>Done. New leads appear on the Leads page within a minute (use <em>Added from</em> to see them).</p>
          )}
          {active && (
            <div className="flex gap-2">
              {!working && <button className="btn btn-primary" onClick={() => work(run)}>Continue</button>}
              {working && <span className="text-muted">Working… keep this page open.</span>}
              <button className="btn" onClick={cancel}>Stop</button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
