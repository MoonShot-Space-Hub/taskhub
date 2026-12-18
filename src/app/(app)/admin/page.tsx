import {
  Activity,
  ArrowLeft,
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
import { LinkTile } from "@/components/ui/link-tile";
import type { PageKey } from "@/lib/page-theme";
import { getCurrentEmployee } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("admin"))("title") };
}

export default async function AdminPage() {
  const t = await getTranslations("admin");
  const tc = await getTranslations("common");
  const items: {
    href: string;
    icon: React.ReactNode;
    title: string;
    hint: string;
    page: PageKey;
  }[] = [
    {
      href: "/admin/people",
      page: "adminPeople" as const,
      icon: <Users />,
      title: t("people"),
      hint: t("peopleHint"),
    },
    {
      href: "/admin/import",
      page: "adminImport" as const,
      icon: <FileUp />,
      title: t("import"),
      hint: t("importHint"),
    },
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
            page: "adminAccess" as const,
            icon: <KeyRound />,
            title: t("access"),
            hint: t("accessHint"),
          },
          {
            href: "/admin/usage",
            page: "adminUsage" as const,
            icon: <Activity />,
            title: t("usage"),
            hint: t("usageHint"),
          },
          {
            href: "/admin/announcements",
            page: "adminAnnouncements" as const,
            icon: <Megaphone />,
            title: t("announcements"),
            hint: t("announcementsHint"),
          },
          {
            href: "/admin/storage",
            page: "adminStorage" as const,
            icon: <HardDrive />,
            title: t("storage"),
            hint: t("storageHint"),
          },
          {
            href: "/tools",
            page: "tools" as const,
            icon: <Wrench />,
            title: t("tools"),
            hint: t("toolsHint"),
          },
          {
            href: "/trainings/tracker",
            page: "adminTrainings" as const,
            icon: <GraduationCap />,
            title: t("trainingTracker"),
            hint: t("trainingTrackerHint"),
          },
        ]
      : []),
  ];

  return (
    <>
      <Link
        data-back-link
        href="/me"
        className="mb-2 inline-flex min-h-11 items-center gap-2 text-muted"
      >
        <ArrowLeft className="size-5" aria-hidden /> {tc("back")}
      </Link>
      <PageHeader page="admin" title={t("title")} subtitle={t("subtitle")} className="mb-4" />
      {/* Two columns on computers so the list fills the width (owner, 2026-12-16). */}
      <nav className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {items.map((item) => (
          <LinkTile key={item.href} {...item} />
        ))}
      </nav>
    </>
  );
}
