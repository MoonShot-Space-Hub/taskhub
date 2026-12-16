import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import type { ImportResult, StudentImportResult } from "../types";
import { Card, ErrorNote, StatTile, ago, fmt } from "../ui";
import WatiBackfill from "../WatiBackfill";

// Vercel rejects request bodies over 4.5 MB
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

type Kind = "leads" | "students";
type AnyResult = ImportResult | StudentImportResult;
type AnyRow = AnyResult["rows"][number];

const RESULT_LABEL: Record<string, string> = {
  // leads
  new_lead: "New lead",
  existing_student: "Already our student",
  already_lead: "Already in leads",
  // students
  new_student: "New student",
  new_course: "Existing student, new course",
  already_enrolled: "Already has this course",
  already_student: "Already a student",
  // both
  duplicate_in_file: "Duplicate in file",
  invalid: "Invalid phone",
};

const SKIPPED = new Set(["invalid", "duplicate_in_file", "already_enrolled", "already_student"]);

interface ImportLog {
  id: number;
  kind: Kind;
  file_name: string;
  imported_by: string;
  total_rows: number;
  new_leads: number;
  existing_students: number;
  already_leads: number;
  created_at: string;
}

const COPY: Record<Kind, { title: string; intro: string; columns: string }> = {
  leads: {
    title: "Import leads",
    intro: "New prospects (e.g. from an expo or an ad). Each row is checked against your students first: you will see who is a new lead and who is already a student.",
    columns: "Needs a phone column (phone, mobile or WhatsApp number). Optional: name, email, city, course/program, notes.",
  },
  students: {
    title: "Import students",
    intro: "Add people who bought a course to your existing-user list. Leads with the same number automatically become \"existing student\" (and Converted).",
    columns: "Needs a phone column. Optional: name, email, city, course/program, purchase date, amount paid. One row per purchase: the same person can appear on several rows with different courses.",
  },
};

