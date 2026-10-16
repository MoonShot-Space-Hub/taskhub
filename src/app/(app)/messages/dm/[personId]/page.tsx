import { notFound, redirect } from "next/navigation";
import { getCurrentEmployee } from "@/lib/session";
import { openDirectChat } from "@/server/messages";

/** /messages/dm/<person> opens (or starts) the direct chat with that person. */
export default async function DirectChatPage({ params }: PageProps<"/messages/dm/[personId]">) {
  const { personId } = await params;
  const result = await openDirectChat(await getCurrentEmployee(), personId);
  if (!result.ok || !result.id) notFound();
  redirect(`/messages/${result.id}`);
}
