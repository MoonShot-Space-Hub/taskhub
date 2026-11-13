import { notFound, redirect } from "next/navigation";
import { announcementConversationId } from "@/server/announcements";

/** 📢 button: opens the "All staff – announcements" chat. */
export default async function AnnouncementsPage() {
  const id = await announcementConversationId();
  if (!id) notFound();
  redirect(`/messages/${id}`);
}
