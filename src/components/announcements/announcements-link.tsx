"use client";

import { Megaphone } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** 📢 Opens "All staff – announcements" (company news from the Super Admin and helpers). */
export function AnnouncementsLink({ className }: { className?: string }) {
  const t = useTranslations("announcements");
  return (
    <Link
      href="/announcements"
      aria-label={t("open")}
      title={t("open")}
      className={cn(
        "inline-flex size-12 items-center justify-center rounded-full border border-line bg-surface text-text hover:bg-sunken",
        className,
      )}
    >
      <Megaphone className="size-5" aria-hidden />
    </Link>
  );
}
