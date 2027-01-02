import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ContactInfo } from "@/components/messages/contact-info";
import { GroupInfo, type GroupMember } from "@/components/messages/group-info";
import { canSetAdminsOnly, groupPowers } from "@/lib/permissions";
import { getCurrentEmployee } from "@/lib/session";
import { createSessionClient } from "@/lib/supabase/server";
import { amIMuted, loadGroupsInCommon, loadMediaPreview } from "@/server/chat-extras";
import { loadChatTheme } from "@/server/chat-theme";
import { loadDirectory, loadPhoneOf } from "@/server/directory";
import { wasEverMember } from "@/server/message-queries";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("groups"))("info") };
}

/** Group info, like WhatsApp: name, about, members (admins first), add / remove / leave. */
type InfoRow = {
  id: string;
  kind: "dm" | "group" | "team" | "announcement" | "assistant";
  title: string;
  description: string;
  team_id: string | null;
  system_key: string | null;
  created_at: string;
  photo_file_id: string | null;
  archived_at: string | null;
  admins_only?: boolean;
};

export default async function GroupInfoPage({ params }: PageProps<"/messages/[id]/info">) {
  const { id } = await params;
  const me = await getCurrentEmployee();
  const supabase = await createSessionClient();
  const [{ data: conversation }, { data: rows }, { teams, people }, { data: aiTeamSetting }] =
    await Promise.all([
      supabase
        .from("conversations")
        .select(
          "id, kind, title, description, team_id, system_key, created_at, photo_file_id, archived_at, admins_only",
        )
        .eq("id", id)
        .maybeSingle<InfoRow>()
        .then((r) =>
          // Before migration 9200 the admins_only column doesn't exist yet (42703).
          r.error?.code === "42703"
            ? supabase
                .from("conversations")
                .select(
                  "id, kind, title, description, team_id, system_key, created_at, photo_file_id, archived_at",
                )
                .eq("id", id)
                .maybeSingle<InfoRow>()
            : r,
        ),
      supabase
        .from("conversation_members")
        .select("employee_id, role, is_guest, joined_at")
        .eq("conversation_id", id)
        .is("left_at", null),
      loadDirectory(),
      supabase
        .from("app_settings")
        .select("value")
        .eq("key", "tools_team")
        .maybeSingle<{ value: unknown }>(),
    ]);
  const aiTeamId = typeof aiTeamSetting?.value === "string" ? aiTeamSetting.value : null;
  if (!conversation) {
    // Same reasoning as the chat page itself: a past member (removed/left/team
    // changed) goes back to the chat list, not a bare 404.
    if (await wasEverMember(id)) redirect("/messages");
    notFound(); // RLS: only members get here
  }
  const [media, muted, chatTheme] = await Promise.all([
    loadMediaPreview(conversation.id),
    amIMuted(conversation.id, me.id),
    loadChatTheme(),
  ]);
  const canSetTheme = me.accessLevel === "SUPER_ADMIN";

  if (conversation.kind === "dm") {
    const otherId = (rows ?? []).map((r) => r.employee_id as string).find((x) => x !== me.id);
    const other = people.find((p) => p.id === otherId);
    const [callNumber, common] = other
      ? await Promise.all([loadPhoneOf(me, other.id), loadGroupsInCommon(other.id)])
      : [null, []];
    return (
      <ContactInfo
        conversationId={conversation.id}
        personId={other?.id ?? null}
        name={other?.name ?? "—"}
        team={teams.find((t) => t.id === other?.mainTeamId)?.name ?? ""}
        media={media}
        muted={muted}
        callNumber={callNumber}
        groups={common
          .map((g) => ({
            id: g.id,
            kind: g.kind,
            title: teams.find((t) => t.id === g.teamId)?.name ?? g.title,
          }))
          .sort((a, b) => a.title.localeCompare(b.title))}
        chatTheme={chatTheme}
        canSetTheme={canSetTheme}
      />
    );
  }

  const myRole =
    (rows ?? []).find((r) => r.employee_id === me.id)?.role === "admin"
      ? "admin"
      : (rows ?? []).some((r) => r.employee_id === me.id)
        ? "member"
        : null;
  const facts = {
    kind: conversation.kind,
    systemKey: conversation.system_key,
    teamId: conversation.team_id,
    myRole,
  } as const;
  const powers = groupPowers(me, facts, aiTeamId);

  const members: GroupMember[] = (rows ?? [])
    .map((r) => {
      const p = people.find((x) => x.id === r.employee_id);
      return {
        id: r.employee_id as string,
        name: p?.name ?? "—",
        team: teams.find((t) => t.id === p?.mainTeamId)?.name ?? "",
        role: r.role as "admin" | "member",
        guest: r.is_guest as boolean,
        lastSeenAt: p?.lastSeenAt ?? null,
      };
    })
    .filter((m) => m.name !== "—")
    .sort((a, b) =>
      a.role === b.role ? a.name.localeCompare(b.name) : a.role === "admin" ? -1 : 1,
    );

  const title =
    conversation.kind === "team"
      ? (teams.find((t) => t.id === conversation.team_id)?.name ?? conversation.title)
      : conversation.title;

  return (
    <GroupInfo
      conversationId={conversation.id}
      kind={conversation.kind}
      systemKey={conversation.system_key}
      title={title}
      description={conversation.description}
      createdAt={conversation.created_at}
      members={members}
      powers={powers}
      meId={me.id}
      archived={Boolean(conversation.archived_at)}
      photoFileId={conversation.photo_file_id}
      canSetPhoto={
        conversation.kind !== "assistant" &&
        (powers.rename ||
          ((conversation.kind === "team" || !!conversation.system_key) && powers.manageMembers))
      }
      media={media}
      muted={muted}
      chatTheme={chatTheme}
      canSetTheme={canSetTheme}
      adminsOnly={conversation.admins_only ?? false}
      canSetAdminsOnly={canSetAdminsOnly(me, facts, aiTeamId)}
    />
  );
}
