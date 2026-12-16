import { useEffect, useState, type FormEvent } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { AUTH_DISABLED, MISSING_CONFIG, api, setSession, supabase } from "./api";
import Calls from "./pages/Calls";
import DailySheets from "./pages/DailySheets";
import Dashboard from "./pages/Dashboard";
import ImportPage from "./pages/Import";
import Leads from "./pages/Leads";
import ModelPage from "./pages/Model";
import Students from "./pages/Students";
import TeamPage from "./pages/Team";
import { RoleContext, type Role } from "./role";

// Invite and password-reset emails open the dashboard with a one-time session: ask for a new password
const CAME_TO_SET_PASSWORD = /type=(invite|recovery)/.test(window.location.hash);

export default function App() {
  const [ready, setReady] = useState(AUTH_DISABLED);
  const [email, setEmail] = useState<string | null>(AUTH_DISABLED ? "local dev" : null);
  const [role, setRole] = useState<Role | null>(AUTH_DISABLED ? "admin" : null);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [superAdmin, setSuperAdmin] = useState(AUTH_DISABLED);
  const [settingPassword, setSettingPassword] = useState(CAME_TO_SET_PASSWORD);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setEmail(data.session?.user.email ?? null);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      setEmail(s?.user.email ?? null);
      if (event === "PASSWORD_RECOVERY") setSettingPassword(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // What this person may do: admin or support (the API decides; the menu follows)
  useEffect(() => {
    if (!email || AUTH_DISABLED) return;
    setRole(null);
    setRoleError(null);
    api.get<{ role: Role; super_admin?: boolean }>("/api/me")
      .then((me) => { setRole(me.role); setSuperAdmin(!!me.super_admin); })
      .catch((e) => setRoleError(e instanceof Error ? e.message : String(e)));
  }, [email]);

  if (MISSING_CONFIG.length) return <SetupNeeded missing={MISSING_CONFIG} />;
  if (!ready) return null;
  if (!email) return <Login />;
  if (settingPassword) return <SetPassword email={email} onDone={() => setSettingPassword(false)} />;
  if (roleError) return <NotOnTeam email={email} message={roleError} />;
  if (!role) return null;

  const isAdmin = role === "admin";
  const nav = [
    { to: "/", label: "Dashboard" },
    { to: "/leads", label: "Leads" },
    { to: "/calls", label: "Calls" },
    { to: "/students", label: "Students" },
    { to: "/daily", label: "Daily sheets" },
    ...(isAdmin
      ? [
          { to: "/import", label: "Import" },
          { to: "/model", label: "AI scoring" },
        ]
      : []),
    ...(superAdmin ? [{ to: "/team", label: "Team" }] : []),
  ];

  return (
    <RoleContext.Provider value={role}>
      <div className="min-h-screen md:flex">
        <aside className="md:w-56 md:min-h-screen border-b md:border-b-0 md:border-r border-line bg-surface px-4 py-3 md:py-6 flex md:flex-col gap-1 items-center md:items-stretch overflow-x-auto">
          <div className="font-semibold text-lg md:mb-6 mr-4 md:mr-0 whitespace-nowrap">Lead Desk</div>
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === "/"}
              className={({ isActive }) =>
                `rounded-lg px-3 py-2 text-sm whitespace-nowrap ${isActive ? "bg-surface-2 font-medium" : "text-ink-2 hover:bg-surface-2"}`
              }
            >
              {n.label}
            </NavLink>
          ))}
          <div className="md:mt-auto ml-auto md:ml-0 text-xs text-muted pt-2 flex md:flex-col gap-2 items-center md:items-start">
            <span className="truncate max-w-40">{email}</span>
            <span className="rounded-full px-2 py-0.5 border border-line">{isAdmin ? "Admin" : "Support"}</span>
            {supabase && (
              <button className="underline" onClick={() => supabase!.auth.signOut()}>
                Sign out
              </button>
            )}
          </div>
        </aside>
        <main className="flex-1 min-w-0 p-4 md:p-8">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/leads" element={<Leads />} />
            <Route path="/calls" element={<Calls />} />
            <Route path="/students" element={<Students />} />
            <Route path="/daily" element={<DailySheets />} />
            {isAdmin && <Route path="/import" element={<ImportPage />} />}
            {isAdmin && <Route path="/model" element={<ModelPage />} />}
            {superAdmin && <Route path="/team" element={<TeamPage />} />}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </RoleContext.Provider>
  );
}

