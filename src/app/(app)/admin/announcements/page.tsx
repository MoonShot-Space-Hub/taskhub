import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PostersAdmin } from "@/components/announcements/posters-admin";
import { getCurrentEmployee } from "@/lib/session";
import { loadPosters } from "@/server/announcements";
import { loadDirectory } from "@/server/directory";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("announcements"))("adminTitle") };
}

/** Super Admin: who may post in "MV announcements". */
export default async function AnnouncementPostersPage() {
  const me = await getCurrentEmployee();
  const posters = await loadPosters(me);
  if (!posters) notFound();
  const t = await getTranslations("announcements");
  const tc = await getTranslations("common");
  const { people } = await loadDirectory();
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? "—";
  const picked = new Set(posters.map((p) => p.employeeId));
  const candidates = people
    .filter(
      (p) =>
        p.active &&
        !p.isHidden &&
        p.accessLevel !== "SUPER_ADMIN" &&
        p.accessLevel !== "SYSTEM" &&
        !picked.has(p.id),
    )
    .map((p) => ({ id: p.id, name: p.name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="flex w-full flex-col lg:max-w-4xl">
      <Link
        data-back-link
        href="/admin"
        className="mb-2 inline-flex min-h-11 items-center gap-2 text-muted"
      >
        <ArrowLeft className="size-5" aria-hidden /> {tc("back")}
      </Link>
      <PageHeader
        page="adminAnnouncements"
        title={t("adminTitle")}
        subtitle={t("adminIntro")}
        className="mb-4"
      />
      <PostersAdmin
        key={candidates.map((c) => c.id).join()}
        posters={posters.map((p) => ({ id: p.id, name: nameOf(p.employeeId) }))}
        candidates={candidates}
      />
    </div>
  );
}
