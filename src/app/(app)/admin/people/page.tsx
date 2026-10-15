import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { canEditPerson, grantableLevels } from "@/lib/permissions";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";
import { PeopleManager } from "./people-manager";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("people"))("title") };
}

export default async function AdminPeoplePage() {
  const me = await getCurrentEmployee();
  const tc = await getTranslations("common");
  const { teams, people } = await loadDirectory();

  return (
    <>
      <Link href="/admin" className="mb-2 inline-flex min-h-11 items-center gap-2 text-muted">
        <ArrowLeft className="size-5" aria-hidden /> {tc("back")}
      </Link>
      <PeopleManager
        meId={me.id}
        teams={teams}
        people={people.map((p) => ({ ...p, editable: canEditPerson(me, p) }))}
        grantable={grantableLevels(me)}
      />
    </>
  );
}
