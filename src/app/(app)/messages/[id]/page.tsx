import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChatView } from "@/components/messages/chat-view";
import { canIPostAnnouncement } from "@/server/announcements";
import { getCurrentEmployee } from "@/lib/session";
import { canSubmitStats, submittableTeamIds } from "@/lib/stats";
import { loadDirectory, loadPhoneOf } from "@/server/directory";
import { adminsOnlyBlocks } from "@/server/groups";
import { markRead } from "@/server/messages";
import { loadConversation, loadQuotedMessages, wasEverMember } from "@/server/message-queries";
import { loadSubmittableStatsTemplates } from "@/server/stats";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("messages"))("title") };
}

export default async function ChatPage({ params, searchParams }: PageProps<"/messages/[id]">) {
  const { id } = await params;
  const { replyTo } = await searchParams;
  const me = await getCurrentEmployee();
  const t = await getTranslations("messages");
  const conversation = await loadConversation(id); // null unless I am a member (RLS)
  if (!conversation) {
    // I was removed, left, or my team changed while this chat was open (or I followed
    // an old link to it): a past member, not a stranger — send me back to the chat
    // list (where it still shows, greyed out, for 48h) instead of a bare 404.
    if (await wasEverMember(id)) redirect("/messages");
    notFound();
  }
  await markRead(me, id);

  const { teams, people } = await loadDirectory();
  const nameOf = (pid: string) => people.find((p) => p.id === pid)?.name ?? "—";
  const other = conversation.memberIds.find((m) => m !== me.id);
  // A team's own chat has one fixed team; any other group chat (a custom group,
  // "All HODs") isn't tied to one, so Submit Stats there needs a team picker instead —
  // DMs and "MV announcements" never get it.
  const statsTeamId =
    conversation.kind === "team" && conversation.teamId !== null ? conversation.teamId : null;
  const statsTeamChoices =
    statsTeamId === null && conversation.kind === "group"
      ? submittableTeamIds(
          me,
          teams.map((x) => x.id),
        ).map((tid) => ({ id: tid, name: teams.find((x) => x.id === tid)?.name ?? "" }))
      : [];
  const iCanSubmitStats =
    (statsTeamId !== null && canSubmitStats(me, statsTeamId)) || statsTeamChoices.length > 0;
  const statsTemplates =
    statsTeamId !== null && canSubmitStats(me, statsTeamId)
      ? await loadSubmittableStatsTemplates(me, statsTeamId)
      : [];
  const statsTeamName =
    statsTeamId !== null ? (teams.find((x) => x.id === statsTeamId)?.name ?? "") : "";
  const title =
    conversation.kind === "dm"
      ? nameOf(other ?? "")
      : conversation.kind === "team"
        ? (teams.find((x) => x.id === conversation.teamId)?.name ?? conversation.title)
        : conversation.title;
  const subtitle =
    conversation.kind === "dm"
      ? ""
      : conversation.kind === "announcement"
        ? t("announcementHint")
        : t("members", { count: conversation.memberIds.length });

  // "Reply privately" from a group: the personal chat opens with that group message
  // already quoted. Read with my own access (RLS), so only a message I can see.
  const privateReply =
    conversation.kind === "dm" && typeof replyTo === "string"
      ? ((await loadQuotedMessages([replyTo])).find((q) => q.conversationId !== id) ?? null)
      : null;

  // Who may send here: "MV announcements" has its own posters; any other group may be
  // "Only admins can send messages".
  const canPost =
    conversation.kind === "announcement"
      ? await canIPostAnnouncement(me)
      : !(conversation.adminsOnly && (await adminsOnlyBlocks(me, id)));
  const [pinnedMessage, otherPhone] = await Promise.all([
    conversation.pinnedMessageId
      ? loadQuotedMessages([conversation.pinnedMessageId]).then(
          (list) => list.find((q) => q.conversationId === id && !q.deleted) ?? null,
        )
      : null,
    conversation.kind === "dm" && other ? loadPhoneOf(me, other) : null,
  ]);

  return (
    <ChatView
      privateReply={privateReply}
      key={conversation.id}
      conversationId={conversation.id}
      kind={conversation.kind}
      otherId={conversation.kind === "dm" ? (other ?? null) : null}
      otherLastSeen={people.find((p) => p.id === other)?.lastSeenAt ?? null}
      initialReadAt={conversation.readAt}
      initialDeliveredAt={conversation.deliveredAt}
      tickObserverIds={conversation.tickObserverIds}
      photoFileId={conversation.photoFileId}
      title={title}
      subtitle={subtitle}
      initialMessages={conversation.messages}
      initialHasOlder={conversation.hasOlder}
      loadFailed={conversation.loadFailed}
      members={conversation.memberIds
        .filter((m) => m !== me.id)
        .map((m) => ({ id: m, name: nameOf(m) }))
        .filter((m) => m.name !== "—")}
      canPost={canPost}
      adminsOnly={conversation.adminsOnly}
      pinnedMessage={pinnedMessage}
      callNumber={otherPhone}
      canSubmitStats={iCanSubmitStats}
      statsTemplates={statsTemplates}
      statsTeamName={statsTeamName}
      statsTeamChoices={statsTeamChoices}
    />
  );
}
