import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  CHAT_BUCKET,
  MAX_FILE_BYTES,
  baseMime,
  isAllowedMime,
  safeFileName,
} from "@/lib/chat-files";
import { mayPostAnnouncement } from "./announcements";
import { adminsOnlyBlocks } from "./groups";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";

/**
 * Photos, PDFs and voice notes in chat. The browser uploads straight to private
 * storage with a one-time link the server makes after checking the person may post
 * in this chat; the file row is written only when the message is sent.
 */

export const uploadInput = z.object({
  name: z.string().trim().min(1).max(200),
  mime: z.string().max(100),
  size: z.number().int().min(1).max(MAX_FILE_BYTES),
});

export type UploadResult =
  | { ok: true; path: string; token: string }
  | { ok: false; error: "notAllowed" | "fileTooBig" | "fileType" | "generic" };

/** Member of this chat and allowed to post in it (announcements: leaders only). */
export async function canPostInChat(actor: CurrentEmployee, conversationId: string) {
  if (!z.uuid().safeParse(conversationId).success) return false;
  const db = createServiceClient(actor.id);
  const [{ data: conversation }, { data: member }] = await Promise.all([
    db
      .from("conversations")
      .select("kind")
      .eq("id", conversationId)
      .maybeSingle<{ kind: string }>(),
    db
      .from("conversation_members")
      .select("employee_id")
      .eq("conversation_id", conversationId)
      .eq("employee_id", actor.id)
      .is("left_at", null)
      .maybeSingle(),
  ]);
  if (!conversation || !member) return false;
  if (conversation.kind === "announcement") return mayPostAnnouncement(db, actor);
  return !(await adminsOnlyBlocks(actor, conversationId));
}

export async function prepareChatUpload(
  actor: CurrentEmployee,
  conversationId: string,
  raw: z.input<typeof uploadInput>,
): Promise<UploadResult> {
  const parsed = uploadInput.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: (raw.size ?? 0) > MAX_FILE_BYTES ? "fileTooBig" : "generic" };
  }
  if (!isAllowedMime(parsed.data.mime)) return { ok: false, error: "fileType" };
  if (!(await canPostInChat(actor, conversationId))) return { ok: false, error: "notAllowed" };

  const path = `${conversationId}/${randomUUID()}-${safeFileName(parsed.data.name)}`;
  const db = createServiceClient(actor.id);
  const { data, error } = await db.storage.from(CHAT_BUCKET).createSignedUploadUrl(path);
  if (error || !data) {
    console.error("Could not prepare upload:", error?.message);
    return { ok: false, error: "generic" };
  }
  return { ok: true, path: data.path, token: data.token };
}

export const attachedFile = z.object({
  path: z.string().max(400),
  name: z.string().trim().min(1).max(200),
  mime: z.string().max(100),
  size: z.number().int().min(1).max(MAX_FILE_BYTES),
});

/** Records an uploaded file for a chat. Returns its id, or null if it is not there. */
export async function recordChatFile(
  actor: CurrentEmployee,
  conversationId: string,
  raw: unknown,
): Promise<string | null> {
  const parsed = attachedFile.safeParse(raw);
  if (!parsed.success || !isAllowedMime(parsed.data.mime)) return null;
  const file = parsed.data;
  // The path must be one we handed out for this chat.
  if (!file.path.startsWith(`${conversationId}/`) || file.path.includes("..")) return null;

  const db = createServiceClient(actor.id);
  const folder = file.path.slice(0, file.path.lastIndexOf("/"));
  const objectName = file.path.slice(file.path.lastIndexOf("/") + 1);
  const { data: found } = await db.storage
    .from(CHAT_BUCKET)
    .list(folder, { search: objectName, limit: 1 });
  if (!found?.some((o) => o.name === objectName)) return null;

  const { data, error } = await db
    .from("files")
    .insert({
      provider: "supabase",
      storage_path: file.path,
      name: file.name,
      mime: baseMime(file.mime),
      size: file.size,
      uploaded_by: actor.id,
      visibility: "conversation",
      conversation_id: conversationId,
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !data) {
    console.error("Could not record file:", error?.message);
    return null;
  }
  return data.id;
}
