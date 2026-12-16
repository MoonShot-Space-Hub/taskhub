import { useEffect, useState } from "react";
import { api, qs } from "../api";
import LeadDrawer from "../LeadDrawer";
import type { Intent, Temperature } from "../types";
import { ErrorNote, StatTile, TempBadge, ago, fmt } from "../ui";

type CallStatus = "pending" | "scheduled" | "no_answer" | "done" | "not_needed";

interface Call {
  id: number;
  phone10: string;
  lead_id: number | null;
  lead_phone: string | null;
  name: string | null;
  team: string;
  reason: string | null;
  preferred_time: string | null;
  first_requested_at: string;
  last_requested_at: string;
  request_count: number;
  sources: string[];
  status: CallStatus;
  scheduled_for: string | null;
  assigned_to: string | null;
  notes: string | null;
  updated_by: string | null;
  updated_at: string;
  temperature: Temperature | null;
  score: number | null;
  intent: Intent | null;
  is_student: boolean | null;
  booking: { occupation?: string; work?: string; experience?: string; segment?: string; unfinished?: boolean } | null;
}

interface CallList {
  counts: { pending: number; scheduled: number; no_answer: number; done: number };
  total: number;
  items: Call[];
}

const STATUS_LABEL: Record<CallStatus, string> = {
  pending: "To call",
  scheduled: "Scheduled",
  no_answer: "No answer",
  done: "Done – spoke",
  not_needed: "Not needed",
};
const PAGE_SIZE = 50;

const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function phoneOf(c: Call) {
  const digits = (c.lead_phone ?? "").replace(/\D/g, "") || `91${c.phone10}`;
  return { digits, label: c.lead_phone || `+91 ${c.phone10}` };
}

function kindTag(c: Call) {
  if (c.is_student) return "Existing student";
  if (c.intent === "support" || c.intent === "refund" || c.intent === "complaint") return "Customer / support";
  return "New lead";
}

