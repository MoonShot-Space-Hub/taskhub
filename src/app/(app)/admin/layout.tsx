import { notFound } from "next/navigation";
import { canManagePeople } from "@/lib/permissions";
import { getCurrentEmployee } from "@/lib/session";

/** Admin screens are only for founders, admins and the system account. */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const me = await getCurrentEmployee();
  if (!canManagePeople(me)) notFound();
  return children;
}
