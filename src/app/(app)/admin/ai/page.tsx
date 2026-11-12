import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AiAccessAdmin } from "@/components/ai/ai-access-admin";
import { hasAiByLevel } from "@/lib/ai-access";
import { getCurrentEmployee } from "@/lib/session";
import { loadAiAccessAdmin } from "@/server/ai-access";
import { loadDirectory } from "@/server/directory";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("aiAccess"))("adminTitle") };
}

/** Super Admin: who may use AI — requests to decide, people who have it, give it directly. */
export default async function AiAccessPage() {
  const me = await getCurrentEmployee();
  const rows = await loadAiAccessAdmin(me);
  if (!rows) notFound();
  const t = await getTranslations("aiAccess");
  const tc = await getTranslations("common");
  const { people } = await loadDirectory();
  const nameOf = Object.fromEntries(people.map((p) => [p.id, p.name]));
  const candidates = people
    .filter(
      (p) =>
        p.active &&
        !p.isHidden &&
        p.accessLevel !== "SYSTEM" &&
        !hasAiByLevel({ accessLevel: p.accessLevel, active: true }),
    )
    .map((p) => ({ id: p.id, name: p.name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <Link href="/admin" className="mb-2 inline-flex min-h-11 items-center gap-2 text-muted">
        <ArrowLeft className="size-5" aria-hidden /> {tc("back")}
      </Link>
      <h1 className="text-2xl font-bold">{t("adminTitle")}</h1>
      <p className="mt-1 mb-4 text-muted">{t("adminIntro")}</p>
      <AiAccessAdmin
        rows={rows.map((r) => ({ ...r, name: nameOf[r.employeeId] ?? t("someone") }))}
        candidates={candidates}
      />
    </>
  );
}
