import { CHAT_BUCKET } from "@/lib/chat-files";
import { createBrowserSupabase } from "@/lib/supabase/client";

/**
 * Sends a file to the place the server prepared (src/server/storage.ts): R2 through
 * /api/blob on Cloudflare, Supabase Storage elsewhere. Same call for every screen.
 */
export type PreparedUpload = {
  path: string;
  token: string;
  via?: "r2" | "supabase";
  /** Supabase bucket when it isn't chat-files (Training/SOP attachments). */
  bucket?: string;
};

export async function uploadPrepared(
  prepared: PreparedUpload,
  file: Blob,
  contentType: string,
): Promise<{ error: Error | null }> {
  if (prepared.via === "r2") {
    try {
      const res = await fetch(`/api/blob?t=${encodeURIComponent(prepared.token)}`, {
        method: "PUT",
        headers: { "Content-Type": contentType || "application/octet-stream" },
        body: file,
      });
      return res.ok ? { error: null } : { error: new Error(`Upload failed (${res.status})`) };
    } catch (e) {
      return { error: e instanceof Error ? e : new Error(String(e)) };
    }
  }
  const { error } = await createBrowserSupabase()
    .storage.from(prepared.bucket ?? CHAT_BUCKET)
    .uploadToSignedUrl(prepared.path, prepared.token, file, { contentType });
  return { error: error ?? null };
}
