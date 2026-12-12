import "server-only";
import { z } from "zod";
import { ATTACHMENT_BUCKET } from "@/lib/attachments";
import { CHAT_BUCKET } from "@/lib/chat-files";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";

/**
 * "Delete forever" — Super Admin only (owner, 2026-10-21), except for an archived SOP
 * or Training: the AI & Automation team may delete those too, same as they add, edit
 * and archive them (owner, 2026-11-28: "the training and SOPs can be deleted by the AI
 * automation team if once it is in archived, so they can be deleted"). Everything else
 * in the app still archives instead of deleting. The database functions purge_* refuse
 * anything that is not archived (chat messages excepted) and return stored files that
 * nobody uses any more; those are removed from storage here.
 */

export type PurgeKind =
  | "tool"
  | "toolAccount"
  | "project"
  | "projectTask"
  | "note"
  | "message"
  | "sop"
  | "training"
  | "statsTemplate";
export type PurgeResult =
  { ok: true } | { ok: false; error: "notAllowed" | "notFound" | "generic" };

const FUNCTIONS: Record<PurgeKind, { fn: string; arg: string; returnsFiles: boolean }> = {
  tool: { fn: "purge_tool", arg: "p_tool", returnsFiles: false },
  toolAccount: { fn: "purge_tool_account", arg: "p_account", returnsFiles: false },
  project: { fn: "purge_project", arg: "p_id", returnsFiles: false },
  projectTask: { fn: "purge_project_task", arg: "p_id", returnsFiles: false },
  note: { fn: "purge_note", arg: "p_note", returnsFiles: true },
  message: { fn: "purge_message", arg: "p_message", returnsFiles: true },
  sop: { fn: "purge_sop", arg: "p_sop", returnsFiles: true },
  training: { fn: "purge_training", arg: "p_training", returnsFiles: true },
  // An archived stats template with no stats sent (owner, 2026-12-12: "remove the test
  // data and let the super admin have the access to delete it").
  statsTemplate: { fn: "purge_stats_template", arg: "p_template", returnsFiles: false },
};

const AI_AUTOMATION_KINDS: PurgeKind[] = ["sop", "training"];

export function canPurge(
  actor: Pick<CurrentEmployee, "accessLevel" | "active" | "teamIds" | "leadTeamIds">,
  kind: PurgeKind,
  aiTeamId: string | null,
) {
  if (!actor.active) return false;
  if (actor.accessLevel === "SUPER_ADMIN") return true;
  if (!AI_AUTOMATION_KINDS.includes(kind)) return false;
  return (
    aiTeamId !== null && (actor.teamIds.includes(aiTeamId) || actor.leadTeamIds.includes(aiTeamId))
  );
}

export async function purge(
  actor: CurrentEmployee,
  kind: PurgeKind,
  id: string,
  aiTeamId: string | null,
): Promise<PurgeResult> {
  if (!canPurge(actor, kind, aiTeamId)) return { ok: false, error: "notAllowed" };
  if (!FUNCTIONS[kind] || !z.uuid().safeParse(id).success) return { ok: false, error: "notFound" };
  const { fn, arg, returnsFiles } = FUNCTIONS[kind];
  const db = createServiceClient(actor.id);
  const { data, error } = await db.rpc(fn, { [arg]: id });
  if (error) {
    console.error(`Could not delete ${kind}:`, error.message);
    return { ok: false, error: error.code === "P0001" ? "notFound" : "generic" };
  }
  if (returnsFiles) {
    const paths = ((data ?? []) as (string | { [k: string]: string })[])
      .map((r) => (typeof r === "string" ? r : Object.values(r)[0]))
      .filter((p): p is string => Boolean(p));
    // Most purged files live in the shared chat-files bucket (legacy PDFs, step
    // pictures, chat/note files); only a new-style SOP/Training attachment
    // (migration 7600) lives in its own dedicated bucket.
    const attachmentPaths = paths.filter((p) => /^(sops|trainings)\/[^/]+\/files\//.test(p));
    const chatPaths = paths.filter((p) => !attachmentPaths.includes(p));
    if (chatPaths.length) {
      const { error: storageError } = await db.storage.from(CHAT_BUCKET).remove(chatPaths);
      if (storageError) console.error("Could not remove stored files:", storageError.message);
    }
    if (attachmentPaths.length) {
      const { error: storageError } = await db.storage
        .from(ATTACHMENT_BUCKET)
        .remove(attachmentPaths);
      if (storageError) console.error("Could not remove stored attachments:", storageError.message);
    }
  }
  return { ok: true };
}
