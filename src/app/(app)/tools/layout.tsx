import { notFound } from "next/navigation";
import { canSeeToolsList } from "@/lib/permissions";
import { getCurrentEmployee } from "@/lib/session";
import { loadToolsTeamId } from "@/server/tool-queries";

/**
 * Tools & Credentials is for keepers, HR Admins and HODs now (owner, 2026-11-24).
 * Plain Employees no longer see this page at all.
 */
export default async function ToolsLayout({ children }: LayoutProps<"/tools">) {
  const [me, toolsTeamId] = await Promise.all([getCurrentEmployee(), loadToolsTeamId()]);
  if (!canSeeToolsList(me, toolsTeamId)) notFound();
  return children;
}