export default function Calls() {
  const [view, setView] = useState<"open" | "done" | "all">("open");
  const [team, setTeam] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<CallList | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState<{ notes: string; assigned_to: string; scheduled_for: string }>({ notes: "", assigned_to: "", scheduled_for: "" });
  const [openLead, setOpenLead] = useState<number | null>(null);
  const [saving, setSaving] = useState<number | null>(null);

  useEffect(() => {
    const t = setTimeout(() => { setQuery(search); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const load = () =>
    api.get<CallList>(`/api/calls${qs({ view, team, search: query, page, page_size: PAGE_SIZE })}`)
      .then((d) => { setData(d); setError(null); })
      .catch(setError);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, team, query, page]);

  async function save(c: Call, changes: Partial<Pick<Call, "status" | "notes" | "assigned_to" | "scheduled_for">>) {
    setSaving(c.id);
    try {
      await api.patch(`/api/calls/${c.id}`, changes);
      await load();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(null);
    }
  }

  function startEdit(c: Call) {
    setEditing(c.id);
    setDraft({ notes: c.notes ?? "", assigned_to: c.assigned_to ?? "", scheduled_for: toLocalInput(c.scheduled_for) });
  }

  async function saveEdit(c: Call) {
    const scheduled = draft.scheduled_for ? new Date(draft.scheduled_for).toISOString() : null;
    await save(c, {
      notes: draft.notes.trim() || null,
      assigned_to: draft.assigned_to.trim() || null,
      scheduled_for: scheduled,
      ...(scheduled && c.status === "pending" ? { status: "scheduled" as const } : {}),
    });
    setEditing(null);
  }

  const counts = data?.counts;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div className="flex flex-col gap-4 max-w-7xl">
      <header>
        <h1 className="text-2xl font-semibold">Calls</h1>
        <p className="text-sm text-ink-2 max-w-3xl">
          Everyone who asked for a call: bookings made with the WhatsApp AI bot, and chats where people wrote things like
          "call me". New requests appear here automatically. One row per person – if they ask again, it is added to the same row.
        </p>
      </header>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatTile label="To call" value={fmt(counts?.pending)} />
        <StatTile label="Scheduled" value={fmt(counts?.scheduled)} />
        <StatTile label="No answer (try again)" value={fmt(counts?.no_answer)} />
        <StatTile label="Done / not needed" value={fmt(counts?.done)} />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="inline-flex rounded-lg border border-line p-1 bg-surface" role="tablist" aria-label="Which calls">
          {([["open", "To call"], ["done", "Done"], ["all", "All"]] as const).map(([v, label]) => (
            <button key={v} role="tab" aria-selected={view === v}
              className={`px-3 py-1.5 text-sm rounded-md ${view === v ? "bg-surface-2 font-semibold" : "text-ink-2"}`}
              onClick={() => { setView(v); setPage(1); }}>
              {label}
            </button>
          ))}
        </div>
        <label className="text-xs text-ink-2 flex flex-col gap-1">
          Team
          <select className="field" value={team} onChange={(e) => { setTeam(e.target.value); setPage(1); }}>
            <option value="">All</option>
            <option value="Sales">Sales</option>
            <option value="Support">Support</option>
            <option value="Trading">Trading</option>
          </select>
        </label>
        <label className="text-xs text-ink-2 flex flex-col gap-1 grow min-w-48">
          Search
          <input className="field" placeholder="Name, phone, reason, notes" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
      </div>

      <ErrorNote error={error} />

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-ink-2 border-b border-line">
            <tr>
              <th className="font-medium px-3 py-2">Person</th>
              <th className="font-medium px-3 py-2">Team</th>
              <th className="font-medium px-3 py-2">What they asked</th>
              <th className="font-medium px-3 py-2">Asked</th>
              <th className="font-medium px-3 py-2">Lead</th>
              <th className="font-medium px-3 py-2">Status</th>
              <th className="font-medium px-3 py-2">Owner / notes</th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((c) => {
              const ph = phoneOf(c);
              return (
                <tr key={c.id} className="border-b border-line last:border-0 align-top">
                  <td className="px-3 py-2">
                    {c.lead_id ? (
                      <button className="font-medium text-left underline-offset-2 hover:underline" onClick={() => setOpenLead(c.lead_id)}>
                        {c.name || "Unknown"}
                      </button>
                    ) : (
                      <div className="font-medium">{c.name || "Unknown"}</div>
                    )}
                    <div className="text-xs text-muted tabular">{ph.label}</div>
                    <div className="flex gap-2 mt-1">
                      <a className="btn text-xs py-0.5" href={`tel:+${ph.digits}`}>Call</a>
                      <a className="btn text-xs py-0.5" href={`https://wa.me/${ph.digits}`} target="_blank" rel="noreferrer">WhatsApp</a>
                    </div>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">{c.team}</td>
                  <td className="px-3 py-2 max-w-72">
                    <div className="line-clamp-3" title={c.reason ?? ""}>
                      {(c.booking?.segment ? c.reason?.split(" | ")[0] : c.reason) || <span className="text-muted">—</span>}
                    </div>
                    {c.booking?.occupation && (
                      <div className="flex flex-wrap gap-1 mt-1" aria-label="Who they are">
                        <span className="text-xs rounded-full bg-surface-2 border border-line px-2 py-0.5"
                          title={c.booking.work ? `${c.booking.occupation}: ${c.booking.work}` : c.booking.occupation}>
                          {c.booking.occupation}{c.booking.work ? ` · ${c.booking.work}` : ""}
                        </span>
                        {c.booking.experience && (
                          <span className="text-xs rounded-full bg-surface-2 border border-line px-2 py-0.5">{c.booking.experience}</span>
                        )}
                      </div>
                    )}
                    {c.preferred_time && <div className="text-xs mt-1">Preferred: <span className="font-medium">{c.preferred_time}</span></div>}
                    {c.scheduled_for && <div className="text-xs mt-1">Scheduled: <span className="font-medium">{when(c.scheduled_for)}</span></div>}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-ink-2">
                    {ago(c.last_requested_at)}
                    {c.request_count > 1 && <div className="text-xs">asked {c.request_count}×</div>}
                    <div className="text-xs text-muted">
                      {c.sources.some((s) => s.startsWith("flow:")) ? "WhatsApp booking" : c.sources.some((s) => s.startsWith("bot:")) ? "AI bot" : "Chat"}
                    </div>
                    {c.booking?.unfinished && (
                      <div className="text-xs mt-1 inline-block rounded-full border border-line bg-surface-2 px-2 py-0.5"
                        title="They tapped Book a call but stopped answering – call or message them to finish">
                        Didn't finish booking
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <TempBadge value={c.temperature} />
                    <div className="text-xs text-muted mt-1">{kindTag(c)}</div>
                  </td>
                  <td className="px-3 py-2">
                    <select className="field text-sm" value={c.status} disabled={saving === c.id}
                      aria-label={`Status for ${c.name || ph.label}`}
                      onChange={(e) => save(c, { status: e.target.value as CallStatus })}>
                      {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                    {c.updated_by && <div className="text-xs text-muted mt-1">by {c.updated_by.split("@")[0]}, {ago(c.updated_at)}</div>}
                  </td>
                  <td className="px-3 py-2 min-w-56">
                    {editing === c.id ? (
                      <div className="flex flex-col gap-2">
                        <input className="field text-sm" placeholder="Assigned to" value={draft.assigned_to}
                          onChange={(e) => setDraft({ ...draft, assigned_to: e.target.value })} />
                        <label className="text-xs text-ink-2 flex flex-col gap-1">
                          Call at
                          <input type="datetime-local" className="field text-sm" value={draft.scheduled_for}
                            onChange={(e) => setDraft({ ...draft, scheduled_for: e.target.value })} />
                        </label>
                        <textarea className="field text-sm" rows={3} placeholder="Notes from the call" value={draft.notes}
                          onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
                        <div className="flex gap-2">
                          <button className="btn btn-primary text-sm" disabled={saving === c.id} onClick={() => saveEdit(c)}>Save</button>
                          <button className="btn text-sm" onClick={() => setEditing(null)}>Cancel</button>
                        </div>
                      </div>
                    ) : (
                      <button className="text-left w-full" onClick={() => startEdit(c)}>
                        <div className="text-sm">{c.assigned_to || <span className="text-muted">Unassigned</span>}</div>
                        <div className="text-xs text-ink-2 line-clamp-2">{c.notes || <span className="text-muted">Add notes / time…</span>}</div>
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {data && !data.items.length && (
              <tr><td colSpan={7} className="px-3 py-10 text-center text-muted">
                {view === "open" ? "No calls waiting. 🎉" : "Nothing here yet."}
              </td></tr>
            )}
            {!data && !error && <tr><td colSpan={7} className="px-3 py-10 text-center text-muted">Loading…</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-ink-2">{data ? `${fmt(data.total)} calls · page ${page} of ${pages}` : ""}</span>
        <div className="flex gap-2">
          <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <button className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      </div>

      {openLead !== null && <LeadDrawer id={openLead} onClose={() => setOpenLead(null)} onSaved={load} />}
    </div>
  );
}
