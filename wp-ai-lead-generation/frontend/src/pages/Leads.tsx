import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, qs } from "../api";
import LeadDrawer from "../LeadDrawer";
import { useIsAdmin } from "../role";
import type { Lead } from "../types";
import { AI_STAGE_LABEL, ErrorNote, IntentTag, STATUS_LABEL, TEMP_LABEL, TempBadge, ago, fmt } from "../ui";

const FILTERS = ["search", "temperature", "intent", "status", "source", "student", "kind", "program", "date_from", "date_to"] as const;
const PAGE_SIZE = 50;

// "New leads" = real prospects only. People who already paid / registered or write for help are
// customers, not leads, so they get their own tab.
const TABS = [
  { label: "All", kind: "", student: "", hint: "Everyone who messaged or was imported" },
  { label: "New leads", kind: "prospect", student: "", hint: "Real new leads: not a student, not a paid customer or support chat" },
  { label: "Customers / support", kind: "customer", student: "", hint: "Already paid or registered, or asking for help - not leads" },
  { label: "Existing students", kind: "", student: "yes", hint: "On the student list (bought a course before)" },
] as const;

export default function Leads() {
  const isAdmin = useIsAdmin();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<{ items: Lead[]; total: number } | null>(null);
  const [programs, setPrograms] = useState<{ program_code: string; program_name: string }[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);
  const [search, setSearch] = useState(params.get("search") ?? "");

  const page = Number(params.get("page") ?? 1);
  const sort = params.get("sort") ?? "score";
  const filters = useMemo(() => Object.fromEntries(FILTERS.map((k) => [k, params.get(k) ?? ""])), [params]);

  function setParam(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    setParams(next, { replace: true });
  }

  function setTab(kind: string, student: string) {
    const next = new URLSearchParams(params);
    for (const [k, v] of [["kind", kind], ["student", student]] as const) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    next.delete("page");
    setParams(next, { replace: true });
  }

  // Debounced search box
  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.get("search") ?? "") !== search) setParam("search", search);
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const load = () =>
    api
      .get<{ items: Lead[]; total: number }>(`/api/leads${qs({ ...filters, page, page_size: PAGE_SIZE, sort })}`)
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch(setError);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  useEffect(() => {
    api.get<typeof programs>("/api/programs").then(setPrograms).catch(() => {});
  }, []);

  async function exportFile(kind: "xlsx" | "csv") {
    setExporting(true);
    try {
      await api.download(kind === "xlsx" ? `/api/leads/export.xlsx${qs({ ...filters, sort })}` : `/api/leads/export${qs({ ...filters, sort })}`,
        `leads.${kind}`);
    } catch (e) {
      setError(e);
    } finally {
      setExporting(false);
    }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const select = (key: string, label: string, options: [string, string][]) => (
    <label className="text-xs text-ink-2 flex flex-col gap-1">
      {label}
      <select className="field" value={filters[key]} onChange={(e) => setParam(key, e.target.value)}>
        <option value="">All</option>
        {options.map(([v, l]) => (
          <option key={v} value={v}>{l}</option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="flex flex-col gap-4 max-w-7xl">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Leads</h1>
          <p className="text-sm text-ink-2">{data ? `${fmt(data.total)} matching` : "Loading…"}</p>
        </div>
        {isAdmin && (
          <div className="flex gap-2">
            <button className="btn btn-primary" onClick={() => exportFile("xlsx")} disabled={exporting || !data?.total}>
              {exporting ? "Exporting…" : `Download ${data ? fmt(data.total) : ""} as Excel`}
            </button>
            <button className="btn" onClick={() => exportFile("csv")} disabled={exporting || !data?.total}>CSV</button>
          </div>
        )}
      </header>

      <div className="inline-flex self-start rounded-lg border border-line p-1 bg-surface" role="tablist" aria-label="New or existing">
        {TABS.map((t) => {
          const active = (filters.kind ?? "") === t.kind && (filters.student ?? "") === t.student;
          return (
            <button key={t.label} role="tab" aria-selected={active} title={t.hint}
              className={`px-3 py-1.5 text-sm rounded-md ${active ? "bg-surface-2 font-semibold" : "text-ink-2"}`}
              onClick={() => setTab(t.kind, t.student)}>
              {t.label}
            </button>
          );
        })}
      </div>

      <div className="card p-3 flex flex-wrap gap-3 items-end">
        <label className="text-xs text-ink-2 flex flex-col gap-1 grow min-w-48">
          Search
          <input className="field" placeholder="Name, phone, email, course" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        {select("temperature", "Temperature", (["hot", "warm", "cold", "unscored"] as const).map((t) => [t, TEMP_LABEL[t]]))}
        {select("intent", "Writing about", [["sales", "Sales enquiry"], ["support", "Support"], ["refund", "Refund"], ["complaint", "Complaint"], ["other", "Other"]])}
        {select("program", "Program", programs.map((p) => [p.program_code, p.program_code]))}
        {select("status", "Status", Object.entries(STATUS_LABEL))}
        {select("source", "Source", [["whatsapp", "WhatsApp"], ["import", "Imported"], ["manual", "Manual"]])}
        <label className="text-xs text-ink-2 flex flex-col gap-1">
          Added from
          <input type="date" className="field" value={filters.date_from} max={filters.date_to || undefined}
            onChange={(e) => setParam("date_from", e.target.value)} />
        </label>
        <label className="text-xs text-ink-2 flex flex-col gap-1">
          Added to
          <input type="date" className="field" value={filters.date_to} min={filters.date_from || undefined}
            onChange={(e) => setParam("date_to", e.target.value)} />
        </label>
        <label className="text-xs text-ink-2 flex flex-col gap-1">
          Sort
          <select className="field" value={sort} onChange={(e) => setParam("sort", e.target.value)}>
            <option value="score">Hottest first</option>
            <option value="newest">Date added: newest first</option>
            <option value="oldest">Date added: oldest first</option>
            <option value="recent">Last message: newest first</option>
            <option value="recent_oldest">Last message: oldest first</option>
            <option value="name">Name (A–Z)</option>
          </select>
        </label>
      </div>

      <ErrorNote error={error} />

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-ink-2 border-b border-line">
            <tr>
              <th className="font-medium px-3 py-2">Lead</th>
              <th className="font-medium px-3 py-2">Temperature</th>
              <th className="font-medium px-3 py-2 text-right">Score</th>
              <th className="font-medium px-3 py-2 text-right" title="AI model: chance this is a real buyer">AI %</th>
              <th className="font-medium px-3 py-2">Writing about</th>
              <th className="font-medium px-3 py-2">Program</th>
              <th className="font-medium px-3 py-2">New or existing</th>
              <th className="font-medium px-3 py-2">Status</th>
              <th className="font-medium px-3 py-2">Added</th>
              <th className="font-medium px-3 py-2">Last message</th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((l) => (
              <tr key={l.id} className="border-b border-line last:border-0 hover:bg-surface-2 cursor-pointer" onClick={() => setOpenId(l.id)}>
                <td className="px-3 py-2">
                  <button className="text-left" onClick={() => setOpenId(l.id)}>
                    <div className="font-medium">{l.name || "Unknown"}</div>
                    <div className="text-xs text-muted tabular">{l.phone || l.phone10}</div>
                    {l.ai_summary?.stage && !l.ai_summary.error && (
                      <div className="text-xs text-ink-2 mt-0.5" title={l.ai_summary.summary ?? ""}>AI: {AI_STAGE_LABEL[l.ai_summary.stage] ?? l.ai_summary.stage}</div>
                    )}
                  </button>
                </td>
                <td className="px-3 py-2">
                  <TempBadge value={l.temperature} />
                  {l.manual_temperature && <span className="text-xs text-muted ml-1">(set by team)</span>}
                </td>
                <td className="px-3 py-2 text-right tabular">{l.score ?? "—"}</td>
                <td className="px-3 py-2 text-right tabular text-ink-2">{l.buy_probability != null ? `${Math.round(l.buy_probability * 100)}%` : "—"}</td>
                <td className="px-3 py-2"><IntentTag value={l.intent} /></td>
                <td className="px-3 py-2 text-ink-2">{l.program_code || l.detected_programs?.[0] || "—"}</td>
                <td className="px-3 py-2">
                  {l.is_student ? (
                    <span className="text-xs rounded-full px-2 py-0.5 border border-line whitespace-nowrap" title={l.student_courses ?? ""}>
                      ✓ Existing student
                    </span>
                  ) : l.intent === "support" || l.intent === "refund" || l.intent === "complaint" ? (
                    <span className="text-xs rounded-full px-2 py-0.5 border border-line text-ink-2 whitespace-nowrap"
                      title="Already paid / registered or asking for help - not a new lead">
                      Customer / support
                    </span>
                  ) : (
                    <span className="text-xs rounded-full px-2 py-0.5 bg-surface-2 whitespace-nowrap">★ New lead</span>
                  )}
                </td>
                <td className="px-3 py-2">{STATUS_LABEL[l.status]}</td>
                <td className="px-3 py-2 text-ink-2 whitespace-nowrap tabular" title={new Date(l.created_at).toLocaleString("en-IN")}>
                  {new Date(l.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                </td>
                <td className="px-3 py-2 text-ink-2 whitespace-nowrap">{ago(l.last_message_at)}</td>
              </tr>
            ))}
            {data && !data.items.length && (
              <tr><td colSpan={10} className="px-3 py-10 text-center text-muted">No leads match these filters.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-ink-2">Page {page} of {pages}</span>
        <div className="flex gap-2">
          <button className="btn" disabled={page <= 1} onClick={() => setParam("page", String(page - 1))}>Previous</button>
          <button className="btn" disabled={page >= pages} onClick={() => setParam("page", String(page + 1))}>Next</button>
        </div>
      </div>

      {openId !== null && <LeadDrawer id={openId} onClose={() => setOpenId(null)} onSaved={load} />}
    </div>
  );
}
