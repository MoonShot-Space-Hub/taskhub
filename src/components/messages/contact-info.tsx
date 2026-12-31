import { ArrowLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ChatTheme } from "@/lib/chat-theme";
import type { MediaPreview as Preview } from "@/server/chat-extras";
import { ConversationAvatar } from "./conversation-avatar";
import { MediaPreview, ProfileActions, ProfileSettings } from "./profile-sections";

/** Contact info for a one-to-one chat: who it is, and everything shared between us. */
export async function ContactInfo({
  conversationId,
  personId,
  name,
  team,
  media,
  muted,
  callNumber,
  groups,
  chatTheme,
  canSetTheme,
}: {
  conversationId: string;
  personId: string | null;
  name: string;
  team: string;
  media: Preview;
  muted: boolean;
  callNumber: string | null;
  /** Groups we are both in. */
  groups: { id: string; kind: "group" | "team"; title: string }[];
  chatTheme: ChatTheme;
  canSetTheme: boolean;
}) {
  const t = await getTranslations("groups");
  return (
    <div className="glass flex flex-col gap-4 rounded-2xl border border-line p-4 lg:p-6">
      <header className="flex items-start gap-2">
        <Link
          data-back-link
          href={`/messages/${conversationId}`}
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken"
          aria-label={t("backToChat")}
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
          <ConversationAvatar kind="dm" personId={personId} size={96} />
          <h1 className="text-2xl font-bold break-words">{name}</h1>
          {team && <p className="text-sm text-muted">{team}</p>}
        </div>
      </header>
      <ProfileActions
        conversationId={conversationId}
        name={name}
        muted={muted}
        callNumber={callNumber}
      />
      <MediaPreview conversationId={conversationId} preview={media} />
      <ProfileSettings
        conversationId={conversationId}
        theme={chatTheme}
        canSetTheme={canSetTheme}
      />
      {groups.length > 0 && (
        <section>
          <h2 className="mb-1 font-semibold">{t("inCommon", { count: groups.length })}</h2>
          <ul className="divide-y divide-line">
            {groups.map((g) => (
              <li key={g.id}>
                <Link
                  href={`/messages/${g.id}`}
                  className="flex min-h-14 items-center gap-3 rounded-lg px-1 hover:bg-sunken"
                >
                  <ConversationAvatar kind={g.kind} colorSeed={g.id} size={40} />
                  <span className="min-w-0 flex-1 truncate font-medium">{g.title}</span>
                  <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
