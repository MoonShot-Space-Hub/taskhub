import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { canEditPerson, canGrantRoles, canRenameTeams, grantableLevels } from "@/lib/permissions";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory, loadPeopleNotes, loadPeoplePhones } from "@/server/directory";
import { loadAllRoleGrants } from "@/server/role-grants";
import { PeopleManager } from "./people-manager";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("people"))("title") };
}

export default async function AdminPeoplePage() {
  const me = await getCurrentEmployee();
  const tc = await getTranslations("common");
  const grantRoles = canGrantRoles(me);
  const [{ teams, people }, notes, phones, roleGrants] = await Promise.all([
    loadDirectory(),
    loadPeopleNotes(me),
    loadPeoplePhones(me),
    grantRoles ? loadAllRoleGrants() : Promise.resolve({}),
  ]);

  return (
    <>
      <Link
        data-back-link
        href="/admin"
        className="mb-2 inline-flex min-h-11 items-center gap-2 text-muted"
      >
        <ArrowLeft className="size-5" aria-hidden /> {tc("back")}
      </Link>
      <PeopleManager
        meId={me.id}
        teams={teams}
        people={people.map((p) => ({
          ...p,
          notes: notes[p.id] ?? "",
          phone: phones[p.id] ?? "",
          editable: canEditPerson(me, p),
        }))}
        grantable={grantableLevels(me)}
        canGrantRoles={grantRoles}
        roleGrants={roleGrants}
        canRenameTeams={canRenameTeams(me)}
      />
    </>
  );
}
