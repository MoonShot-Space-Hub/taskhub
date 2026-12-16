import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api";
import { Card, ErrorNote, ago } from "../ui";

type TeamRole = "admin" | "support";

interface Member {
  email: string;
  name: string | null;
  role: TeamRole;
  active: boolean;
  invited_at: string | null;
  added_by: string | null;
  created_at: string;
  has_login: boolean | null;
  login_blocked: boolean | null;
  last_sign_in_at: string | null;
}

interface TeamData {
  members: Member[];
  server_admins: string[];
}

const HOW_TO_SIGN_IN = "open the dashboard, click \"Forgot password?\", enter their email and set their own password from the email they get.";

const ROLE_HELP: Record<TeamRole, string> = {
  admin: "Everything – Import, Excel/CSV downloads, AI scoring, WATI fetch – except this Team page (only the super admin adds or removes users).",
  support: "Dashboard, Leads, Calls, Students and Daily sheets. Can update leads and calls; no imports, downloads or settings.",
};

export default function TeamPage() {
  const [data, setData] = useState<TeamData | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState<{ name: string; email: string; role: TeamRole }>({ name: "", email: "", role: "support" });

  const load = () => api.get<TeamData>("/api/team").then((d) => { setData(d); setError(null); }).catch(setError);
  useEffect(() => { load(); }, []);

  async function run(key: string, fn: () => Promise<string | void>) {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const msg = await fn();
      if (msg) setNotice(msg);
      await load();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  }

  function add(e: FormEvent) {
    e.preventDefault();
    run("add", async () => {
      const r = await api.postJson<{ login: string }>("/api/team", { ...form, name: form.name || null });
      setForm({ name: "", email: "", role: "support" });
      if (r.login === "created") return `Added – login created for ${form.email}. Ask them to ${HOW_TO_SIGN_IN}`;
      if (r.login === "exists") return `Added. ${form.email} already has a login – they can sign in, or ${HOW_TO_SIGN_IN}`;
      return `Added to the list, but the login was ${r.login}`;
    });
  }

  const update = (m: Member, changes: Partial<Pick<Member, "role" | "active">>) =>
    run(m.email, async () => { await api.patch(`/api/team/${encodeURIComponent(m.email)}`, changes); });

  const createLogin = (m: Member) =>
    run(m.email, async () => {
      await api.post(`/api/team/${encodeURIComponent(m.email)}/login`);
      return `Login ready for ${m.email}. Ask them to ${HOW_TO_SIGN_IN}`;
    });

  return (
    <div className="flex flex-col gap-6 max-w-5xl">
      <header>
        <h1 className="text-2xl font-semibold">Team</h1>
        <p className="text-sm text-ink-2">Who can sign in to Lead Desk and what they can do. Changes apply within a minute.</p>
      </header>
      <ErrorNote error={error} />
      {notice && <p role="status" className="card p-3 text-sm">{notice}</p>}


      <Card title="Add a team member">
        <form onSubmit={add} className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-ink-2 flex flex-col gap-1">
            Name
            <input className="field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Khushi Singh" />
          </label>
          <label className="text-xs text-ink-2 flex flex-col gap-1 grow min-w-56">
            Email
            <input className="field" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@gmail.com" />
          </label>
          <label className="text-xs text-ink-2 flex flex-col gap-1">
            Role
            <select className="field" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as TeamRole })}>
              <option value="support">Support</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          <button className="btn btn-primary" disabled={busy !== null}>{busy === "add" ? "Adding…" : "Add member"}</button>
        </form>
        <p className="text-xs text-muted mt-2">{ROLE_HELP[form.role]} No email is sent: after adding, tell them to {HOW_TO_SIGN_IN}</p>
      </Card>

      <Card title="Members">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-ink-2 border-b border-line">
              <tr>
                <th className="font-medium px-3 py-2">Name</th>
                <th className="font-medium px-3 py-2">Email</th>
                <th className="font-medium px-3 py-2">Role</th>
                <th className="font-medium px-3 py-2">Access</th>
                <th className="font-medium px-3 py-2">Login</th>
              </tr>
            </thead>
            <tbody>
              {data?.server_admins.map((email) => (
                <tr key={`srv-${email}`} className="border-b border-line">
                  <td className="px-3 py-2 text-muted">—</td>
                  <td className="px-3 py-2">{email}</td>
                  <td className="px-3 py-2">Super admin</td>
                  <td className="px-3 py-2 text-xs text-muted" colSpan={2}>Super admin – the only one who can add or remove users (set on the server)</td>
                </tr>
              ))}
              {data?.members.map((m) => (
                <tr key={m.email} className={`border-b border-line last:border-0 ${m.active ? "" : "opacity-60"}`}>
                  <td className="px-3 py-2">{m.name || "—"}</td>
                  <td className="px-3 py-2">{m.email}</td>
                  <td className="px-3 py-2">
                    <select className="field text-sm" value={m.role} disabled={busy !== null} aria-label={`Role for ${m.email}`}
                      onChange={(e) => update(m, { role: e.target.value as TeamRole })}>
                      <option value="support">Support</option>
                      <option value="admin">Admin</option>
                    </select>
                  </td>
                  <td className="px-3 py-2">
                    <button className="btn text-sm" disabled={busy !== null} onClick={() => update(m, { active: !m.active })}>
                      {m.active ? "Remove access" : "Give access back"}
                    </button>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {m.has_login === null || m.has_login === undefined ? (
                      <span className="text-xs text-muted">—</span>
                    ) : !m.has_login ? (
                      <>
                        <span className="text-xs text-muted mr-2">no login</span>
                        {m.active && <button className="text-xs underline" disabled={busy !== null} onClick={() => createLogin(m)}>Create login</button>}
                      </>
                    ) : m.login_blocked ? (
                      <span className="text-xs text-muted">blocked</span>
                    ) : (
                      <span className="text-xs text-muted">{m.last_sign_in_at ? `signed in ${ago(m.last_sign_in_at)}` : "ready – not signed in yet"}</span>
                    )}
                  </td>
                </tr>
              ))}
              {data && !data.members.length && (
                <tr><td colSpan={5} className="px-3 py-8 text-center text-muted">No team members yet – add them above.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
