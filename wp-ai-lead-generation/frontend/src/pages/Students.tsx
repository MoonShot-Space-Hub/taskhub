import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, qs } from "../api";
import { useIsAdmin } from "../role";
import type { StudentDetail, StudentImportResult, StudentList } from "../types";
import { ErrorNote, StatTile, TempBadge, fmt } from "../ui";

const PAGE_SIZE = 50;

export default function Students() {
  const isAdmin = useIsAdmin();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<StudentList | null>(null);
  const [programs, setPrograms] = useState<{ program_code: string; program_name: string }[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [search, setSearch] = useState(params.get("search") ?? "");
  const [openId, setOpenId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);

  const page = Number(params.get("page") ?? 1);
  const program = params.get("program") ?? "";
  const sort = params.get("sort") ?? "name";

  function setParam(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    setParams(next, { replace: true });
  }

  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.get("search") ?? "") !== search) setParam("search", search);
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const load = () =>
    api
      .get<StudentList>(`/api/students${qs({ search: params.get("search"), program, sort, page, page_size: PAGE_SIZE })}`)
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

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div className="flex flex-col gap-4 max-w-7xl">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Students</h1>
          <p className="text-sm text-ink-2">Your existing users. Every lead is checked against this list to see if they are new or already a student.</p>
        </div>
        <div className="flex gap-2">
          {isAdmin && <Link className="btn" to="/import?type=students">Import students</Link>}
          {isAdmin && <button className="btn btn-primary" onClick={() => setAdding(true)}>Add student</button>}
        </div>
      </header>

      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatTile label="Students" value={fmt(data.totals.students)} hint="People who bought at least one course" />
          <StatTile label="Course purchases" value={fmt(data.totals.purchases)} hint="One person can buy many courses" />
          <StatTile label="Added from this dashboard" value={fmt(data.totals.added_here)} />
          <StatTile label="Students who messaged on WhatsApp" value={fmt(data.totals.chatted_on_whatsapp)} />
        </div>
      )}

      <div className="card p-3 flex flex-wrap gap-3 items-end">
        <label className="text-xs text-ink-2 flex flex-col gap-1 grow min-w-48">
          Search
          <input className="field" placeholder="Name, phone or email" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <label className="text-xs text-ink-2 flex flex-col gap-1">
          Bought program
          <select className="field" value={program} onChange={(e) => setParam("program", e.target.value)}>
            <option value="">All</option>
            {programs.map((p) => <option key={p.program_code} value={p.program_code}>{p.program_name || p.program_code}</option>)}
          </select>
        </label>
        <label className="text-xs text-ink-2 flex flex-col gap-1">
          Sort
          <select className="field" value={sort} onChange={(e) => setParam("sort", e.target.value)}>
            <option value="name">Name</option>
            <option value="newest">Newest added</option>
          </select>
        </label>
      </div>

      <ErrorNote error={error} />

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-ink-2 border-b border-line">
            <tr>
              <th className="font-medium px-3 py-2">Student</th>
              <th className="font-medium px-3 py-2">Courses bought</th>
              <th className="font-medium px-3 py-2 text-right">Purchases</th>
              <th className="font-medium px-3 py-2">Last purchase</th>
              <th className="font-medium px-3 py-2">On WhatsApp</th>
              <th className="font-medium px-3 py-2">Source</th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((s) => (
              <tr key={s.id} className="border-b border-line last:border-0 hover:bg-surface-2 cursor-pointer" onClick={() => setOpenId(s.id)}>
                <td className="px-3 py-2">
                  <button className="text-left" onClick={() => setOpenId(s.id)}>
                    <div className="font-medium">{s.name || "Unknown"}</div>
                    <div className="text-xs text-muted tabular">{s.phone || s.phone10}{s.email ? ` · ${s.email}` : ""}</div>
                  </button>
                </td>
                <td className="px-3 py-2 text-ink-2 max-w-md">{s.courses || "—"}</td>
                <td className="px-3 py-2 text-right tabular">{s.purchases}</td>
                <td className="px-3 py-2 text-ink-2 whitespace-nowrap">{s.last_purchase ? new Date(s.last_purchase).toLocaleDateString("en-IN") : "—"}</td>
                <td className="px-3 py-2">{s.lead_id ? <TempBadge value={s.temperature} /> : <span className="text-muted">No chat</span>}</td>
                <td className="px-3 py-2 text-ink-2">{s.source === "Lead Desk" ? "Added here" : "Sheet import"}</td>
              </tr>
            ))}
            {data && !data.items.length && (
              <tr><td colSpan={6} className="px-3 py-10 text-center text-muted">No students match.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-ink-2">{data ? `${fmt(data.total)} students · page ${page} of ${pages}` : "Loading…"}</span>
        <div className="flex gap-2">
          <button className="btn" disabled={page <= 1} onClick={() => setParam("page", String(page - 1))}>Previous</button>
          <button className="btn" disabled={page >= pages} onClick={() => setParam("page", String(page + 1))}>Next</button>
        </div>
      </div>

      {openId !== null && <StudentDrawer id={openId} onClose={() => setOpenId(null)} />}
      {adding && <AddStudent programs={programs} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }} />}
    </div>
  );
}

