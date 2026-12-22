import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { MediaGallery } from "@/components/messages/media-gallery";
import { getCurrentEmployee } from "@/lib/session";
import { createSessionClient } from "@/lib/supabase/server";
import { loadChatMedia } from "@/server/chat-extras";
import { wasEverMember } from "@/server/message-queries";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("groups"))("mediaTitle") };
}

/** Everything shared in one chat: photos, files, voice notes and links, each in its tab. */
export default async function ChatMediaPage({ params }: PageProps<"/messages/[id]/media">) {
  const { id } = await params;
  await getCurrentEmployee();
  const supabase = await createSessionClient();
  const { data: conversation } = await supabase
    .from("conversations")
    .select("id")
    .eq("id", id)
    .maybeSingle<{ id: string }>();
  if (!conversation) {
    if (await wasEverMember(id)) redirect("/messages");
    notFound(); // RLS: only members get here
  }
  const [media, t] = await Promise.all([loadChatMedia(id), getTranslations("groups")]);

  return (
    <div className="glass flex flex-col gap-3 rounded-2xl border border-line p-4 lg:p-6">
      <header className="flex items-center gap-2">
        <Link
          data-back-link
          href={`/messages/${id}/info`}
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken"
          aria-label={t("backToInfo")}
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <h1 className="text-xl font-bold">{t("mediaTitle")}</h1>
      </header>
      <MediaGallery media={media} />
    </div>
  );
}
