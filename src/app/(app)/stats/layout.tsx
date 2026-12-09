import { notFound } from "next/navigation";
import { canManageStatsTemplate } from "@/lib/stats";
import { getCurrentEmployee } from "@/lib/session";

/** MV Stats setup is for whoever manages at least one team's reporting template: an
 * HOD, the Manager, or an Admin. Nobody else sees this route. */
export default async function StatsLayout({ children }: LayoutProps<"/stats">) {
  const me = await getCurrentEmployee();
  if (!canManageStatsTemplate(me, null)) notFound();
  return children;
}
