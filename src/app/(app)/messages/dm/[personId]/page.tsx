import { notFound, redirect } from "next/navigation";
import { getCurrentEmployee } from "@/lib/session";
import { openDirectChat } from "@/server/messages";

/** /messages/dm/<person> opens (or starts) the direct chat with that person.
 *  ?replyTo=<message id> ("Reply privately" from a group) is passed on, so the chat
 *  opens with that group message quoted above the typing box. */
export default async function DirectChatPage({
  params,
  searchParams,
}: PageProps<"/messages/dm/[personId]">) {
  const { personId } = await params;
  const { replyTo } = await searchParams;
  const result = await openDirectChat(await getCurrentEmployee(), personId);
  if (!result.ok || !result.id) notFound();
  const quote = typeof replyTo === "string" && /^[0-9a-f-]{36}$/i.test(replyTo) ? replyTo : null;
  redirect(`/messages/${result.id}${quote ? `?replyTo=${quote}` : ""}`);
}