function SetupNeeded({ missing }: { missing: string[] }) {
  return (
    <div className="min-h-screen grid place-items-center p-4">
      <div className="card p-6 w-full max-w-md flex flex-col gap-3">
        <h1 className="text-xl font-semibold">Lead Desk is not set up yet</h1>
        <p className="text-sm text-ink-2">
          These settings are missing from the dashboard's Vercel project (Settings → Environment Variables):
        </p>
        <ul className="text-sm list-disc pl-5">
          {missing.map((m) => <li key={m}><code>{m}</code></li>)}
        </ul>
        <p className="text-sm text-ink-2">Add them, then redeploy the project.</p>
      </div>
    </div>
  );
}

function NotOnTeam({ email, message }: { email: string; message: string }) {
  return (
    <div className="min-h-screen grid place-items-center p-4">
      <div className="card p-6 w-full max-w-md flex flex-col gap-3">
        <h1 className="text-xl font-semibold">No access yet</h1>
        <p className="text-sm text-ink-2">Signed in as <b>{email}</b>, but this account can't open Lead Desk.</p>
        <p className="text-sm text-muted">{message}</p>
        <button className="btn self-start" onClick={() => supabase!.auth.signOut()}>Sign out</button>
      </div>
    </div>
  );
}

function SetPassword({ email, onDone }: { email: string; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setError("Use at least 8 characters.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setBusy(true);
    setError(null);
    const { error } = await supabase!.auth.updateUser({ password });
    setBusy(false);
    if (error) return setError(error.message);
    window.history.replaceState(null, "", window.location.pathname);
    onDone();
  }

  return (
    <div className="min-h-screen grid place-items-center p-4">
      <form onSubmit={submit} className="card p-6 w-full max-w-sm flex flex-col gap-3">
        <h1 className="text-xl font-semibold">Set your password</h1>
        <p className="text-sm text-ink-2">For <b>{email}</b>. You'll use it to sign in to Lead Desk.</p>
        <label className="text-sm flex flex-col gap-1">
          New password
          <input className="field" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <label className="text-sm flex flex-col gap-1">
          Repeat password
          <input className="field" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
        {error && <p role="alert" className="text-sm text-bad">{error}</p>}
        <button className="btn btn-primary justify-center" disabled={busy}>{busy ? "Saving…" : "Save password"}</button>
      </form>
    </div>
  );
}

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase!.auth.signInWithPassword({ email, password });
    if (error) setError(error.message);
    setBusy(false);
  }

  async function forgot() {
    if (!email) return setError("Type your email above first.");
    setBusy(true);
    setError(null);
    const { error } = await supabase!.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
    setBusy(false);
    if (error) setError(error.message);
    else setInfo("If this email is on the team, a link to set a new password is on its way.");
  }

  return (
    <div className="min-h-screen grid place-items-center p-4">
      <form onSubmit={submit} className="card p-6 w-full max-w-sm flex flex-col gap-3">
        <h1 className="text-xl font-semibold">Lead Desk</h1>
        <p className="text-sm text-ink-2">Sign in with your team account.</p>
        <label className="text-sm flex flex-col gap-1">
          Email
          <input className="field" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="text-sm flex flex-col gap-1">
          Password
          <input className="field" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p role="alert" className="text-sm text-bad">{error}</p>}
        {info && <p role="status" className="text-sm">{info}</p>}
        <button className="btn btn-primary justify-center" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
        <button type="button" className="text-sm underline self-start text-ink-2" onClick={forgot} disabled={busy}>
          Forgot password?
        </button>
      </form>
    </div>
  );
}
