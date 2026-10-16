import "server-only";
import { cache } from "react";
import { createSessionClient } from "@/lib/supabase/server";

/** Chat reads go through the signed-in person's session (Row Level Security). */

export type ConversationSummary = {
  id: string;
  kind: "dm" | "group" | "team" | "announcement" | "assistant";
  title: string;
  teamId: string | null;
  otherEmployeeId: string | null;
  memberCount: number;
  lastMessageAt: string | null;
  lastBody: string | null;
  lastSenderId: string | null;
  unread: number;
};

export async function loadMyConversations(): Promise<ConversationSummary[]> {
  const supabase = await createSessionClient();
  const { data, error } = await supabase.rpc("my_conversations");
  if (error) throw new Error(error.message);
  return (data as Record<string, unknown>[]).map((r) => ({
    id: r.id as string,
    kind: r.kind as ConversationSummary["kind"],
    title: r.title as string,
    teamId: r.team_id as string | null,
    otherEmployeeId: r.other_employee_id as string | null,
    memberCount: r.member_count as number,
    lastMessageAt: r.last_message_at as string | null,
    lastBody: r.last_body as string | null,
    lastSenderId: r.last_sender_id as string | null,
    unread: r.unread as number,
  }));
}

export const loadUnreadCount = cache(loadUnreadCountOnce);

async function loadUnreadCountOnce(): Promise<number> {
  const supabase = await createSessionClient();
  const { data } = await supabase.rpc("my_unread_count");
  return (data as number | null) ?? 0;
}

export type ChatMessage = {
  id: string;
  senderId: string | null;
  body: string;
  kind: string;
  createdAt: string;
};

export async function loadConversation(conversationId: string) {
  const supabase = await createSessionClient();
  const [conversation, members, messages] = await Promise.all([
    supabase
      .from("conversations")
      .select("id, kind, title, team_id")
      .eq("id", conversationId)
      .maybeSingle<{
        id: string;
        kind: ConversationSummary["kind"];
        title: string;
        team_id: string | null;
      }>(),
    supabase
      .from("conversation_members")
      .select("employee_id")
      .eq("conversation_id", conversationId)
      .is("left_at", null),
    supabase
      .from("messages")
      .select("id, sender_id, body, kind, created_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);
  if (!conversation.data) return null;
  return {
    id: conversation.data.id,
    kind: conversation.data.kind,
    title: conversation.data.title,
    teamId: conversation.data.team_id,
    memberIds: (members.data ?? []).map((m) => m.employee_id as string),
    messages: (
      (messages.data ?? []) as {
        id: string;
        sender_id: string | null;
        body: string;
        kind: string;
        created_at: string;
      }[]
    )
      .reverse()
      .map((m) => ({
        id: m.id,
        senderId: m.sender_id,
        body: m.body,
        kind: m.kind,
        createdAt: m.created_at,
      })) satisfies ChatMessage[],
  };
}
