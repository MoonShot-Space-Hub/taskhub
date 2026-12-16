import { useEffect, useState } from "react";
import { api } from "./api";
import type { LeadDetail, Status, Temperature } from "./types";
import { AI_STAGE_LABEL, ErrorNote, IntentTag, STATUS_LABEL, TEMP_LABEL, TempBadge, ago } from "./ui";

export default function LeadDrawer({ id, onClose, onSaved }: { id: number; onClose: () => void; onSaved: () => void }) {
  const [lead, setLead] = useState<LeadDetail | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLead(null);
    api.get<LeadDetail>(`/api/leads/${id}`).then((l) => {
      setLead(l);
      setNotes(l.notes ?? "");
    }).catch(setError);
  }, [id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function save(changes: Partial<{ status: Status; manual_temperature: Temperature | null; notes: string; team_label: "good" | "bad" | null }>) {
    setSaving(true);
    try {
      setLead(await api.patch<LeadDetail>(`/api/leads/${id}`, changes));
      onSaved();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Lead details">
      <button className="absolute inset-0 bg-black/30" aria-label="Close" onClick={onClose} />
      <div className="relative w-full max-w-xl h-full overflow-y-auto bg-page border-l border-line p-5 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">{lead?.name || "Unknown"}</h2>
            <p className="text-sm text-ink-2 tabular">{lead?.phone || lead?.phone10}{lead?.email ? ` · ${lead.email}` : ""}</p>
          </div>
          <button className="btn" onClick={onClose}>Close</button>
        </div>
        <ErrorNote error={error} />
        {!lead ? <p className="text-ink-2">Loading…</p> : (
          <>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <Info label="Temperature"><TempBadge value={lead.temperature} /> <span className="text-muted">({lead.score ?? "—"})</span></Info>
              <Info label="Writing about"><IntentTag value={lead.intent} /></Info>
              <Info label="AI chance to buy">
                {lead.buy_probability != null ? <span className="font-medium">{Math.round(lead.buy_probability * 100)}%</span> : <span className="text-muted">—</span>}
              </Info>
              <Info label="Our student?">{lead.is_student ? `Yes – ${lead.student_courses ?? ""}` : "No, new lead"}</Info>
              <Info label="Program interest">{[lead.program_code, ...(lead.detected_programs ?? [])].filter((v, i, a) => v && a.indexOf(v) === i).join(", ") || "—"}</Info>
              <Info label="Source">{lead.source === "import" ? `Imported (${lead.source_detail})` : lead.source === "whatsapp" ? "WhatsApp bot" : "Manual"}</Info>
              <Info label="AI agent said">{lead.bot_temperature ?? "—"}</Info>
              <Info label="First seen">{ago(lead.created_at)}</Info>
              <Info label="Last message">{ago(lead.last_message_at)}</Info>
            </div>

            <section className="card p-4 flex flex-col gap-3">
              <h3 className="font-semibold">Team actions</h3>
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Is this a real lead? Teaches the AI">
                <span className="text-sm">Is this a real lead?</span>
                {([["good", "👍 Real lead"], ["bad", "👎 Not a lead"]] as const).map(([v, label]) => (
                  <button key={v} className={`btn text-sm ${lead.team_label === v ? "btn-primary" : ""}`} disabled={saving}
                    aria-pressed={lead.team_label === v}
                    onClick={() => save({ team_label: lead.team_label === v ? null : v })}>
                    {label}
                  </button>
                ))}
                {lead.team_label && lead.team_label_by && (
                  <span className="text-xs text-muted">by {lead.team_label_by.split("@")[0]} · teaches the AI</span>
                )}
              </div>
              <div className="flex flex-wrap gap-3">
                <label className="text-xs text-ink-2 flex flex-col gap-1">
                  Status
                  <select className="field" value={lead.status} disabled={saving} onChange={(e) => save({ status: e.target.value as Status })}>
                    {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
                <label className="text-xs text-ink-2 flex flex-col gap-1">
                  Your rating (teaches the model)
                  <select className="field" value={lead.manual_temperature ?? ""} disabled={saving}
                    onChange={(e) => save({ manual_temperature: (e.target.value || null) as Temperature | null })}>
                    <option value="">Use AI score ({lead.model_temperature ? TEMP_LABEL[lead.model_temperature] : "none"})</option>
                    <option value="hot">Hot</option>
                    <option value="warm">Warm</option>
                    <option value="cold">Cold</option>
                  </select>
                </label>
              </div>
              <label className="text-xs text-ink-2 flex flex-col gap-1">
                Notes
                <textarea className="field min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </label>
              <div>
                <button className="btn" disabled={saving || notes === (lead.notes ?? "")} onClick={() => save({ notes })}>Save notes</button>
              </div>
            </section>

            {lead.ai_summary && !lead.ai_summary.error && (
              <section className="card p-4 flex flex-col gap-2" aria-label="AI summary of the chat">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold">AI summary</h3>
                  <span className="text-xs text-muted">{lead.ai_summary_at ? `read ${ago(lead.ai_summary_at)}` : ""}</span>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  {lead.ai_summary.stage && <span className="rounded-full px-2 py-0.5 border border-line font-medium">{AI_STAGE_LABEL[lead.ai_summary.stage] ?? lead.ai_summary.stage}</span>}
                  {lead.ai_summary.urgency && <span className="rounded-full px-2 py-0.5 bg-surface-2">Urgency: {lead.ai_summary.urgency}</span>}
                  {lead.ai_summary.language && <span className="rounded-full px-2 py-0.5 bg-surface-2">{lead.ai_summary.language}</span>}
                </div>
                {lead.ai_summary.summary && <p className="text-sm">{lead.ai_summary.summary}</p>}
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                  {lead.ai_summary.what_they_want && <><dt className="text-ink-2">Wants</dt><dd>{lead.ai_summary.what_they_want}</dd></>}
                  {!!lead.ai_summary.programs?.length && <><dt className="text-ink-2">Programs</dt><dd>{lead.ai_summary.programs.join(", ")}</dd></>}
                  {!!lead.ai_summary.objections?.length && <><dt className="text-ink-2">Objections</dt><dd>{lead.ai_summary.objections.join(", ")}</dd></>}
                  {lead.ai_summary.next_step && <><dt className="text-ink-2 font-medium">Next step</dt><dd className="font-medium">{lead.ai_summary.next_step}</dd></>}
                </dl>
                <p className="text-xs text-muted">Written by AI from the chat – check before acting.</p>
              </section>
            )}

            <section className="card p-4">
              <h3 className="font-semibold mb-2">Why this score</h3>
              <ul className="flex flex-col gap-2 text-sm">
                {(lead.score_reasons ?? []).map((r, i) => (
                  <li key={i} className="flex gap-3">
                    <span className={`tabular w-10 shrink-0 text-right font-medium ${r.points > 0 ? "text-good" : r.points < 0 ? "text-bad" : "text-muted"}`}>
                      {r.points > 0 ? `+${r.points}` : r.points || "·"}
                    </span>
                    <span>
                      {r.label}
                      {r.evidence && <span className="block text-xs text-muted">“{r.evidence}”</span>}
                    </span>
                  </li>
                ))}
                {!lead.score_reasons?.length && <li className="text-muted">Not scored yet.</li>}
              </ul>
            </section>

            {lead.requests.length > 0 && (
              <section className="card p-4">
                <h3 className="font-semibold mb-2">Callback requests</h3>
                <ul className="text-sm flex flex-col gap-2">
                  {lead.requests.map((r, i) => (
                    <li key={i}>
                      <span className="text-muted">{ago(r.created_at)} · {r.callback_status}</span>
                      {r.question && <div>{r.question}</div>}
                      {r.free_time && <div className="text-ink-2">Free: {r.free_time}</div>}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="card p-4">
              <h3 className="font-semibold mb-2">WhatsApp chat ({lead.messages.length})</h3>
              <div className="flex flex-col gap-2 text-sm">
                {lead.messages.map((m, i) => (
                  <div key={i} className={`max-w-[85%] rounded-lg px-3 py-2 whitespace-pre-wrap break-words ${m.direction === "in" ? "bg-surface-2 self-start" : "border border-line self-end"}`}>
                    {m.content || `[${m.msg_type}]`}
                    <div className="text-[11px] text-muted mt-1">{m.direction === "in" ? "Lead" : "Bot / team"} · {new Date(m.created_at).toLocaleString("en-IN")}</div>
                  </div>
                ))}
                {!lead.messages.length && <p className="text-muted">No WhatsApp messages yet.</p>}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs text-muted">{label}</div>
      <div>{children}</div>
    </div>
  );
}