export default function ImportPage() {
  const [params, setParams] = useSearchParams();
  const kind: Kind = params.get("type") === "students" ? "students" : "leads";
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<AnyResult | null>(null);
  const [done, setDone] = useState<AnyResult | null>(null);
  const [busy, setBusy] = useState<"check" | "import" | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [show, setShow] = useState("");
  const [history, setHistory] = useState<ImportLog[]>([]);
  const [inputKey, setInputKey] = useState(0);

  const loadHistory = () => api.get<ImportLog[]>(`/api/imports?kind=${kind}`).then(setHistory).catch(() => {});
  useEffect(() => {
    loadHistory();
    setFile(null);
    setPreview(null);
    setDone(null);
    setError(null);
    setShow("");
    setInputKey((k) => k + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  async function send(dryRun: boolean) {
    if (!file) return;
    setBusy(dryRun ? "check" : "import");
    setError(null);
    const body = new FormData();
    body.append("file", file);
    try {
      const res = await api.post<AnyResult>(`/api/${kind}/import?dry_run=${dryRun}`, body);
      if (dryRun) setPreview(res);
      else {
        setDone(res);
        setPreview(null);
        setFile(null);
        setInputKey((k) => k + 1);
        loadHistory();
      }
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  }

  const rows: AnyRow[] = (preview?.rows ?? []).filter((r) => !show || r.result === show);
  const resultKeys = [...new Set((preview?.rows ?? []).map((r) => r.result))];
  const toSave = (preview?.rows ?? []).filter((r) => !SKIPPED.has(r.result)).length;
  const copy = COPY[kind];

  return (
    <div className="flex flex-col gap-6 max-w-6xl">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{copy.title}</h1>
          <p className="text-sm text-ink-2 max-w-3xl">{copy.intro}</p>
        </div>
        <div className="inline-flex rounded-lg border border-line p-1 bg-surface" role="tablist" aria-label="What are you importing?">
          {(["leads", "students"] as Kind[]).map((k) => (
            <button key={k} role="tab" aria-selected={kind === k}
              className={`px-3 py-1.5 text-sm rounded-md ${kind === k ? "bg-surface-2 font-semibold" : "text-ink-2"}`}
              onClick={() => setParams(k === "students" ? { type: "students" } : {}, { replace: true })}>
              {k === "leads" ? "New leads" : "Students (existing users)"}
            </button>
          ))}
        </div>
      </header>

      {kind === "leads" && <WatiBackfill />}

      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm flex flex-col gap-1 grow">
            Sheet (.csv or .xlsx)
            <input key={inputKey} className="field" type="file" accept=".csv,.xlsx,.xlsm,.txt"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setPreview(null);
                setDone(null);
                if (f && f.size > MAX_UPLOAD_BYTES) {
                  setError(new Error(`This file is ${(f.size / 1048576).toFixed(1)} MB. The limit is 4 MB, so split it into smaller files or save it as .xlsx (smaller than CSV).`));
                  setFile(null);
                  return;
                }
                setError(null);
                setFile(f);
              }} />
          </label>
          <button className="btn btn-primary" disabled={!file || busy !== null} onClick={() => send(true)}>
            {busy === "check" ? "Checking…" : "Check file"}
          </button>
        </div>
        <p className="text-xs text-muted mt-3">{copy.columns} Phone numbers are matched on the last 10 digits. Nothing is saved until you press Import.</p>
      </Card>

      <ErrorNote error={error} />

      {done && kind === "leads" && "new_leads" in done.summary && (
        <div className="card p-4 text-sm" role="status">
          Imported <b>{fmt(done.summary.new_leads)}</b> new leads and marked <b>{fmt(done.summary.existing_students)}</b> as existing students.{" "}
          <Link className="text-accent" to="/leads?source=import&sort=newest">See imported leads →</Link>
        </div>
      )}
      {done && kind === "students" && "people_added" in done && (
        <div className="card p-4 text-sm" role="status">
          Added <b>{fmt(done.people_added)}</b> new students and <b>{fmt(done.purchases_added)}</b> course purchases. Leads with these numbers now show as existing students.{" "}
          <Link className="text-accent" to="/students?sort=newest">See students →</Link>
        </div>
      )}

      {preview && kind === "leads" && "new_leads" in preview.summary && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <StatTile label="New leads" value={fmt(preview.summary.new_leads)} />
          <StatTile label="Already our students" value={fmt(preview.summary.existing_students)} hint="Kept, tagged as student" />
          <StatTile label="Already in leads" value={fmt(preview.summary.already_leads)} hint="Missing details get filled in" />
          <StatTile label="Duplicates in file" value={fmt(preview.summary.duplicate_rows)} hint="Skipped" />
          <StatTile label="Invalid phone" value={fmt(preview.summary.invalid_rows)} hint="Skipped" />
        </div>
      )}
      {preview && kind === "students" && "new_students" in preview.summary && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <StatTile label="New students" value={fmt(preview.summary.new_students)} />
          <StatTile label="Course purchases to add" value={fmt(preview.summary.new_courses)} />
          <StatTile label="Already recorded" value={fmt(preview.summary.already_enrolled)} hint="Skipped" />
          <StatTile label="Duplicates in file" value={fmt(preview.summary.duplicate_rows)} hint="Skipped" />
          <StatTile label="Invalid phone" value={fmt(preview.summary.invalid_rows)} hint="Skipped" />
        </div>
      )}

      {preview && (
        <Card title={`Preview (${fmt(preview.summary.total_rows)} rows)`}
          action={
            <button className="btn btn-primary" disabled={busy !== null || toSave === 0} onClick={() => send(false)}>
              {busy === "import" ? "Importing…" : `Import ${fmt(toSave)} rows`}
            </button>
          }>
          <div className="flex flex-wrap gap-2 mb-3 text-sm">
            {["", ...resultKeys].map((k) => (
              <button key={k || "all"} className={`btn ${show === k ? "bg-surface-2 font-semibold" : ""}`} onClick={() => setShow(k)}>
                {k ? RESULT_LABEL[k] ?? k : "All"}
              </button>
            ))}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-ink-2 border-b border-line">
                <tr>
                  <th className="font-medium px-2 py-2">Row</th>
                  <th className="font-medium px-2 py-2">Name</th>
                  <th className="font-medium px-2 py-2">Phone</th>
                  <th className="font-medium px-2 py-2">Course</th>
                  {kind === "students" && <th className="font-medium px-2 py-2">Date</th>}
                  <th className="font-medium px-2 py-2">Result</th>
                  <th className="font-medium px-2 py-2">Courses already bought</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 300).map((r) => (
                  <tr key={r.row} className="border-b border-line last:border-0">
                    <td className="px-2 py-1.5 tabular text-muted">{r.row}</td>
                    <td className="px-2 py-1.5">{r.name || "—"}</td>
                    <td className="px-2 py-1.5 tabular">{r.phone || "—"}</td>
                    <td className="px-2 py-1.5">{r.course || "—"}{r.program_code && <span className="text-muted"> → {r.program_code}</span>}</td>
                    {kind === "students" && "purchase_date" in r && (
                      <td className="px-2 py-1.5 whitespace-nowrap">{r.purchase_date ? new Date(r.purchase_date).toLocaleDateString("en-IN") : "—"}</td>
                    )}
                    <td className={`px-2 py-1.5 ${SKIPPED.has(r.result) ? "text-muted" : ""}`}>{RESULT_LABEL[r.result] ?? r.result}</td>
                    <td className="px-2 py-1.5 text-ink-2">{("student_courses" in r ? r.student_courses : "existing_courses" in r ? r.existing_courses : "") || ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 300 && <p className="text-xs text-muted mt-2">Showing the first 300 rows of this group.</p>}
          </div>
        </Card>
      )}

      <Card title={kind === "students" ? "Recent student imports" : "Recent lead imports"}>
        {!history.length ? <p className="text-sm text-muted">No imports yet.</p> : (
          <ul className="text-sm divide-y divide-[var(--line)]">
            {history.map((h) => (
              <li key={h.id} className="py-2 flex flex-wrap justify-between gap-2">
                <span><b>{h.file_name}</b> <span className="text-muted">by {h.imported_by}, {ago(h.created_at)}</span></span>
                <span className="text-ink-2">
                  {fmt(h.total_rows)} rows ·{" "}
                  {h.kind === "students"
                    ? `${fmt(h.new_leads)} new students · ${fmt(h.existing_students)} purchases`
                    : `${fmt(h.new_leads)} new leads · ${fmt(h.existing_students)} students`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
