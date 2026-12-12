import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { MembersDirectory, type MemberGroup } from "@/components/members-directory";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("me"))("people") };
}

/** Members: owners first, then each department with its HOD at the top; search. */
export default async function MembersPage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("me");
  const tc = await getTranslations("common");
  const tl = await getTranslations("levels");
  const { teams, people } = await loadDirectory();
  const visible = people.filter((p) => p.active && !p.isHidden);
  const isTop = (p: { accessLevel: string }) =>
    p.accessLevel === "FOUNDER" || p.accessLevel === "SUPER_ADMIN";
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

  const owners = visible
    .filter(isTop)
    .sort((a, b) =>
      a.accessLevel === b.accessLevel ? byName(a, b) : a.accessLevel === "SUPER_ADMIN" ? -1 : 1,
    );
  const others = visible.filter((p) => !isTop(p));

  const groups: MemberGroup[] = [
    {
      id: "owners",
      title: tc("owners"),
      top: true,
      members: owners.map((p) => ({
        id: p.id,
        name: p.name,
        email: p.email,
        // A set title ("Co-founder") is more useful here than the generic access
        // level — owner, 2026-11-27.
        badge: p.title || tl(p.accessLevel),
      })),
    },
    ...teams
      .filter((team) => !team.isHidden)
      .map((team) => {
        const inTeam = others.filter(
          (p) => p.mainTeamId === team.id || p.extraTeamIds.includes(team.id),
        );
        const hods = inTeam.filter((p) => p.leadTeamIds.includes(team.id)).sort(byName);
        const rest = inTeam.filter((p) => !p.leadTeamIds.includes(team.id)).sort(byName);
        return {
          id: team.id,
          title: team.name,
          members: [
            // A set title ("Co-founder") shows here too, not just for owners —
            // owner, 2026-11-27: "just name tag them vishal and meghana as
            // cofounder" (their stored access level is Manager, not Founder).
            ...hods.map((p) => ({
              id: p.id,
              name: p.name,
              email: p.email,
              badge: p.title || t("lead"),
            })),
            ...rest.map((p) => ({
              id: p.id,
              name: p.name,
              email: p.email,
              badge: p.title || undefined,
            })),
          ],
        };
      })
      .filter((g) => g.members.length > 0),
  ].filter((g) => g.members.length > 0);

  return (
    <>
      <Link href="/me" className="mb-2 inline-flex min-h-11 items-center gap-2 text-muted">
        <ArrowLeft className="size-5" aria-hidden /> {tc("back")}
      </Link>
      <PageHeader page="people" title={t("people")} subtitle={t("peopleHint")} className="mb-4" />
      <MembersDirectory groups={groups} meId={me.id} />
    </>
  );
}
