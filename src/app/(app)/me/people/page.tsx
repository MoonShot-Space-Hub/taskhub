import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("me"))("people") };
}

// People directory by team. Message buttons arrive with Messages (Phase 3).
export default async function PeopleDirectoryPage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("me");
  const tc = await getTranslations("common");
  const { teams, people } = await loadDirectory();
  const visible = people.filter((p) => p.active && !p.isHidden);

  return (
    <>
      <Link href="/me" className="mb-2 inline-flex min-h-11 items-center gap-2 text-muted">
        <ArrowLeft className="size-5" aria-hidden /> {tc("back")}
      </Link>
      <h1 className="text-2xl font-bold">{t("people")}</h1>
      <p className="mb-4 text-muted">{t("peopleHint")}</p>

      <div className="flex flex-col gap-4">
        {teams
          .filter((team) => !team.isHidden)
          .map((team) => {
            const members = visible.filter(
              (p) => p.mainTeamId === team.id || p.extraTeamIds.includes(team.id),
            );
            if (members.length === 0) return null;
            return (
              <Card key={team.id} className="p-0">
                <h2 className="border-b border-line px-4 py-3 text-lg font-semibold">
                  {team.name}
                </h2>
                <ul className="divide-y divide-line">
                  {members.map((p) => (
                    <li key={p.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
                      <span className="flex-1">
                        <span className="block font-medium">
                          {p.name}
                          {p.id === me.id && <span className="text-muted"> ({tc("you")})</span>}
                        </span>
                        <span className="block text-sm text-muted">{p.email}</span>
                      </span>
                      {p.leadTeamIds.includes(team.id) && (
                        <span className="rounded-full border border-ink/40 px-2 py-0.5 text-sm font-semibold text-ink">
                          {t("lead")}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
      </div>
    </>
  );
}
