import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { CHAT_BUCKET } from "@/lib/chat-files";
import type { createServiceClient } from "@/lib/supabase/admin";
import { signFileToken } from "./file-token";

/**
 * Where uploaded files live (owner, 2026-12-04: "move things from supabase to r2 only
 * but keep in mind nothing should be lost").
 *
 * - New files go to Cloudflare R2 (bucket "mv-connect-files", binding FILES) whenever
 *   the app runs on Cloudflare. Elsewhere (Vercel backup, plain `next dev`) they still
 *   go to Supabase Storage, so nothing breaks there.
 * - Files uploaded before 2026-12-05 stay in Supabase for good (owner: "leave what
 *   already had in supabase"); they are not copied. Paths look the same in both stores,
 *   so no database row changes: opening a file looks in R2 first, then Supabase.
 * - Supabase has two buckets: `chat-files` (default) and `training-sop-files`
 *   (Training/SOP attachments). Pass `bucket` for the second; in R2 both share one
 *   bucket under their own paths (attachment paths have a `/files/` folder, so they
 *   never meet a chat-files path).
 * - Nothing is removed from Supabase. "Delete forever" (purge) removes a
 *   file from both stores.
 */

type Db = ReturnType<typeof createServiceClient>;
/** The Supabase bucket a file would be in if it isn't in R2. */
type Where = { bucket?: string };

/** The few R2 calls the app uses (kept local: no extra type package needed). */
export type FileBucket = {
  head(key: string): Promise<{ size: number } | null>;
  get(
    key: string,
    options?: { range?: Headers },
  ): Promise<{
    size: number;
    etag: string;
    httpEtag: string;
    body: ReadableStream;
    range?: { offset?: number; length?: number; suffix?: number };
    httpMetadata?: { contentType?: string };
  } | null>;
  put(
    key: string,
    value: ArrayBuffer,
    options?: { httpMetadata?: { contentType?: string }; sha256?: ArrayBuffer | string },
  ): Promise<unknown>;
  delete(keys: string | string[]): Promise<void>;
  list(options?: { cursor?: string; limit?: number }): Promise<{
    objects: { key: string; size: number }[];
    truncated: boolean;
    cursor?: string;
  }>;
};

/** Every object in R2 (name + size), for the storage-usage page. */
export async function listAllFiles(bucket: FileBucket): Promise<{ key: string; size: number }[]> {
  const all: { key: string; size: number }[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ cursor, limit: 1000 });
    all.push(...page.objects.map((o) => ({ key: o.key, size: o.size })));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return all;
}

/** The R2 bucket when running on Cloudflare; null anywhere else. */
export function fileBucket(): FileBucket | null {
  try {
    const env = getCloudflareContext().env as unknown as { FILES?: FileBucket };
    return env.FILES ?? null;
  } catch {
    return null;
  }
}

export type PreparedUpload = {
  path: string;
  token: string;
  via: "r2" | "supabase";
  /** Supabase bucket, when via = "supabase" and it isn't chat-files. */
  bucket?: string;
};

/** A one-time upload link for this path (15 minutes), in R2 when possible. */
export async function prepareUpload(
  db: Db,
  path: string,
  opts: { maxBytes: number; mime: string } & Where,
): Promise<PreparedUpload | null> {
  if (fileBucket()) {
    const token = await signFileToken({
      kind: "up",
      path,
      maxBytes: opts.maxBytes,
      mime: opts.mime,
      seconds: 15 * 60,
    });
    return { path, token, via: "r2" };
  }
  const sb = opts.bucket ?? CHAT_BUCKET;
  const { data, error } = await db.storage.from(sb).createSignedUploadUrl(path);
  if (error || !data) {
    console.error("Could not prepare upload:", error?.message);
    return null;
  }
  return {
    path: data.path,
    token: data.token,
    via: "supabase",
    ...(sb === CHAT_BUCKET ? {} : { bucket: sb }),
  };
}

/** Is a file really stored at this path (R2 or Supabase)? */
export async function fileExists(db: Db, path: string, where: Where = {}): Promise<boolean> {
  const bucket = fileBucket();
  if (bucket && (await bucket.head(path))) return true;
  const cut = path.lastIndexOf("/");
  const folder = cut > 0 ? path.slice(0, cut) : "";
  const name = path.slice(cut + 1);
  if (!name) return false;
  const { data } = await db.storage
    .from(where.bucket ?? CHAT_BUCKET)
    .list(folder, { search: name, limit: 1 });
  return Boolean(data?.some((o) => o.name === name));
}

/**
 * A 5-minute link to a stored file, for someone the caller has already allowed to open
 * it. R2 files are served by /api/blob (on FILES_ORIGIN when set, else a relative link —
 * resolve it against the request); older files only in Supabase get a Supabase link.
 */
export async function fileLink(
  db: Db,
  path: string,
  opts: { name?: string | null; download?: boolean } & Where = {},
): Promise<string | null> {
  const bucket = fileBucket();
  if (bucket && (await bucket.head(path))) {
    const token = await signFileToken({
      kind: "dl",
      path,
      name: opts.name ?? undefined,
      download: opts.download || undefined,
      seconds: 5 * 60,
    });
    // FILES_ORIGIN (wrangler.jsonc) = the Worker's own workers.dev address: outside the
    // installed app's scope, so Android opens it in a real browser tab (the reason
    // openFileInNewTab resolves links first), and uploaded content never runs on the
    // app's own origin. Without it the link stays on this origin.
    const origin = process.env.FILES_ORIGIN?.replace(/\/+$/, "") ?? "";
    return `${origin}/api/blob?t=${encodeURIComponent(token)}`;
  }
  const { data } = await db.storage
    .from(opts.bucket ?? CHAT_BUCKET)
    .createSignedUrl(
      path,
      300,
      opts.download ? { download: opts.name || path.slice(path.lastIndexOf("/") + 1) } : undefined,
    );
  return data?.signedUrl ?? null;
}

/** Removes stored files from both places ("Delete forever" only). */
export async function removeFiles(
  db: Db,
  paths: string[],
  where: Where = {},
): Promise<{ error: string | null }> {
  if (paths.length === 0) return { error: null };
  let error: string | null = null;
  const bucket = fileBucket();
  if (bucket) {
    try {
      for (let i = 0; i < paths.length; i += 1000) await bucket.delete(paths.slice(i, i + 1000));
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }
  const { error: supabaseError } = await db.storage.from(where.bucket ?? CHAT_BUCKET).remove(paths);
  return { error: error ?? supabaseError?.message ?? null };
}
