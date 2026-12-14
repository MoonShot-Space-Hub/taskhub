import {
  Activity,
  ArrowLeft,
  ChevronRight,
  FileUp,
  GraduationCap,
  HardDrive,
  KeyRound,
  Megaphone,
  Users,
  Wrench,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { getCurrentEmployee } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("admin"))("title") };
}

export default async function AdminPage() {
  const t = await getTranslations("admin");
  const tc = await getTranslations("common");
  const items = [
    { href: "/admin/people", icon: <Users />, title: t("people"), hint: t("peopleHint") },
    { href: "/admin/import", icon: <FileUp />, title: t("import"), hint: t("importHint") },
    // The Super Admin account is a pure admin portal, not used day to day, so
    // it gets every remaining administrative screen here in one place rather
    // than scattered across Me — Tools & Credentials included now, and AI
    // access dropped (there's no AI feature left to grant access to) (owner,
    // 2026-11-26: "why there is tools and credentials separate?... remove AI
    // access... bring it out, everything bring it out").
    ...((await getCurrentEmployee()).accessLevel === "SUPER_ADMIN"
      ? [
          {
            href: "/admin/access",
            icon: <KeyRound />,
            title: t("access"),
            hint: t("accessHint"),
          },
          { href: "/admin/usage", icon: <Activity />, title: t("usage"), hint: t("usageHint") },
          {
            href: "/admin/announcements",
            icon: <Megaphone />,
            title: t("announcements"),
            hint: t("announcementsHint"),
          },
          {
            href: "/admin/storage",
            icon: <HardDrive />,
            title: t("storage"),
            hint: t("storageHint"),
          },
          { href: "/tools", icon: <Wrench />, title: t("tools"), hint: t("toolsHint") },
          {
            href: "/trainings/tracker",
            icon: <GraduationCap />,
            title: t("trainingTracker"),
            hint: t("trainingTrackerHint"),
          },
        ]
      : []),
  ];

  return (
    <>
      <Link href="/me" className="mb-2 inline-flex min-h-11 items-center gap-2 text-muted">
        <ArrowLeft className="size-5" aria-hidden /> {tc("back")}
      </Link>
      <PageHeader page="admin" title={t("title")} className="mb-4" />
      <nav className="flex flex-col gap-3">
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="glass flex min-h-16 items-center gap-4 rounded-2xl border border-line px-4 py-3 hover:bg-sunken [&>svg]:size-6"
          >
            {item.icon}
            <span className="flex flex-1 flex-col">
              <span className="font-semibold">{item.title}</span>
              <span className="text-sm text-muted">{item.hint}</span>
            </span>
            <ChevronRight className="text-muted" aria-hidden />
          </Link>
        ))}
      </nav>
      <Card className="mt-4 text-muted">{t("laterHint")}</Card>
    </>
  );
}
