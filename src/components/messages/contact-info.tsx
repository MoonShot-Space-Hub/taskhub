import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ChatMedia } from "@/server/chat-extras";
import { ConversationAvatar } from "./conversation-avatar";
import { MediaGallery } from "./media-gallery";

/** Contact info for a one-to-one chat: who it is, and everything shared between us. */
export async function ContactInfo({
  conversationId,
  personId,
  name,
  team,
  media,
}: {
  conversationId: string;
  personId: string | null;
  name: string;
  team: string;
  media: ChatMedia;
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
      <MediaGallery media={media} />
    </div>
  );
}
