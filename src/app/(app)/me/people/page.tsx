import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { MembersDirectory, type MemberRow } from "@/components/members-directory";
import { effectiveLevel, LEVEL_DISPLAY_ORDER } from "@/lib/permissions";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("me"))("people") };
}

/**
 * People directory: everyone in one A–Z list (owner, 2026-12-16: "all employees in
 * proper way not team wise… arrange them proper"). Each person shows once, with their
 * department(s) and a tag for their role — a set title ("Co-founder") first, then
 * HOD, then any access level above Employee. Search and a department filter narrow it.
 */
export default async function MembersPage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("me");
  const tc = await getTranslations("common");
  const tl = await getTranslations("levels");
  const { teams, people } = await loadDirectory();
  const shownTeams = teams.filter((team) => !team.isHidden);
  const teamName = new Map(shownTeams.map((team) => [team.id, team.name]));

  const members: MemberRow[] = people
    .filter((p) => p.active && !p.isHidden)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => {
      const teamIds = [p.mainTeamId, ...p.extraTeamIds.filter((id) => id !== p.mainTeamId)].filter(
        (id) => teamName.has(id),
      );
      return {
        id: p.id,
        name: p.name,
        email: p.email,
        teamIds,
        level: effectiveLevel(p),
        teams: teamIds.map((id) => teamName.get(id) ?? ""),
        badge:
          p.title ||
          (p.accessLevel !== "MEMBER"
            ? tl(p.accessLevel)
            : p.leadTeamIds.length > 0
              ? t("lead")
              : undefined),
      };
    });

  return (
    <>
      <Link
        data-back-link
        href="/me"
        className="mb-2 inline-flex min-h-11 items-center gap-2 text-muted"
      >
        <ArrowLeft className="size-5" aria-hidden /> {tc("back")}
      </Link>
      <PageHeader page="people" title={t("people")} subtitle={t("peopleHint")} className="mb-4" />
      <MembersDirectory
        members={members}
        teams={shownTeams.map((team) => ({ id: team.id, name: team.name }))}
        roles={LEVEL_DISPLAY_ORDER.map((level) => ({ value: level, label: tl(level) }))}
        meId={me.id}
      />
    </>
  );
}