function StudentDrawer({ id, onClose }: { id: number; onClose: () => void }) {
  const [d, setD] = useState<StudentDetail | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    api.get<StudentDetail>(`/api/students/${id}`).then(setD).catch(setError);
  }, [id]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Student details">
      <button className="absolute inset-0 bg-black/30" aria-label="Close" onClick={onClose} />
      <div className="relative w-full max-w-xl h-full overflow-y-auto bg-page border-l border-line p-5 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">{d?.person.full_name || "Student"}</h2>
            <p className="text-sm text-ink-2 tabular">{d?.person.mobile}{d?.person.email ? ` · ${d.person.email}` : ""}</p>
          </div>
          <button className="btn" onClick={onClose}>Close</button>
        </div>
        <ErrorNote error={error} />
        {d && (
          <>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div><div className="text-xs text-muted">City</div>{d.person.city || "—"}</div>
              <div><div className="text-xs text-muted">Added</div>{d.person.source === "Lead Desk" ? "From this dashboard" : "From the People sheet"}</div>
            </div>
            {d.lead && (
              <div className="card p-4 text-sm flex flex-wrap items-center justify-between gap-2">
                <span>Also messaged the WhatsApp bot · <TempBadge value={d.lead.temperature} /> ({d.lead.score ?? "—"})</span>
                <Link className="text-accent" to={`/leads?search=${encodeURIComponent(d.person.mobile?.slice(-10) ?? "")}&student=yes`}>Open in Leads →</Link>
              </div>
            )}
            <section className="card p-4">
              <h3 className="font-semibold mb-2">Purchases ({d.purchases.length})</h3>
              <ul className="text-sm divide-y divide-[var(--line)]">
                {d.purchases.map((p, i) => (
                  <li key={i} className="py-2 flex justify-between gap-3">
                    <span>
                      {p.program_name || p.batch || p.program_code || "Unknown course"}
                      {p.program_name && p.batch && p.batch !== p.program_name && <span className="block text-xs text-muted">{p.batch}</span>}
                    </span>
                    <span className="text-ink-2 text-right whitespace-nowrap">
                      {p.purchase_date ? new Date(p.purchase_date).toLocaleDateString("en-IN") : "—"}
                      {p.amount_paid_inr != null && <span className="block text-xs">Rs {fmt(p.amount_paid_inr)}</span>}
                    </span>
                  </li>
                ))}
                {!d.purchases.length && <li className="py-2 text-muted">No purchases recorded.</li>}
              </ul>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

const ADD_RESULT: Record<string, string> = {
  new_student: "New student added.",
  new_course: "This person was already a student. The new course was added to their record.",
  already_enrolled: "This person already has this course on this date. Nothing was changed.",
  already_student: "This person is already a student. Nothing was changed.",
  invalid: "That phone number is not valid.",
};

function AddStudent({ programs, onClose, onSaved }: { programs: { program_code: string; program_name: string }[]; onClose: () => void; onSaved: () => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({ name: "", phone: "", email: "", city: "", program_code: "", course: "", purchase_date: today, amount: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== "").map(([k, v]) => [k, k === "amount" ? Number(v) : v]));
      const res = await api.postJson<StudentImportResult>("/api/students", body);
      const result = res.rows[0]?.result ?? "new_student";
      setDone(ADD_RESULT[result] ?? "Saved.");
      if (result === "new_student" || result === "new_course") setTimeout(onSaved, 1200);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true" aria-label="Add student">
      <button className="absolute inset-0 bg-black/30" aria-label="Close" onClick={onClose} />
      <form onSubmit={submit} className="relative card p-5 w-full max-w-lg flex flex-col gap-3 bg-page">
        <h2 className="text-lg font-semibold">Add student</h2>
        <p className="text-sm text-ink-2">If this phone number is already a student, only the new course is added. If they messaged on WhatsApp, their lead becomes "existing student".</p>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="text-xs text-ink-2 flex flex-col gap-1">Phone *<input className="field" required inputMode="tel" placeholder="+91 98765 43210" value={f.phone} onChange={set("phone")} /></label>
          <label className="text-xs text-ink-2 flex flex-col gap-1">Name<input className="field" value={f.name} onChange={set("name")} /></label>
          <label className="text-xs text-ink-2 flex flex-col gap-1">Email<input className="field" type="email" value={f.email} onChange={set("email")} /></label>
          <label className="text-xs text-ink-2 flex flex-col gap-1">City<input className="field" value={f.city} onChange={set("city")} /></label>
          <label className="text-xs text-ink-2 flex flex-col gap-1">Program
            <select className="field" value={f.program_code} onChange={set("program_code")}>
              <option value="">— choose —</option>
              {programs.map((p) => <option key={p.program_code} value={p.program_code}>{p.program_name || p.program_code}</option>)}
            </select>
          </label>
          <label className="text-xs text-ink-2 flex flex-col gap-1">Batch / course name<input className="field" placeholder="e.g. ABCT Jan 2026" value={f.course} onChange={set("course")} /></label>
          <label className="text-xs text-ink-2 flex flex-col gap-1">Purchase date<input className="field" type="date" value={f.purchase_date} onChange={set("purchase_date")} /></label>
          <label className="text-xs text-ink-2 flex flex-col gap-1">Amount paid (Rs)<input className="field" type="number" min="0" step="1" value={f.amount} onChange={set("amount")} /></label>
        </div>
        <ErrorNote error={error} />
        {done && <p role="status" className="text-sm">{done}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>Close</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save student"}</button>
        </div>
      </form>
    </div>
  );
}
