import { ArrowLeft, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory, type DirectoryPerson } from "@/server/directory";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("me"))("people") };
}

/** People directory: Owners first, then each team (HOD marked), with a message button. */
export default async function PeopleDirectoryPage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("me");
  const tc = await getTranslations("common");
  const tm = await getTranslations("messages");
  const { teams, people } = await loadDirectory();
  const visible = people.filter((p) => p.active && !p.isHidden);
  const isTop = (p: { accessLevel: string }) =>
    p.accessLevel === "FOUNDER" || p.accessLevel === "SUPER_ADMIN";
  const owners = visible
    .filter(isTop)
    .sort((a, b) =>
      a.accessLevel === "SUPER_ADMIN" ? -1 : b.accessLevel === "SUPER_ADMIN" ? 1 : 0,
    );
  const others = visible.filter((p) => !isTop(p));

  const row = (p: DirectoryPerson, badge?: string) => (
    <li key={p.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">
          {p.name}
          {p.id === me.id && <span className="text-muted"> ({tc("you")})</span>}
        </span>
        <span className="block truncate text-sm text-muted">{p.email}</span>
      </span>
      {badge && (
        <span className="rounded-full border border-ink/40 px-2 py-0.5 text-sm font-semibold text-ink">
          {badge}
        </span>
      )}
      {p.id !== me.id && (
        <Link
          href={`/messages/dm/${p.id}`}
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-ink hover:bg-sunken"
          aria-label={tm("messagePerson", { name: p.name })}
        >
          <MessageCircle className="size-5" aria-hidden />
        </Link>
      )}
    </li>
  );

  return (
    <>
      <Link href="/me" className="mb-2 inline-flex min-h-11 items-center gap-2 text-muted">
        <ArrowLeft className="size-5" aria-hidden /> {tc("back")}
      </Link>
      <h1 className="text-2xl font-bold lg:text-3xl">{t("people")}</h1>
      <p className="mb-4 text-muted">{t("peopleHint")}</p>

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        {owners.length > 0 && (
          <Card className="border-ink/40 p-0 lg:col-span-2">
            <h2 className="border-b border-line px-4 py-3 text-lg font-semibold">{tc("owners")}</h2>
            <ul className="divide-y divide-line lg:grid lg:grid-cols-2 lg:divide-y-0">
              {owners.map((p) => row(p))}
            </ul>
          </Card>
        )}
        {teams
          .filter((team) => !team.isHidden)
          .map((team) => {
            const members = others.filter(
              (p) => p.mainTeamId === team.id || p.extraTeamIds.includes(team.id),
            );
            if (members.length === 0) return null;
            return (
              <Card key={team.id} className="p-0">
                <h2 className="border-b border-line px-4 py-3 text-lg font-semibold">
                  {team.name}
                </h2>
                <ul className="divide-y divide-line">
                  {members.map((p) =>
                    row(p, p.leadTeamIds.includes(team.id) ? t("lead") : undefined),
                  )}
                </ul>
              </Card>
            );
          })}
      </div>
    </>
  );
}
