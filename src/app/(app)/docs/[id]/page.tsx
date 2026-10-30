import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { DocPage } from "@/components/docs/doc-page";
import { canEditDoc } from "@/lib/docs";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";
import { loadDoc } from "@/server/docs";

export async function generateMetadata({ params }: PageProps<"/docs/[id]">): Promise<Metadata> {
  const { id } = await params;
  const data = await loadDoc(id);
  return { title: data?.doc.title ?? (await getTranslations("docs"))("title") };
}

export default async function DocRoute({ params }: PageProps<"/docs/[id]">) {
  const { id } = await params;
  const me = await getCurrentEmployee();
  const t = await getTranslations("docs");
  const [data, { teams, people }] = await Promise.all([loadDoc(id), loadDirectory()]);
  if (!data) notFound();
  const place =
    data.doc.teamId === null
      ? t("companyWide")
      : (teams.find((x) => x.id === data.doc.teamId)?.name ?? "—");
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <p className="text-sm">
        <Link href="/docs" className="text-ink underline">
          {t("allPages")}
        </Link>
      </p>
      <DocPage
        key={`${data.doc.id}-${data.doc.version}`}
        doc={data.doc}
        versions={data.versions}
        comments={data.comments}
        canEdit={canEditDoc(me, data.doc.teamId)}
        place={place}
        names={Object.fromEntries(people.map((p) => [p.id, p.name]))}
      />
    </div>
  );
}
