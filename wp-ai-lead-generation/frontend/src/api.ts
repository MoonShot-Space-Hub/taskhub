import { createClient, type Session } from "@supabase/supabase-js";

export const AUTH_DISABLED = import.meta.env.VITE_AUTH_DISABLED === "true";
const API_URL = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? "";
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? "";

/** Names of required build settings that are missing (shown on screen instead of a blank page). */
export const MISSING_CONFIG: string[] = AUTH_DISABLED
  ? []
  : [!SUPABASE_URL && "VITE_SUPABASE_URL", !SUPABASE_KEY && "VITE_SUPABASE_ANON_KEY"].filter(Boolean) as string[];

export const supabase = AUTH_DISABLED || MISSING_CONFIG.length ? null : createClient(SUPABASE_URL, SUPABASE_KEY);

let session: Session | null = null;
export function setSession(s: Session | null) {
  session = s;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (session?.access_token) headers.set("Authorization", `Bearer ${session.access_token}`);
  const res = await fetch(`${API_URL}${path}`, { ...init, headers });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail ?? body);
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, detail || `Request failed (${res.status})`);
  }
  return res;
}

export const api = {
  get: async <T,>(path: string) => (await request(path)).json() as Promise<T>,
  post: async <T,>(path: string, body?: BodyInit) => (await request(path, { method: "POST", body })).json() as Promise<T>,
  postJson: async <T,>(path: string, data: unknown) =>
    (await request(path, { method: "POST", body: JSON.stringify(data), headers: { "Content-Type": "application/json" } })).json() as Promise<T>,
  patch: async <T,>(path: string, data: unknown) =>
    (await request(path, { method: "PATCH", body: JSON.stringify(data), headers: { "Content-Type": "application/json" } })).json() as Promise<T>,
  download: async (path: string, fallbackName: string) => {
    const res = await request(path);
    const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? fallbackName;
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    a.click();
    URL.revokeObjectURL(url);
  },
};

export function qs(params: Record<string, string | number | undefined | null>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}
