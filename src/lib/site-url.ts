import "server-only";
import { headers } from "next/headers";

/**
 * The app's public address, used in sign-in links. NEXT_PUBLIC_SITE_URL wins (set it
 * on Vercel), otherwise the address of the current request (local development).
 */
export async function siteUrl(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * Only same-site paths are allowed after sign-in (never "//other-site.com"). Backslashes
 * and control characters are refused too: browsers drop tabs and read "\" as "/".
 */
export function safeNextPath(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || hasUnsafeChar(value)) {
    return "/";
  }
  return value;
}

function hasUnsafeChar(value: string): boolean {
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    if (ch === "\\" || code < 0x20 || code === 0x7f) return true;
  }
  return false;
}
