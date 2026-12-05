/**
 * Short-lived signed tokens for R2 file links (see ./storage.ts): "up" lets the browser
 * upload one file to one path; "dl" lets it open one file. HMAC-SHA256 with a key
 * derived from the server's secret key, so no new secret is needed and nothing can be
 * forged from the browser. Works on Node and Cloudflare Workers (Web Crypto).
 */

export type FileToken =
  | { kind: "up"; path: string; maxBytes: number; mime: string; exp: number }
  | { kind: "dl"; path: string; name?: string; download?: boolean; exp: number };

type SignInput =
  | { kind: "up"; path: string; maxBytes: number; mime: string; seconds: number }
  | { kind: "dl"; path: string; name?: string; download?: boolean; seconds: number };

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(text: string): Uint8Array | null {
  try {
    const s = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

async function keyFor(secret: string): Promise<CryptoKey> {
  // A separate key for file links, derived from the server secret.
  const base = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const derived = await crypto.subtle.sign("HMAC", base, enc.encode("mv-connect-file-links-v1"));
  return crypto.subtle.importKey("raw", derived, { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

function serverSecret(): string {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) throw new Error("SUPABASE_SECRET_KEY is not set");
  return secret;
}

export async function signFileToken(
  input: SignInput,
  secret: string = serverSecret(),
  now: number = Date.now(),
): Promise<string> {
  const { seconds, ...rest } = input;
  const payload: FileToken = { ...rest, exp: now + seconds * 1000 } as FileToken;
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(
    await crypto.subtle.sign("HMAC", await keyFor(secret), enc.encode(body)),
  );
  return `${body}.${b64url(sig)}`;
}

/** The token's contents if it is genuine, unexpired and of this kind; else null. */
export async function verifyFileToken<K extends FileToken["kind"]>(
  token: string,
  kind: K,
  secret: string = serverSecret(),
  now: number = Date.now(),
): Promise<Extract<FileToken, { kind: K }> | null> {
  const [body, sig, extra] = token.split(".");
  if (!body || !sig || extra !== undefined) return null;
  const sigBytes = fromB64url(sig);
  if (!sigBytes) return null;
  const ok = await crypto.subtle.verify(
    "HMAC",
    await keyFor(secret),
    sigBytes as BufferSource,
    enc.encode(body),
  );
  if (!ok) return null;
  const raw = fromB64url(body);
  if (!raw) return null;
  let payload: FileToken;
  try {
    payload = JSON.parse(new TextDecoder().decode(raw)) as FileToken;
  } catch {
    return null;
  }
  if (payload.kind !== kind || typeof payload.exp !== "number" || payload.exp < now) return null;
  if (typeof payload.path !== "string" || !payload.path || payload.path.includes("..")) return null;
  return payload as Extract<FileToken, { kind: K }>;
}

/** Content types a browser may show inside the app; everything else downloads. */
const INLINE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/heic",
  "image/heif",
  "application/pdf",
]);

/**
 * Files are served from the app's own address now, so a web page or SVG someone
 * uploads must never open as a page (it could run code with the viewer's sign-in).
 * Only pictures, PDFs, audio and video open in place; the rest always downloads.
 */
export function servedAs(contentType: string | undefined): { type: string; inline: boolean } {
  const type = (contentType ?? "").split(";")[0]!.trim().toLowerCase();
  const inline = INLINE_TYPES.has(type) || type.startsWith("audio/") || type.startsWith("video/");
  return inline ? { type, inline } : { type: "application/octet-stream", inline: false };
}

/** Content-Disposition with a safe ASCII name plus the real (UTF-8) name. */
export function disposition(inline: boolean, name: string | undefined): string {
  const kind = inline ? "inline" : "attachment";
  if (!name) return kind;
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}
