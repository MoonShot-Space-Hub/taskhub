import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { PAGE_COLORS, type PageKey } from "@/lib/page-theme";
import { cn } from "@/lib/utils";

/**
 * One shortcut card — an icon in its page's own colour, a title and a short hint —
 * for the Me and Admin screens (owner, 2026-12-16: "improve me page… and admin page",
 * "lot of empty place"). Laid out by the caller in a 2–3 column grid so a list of
 * shortcuts fills the width instead of one long column.
 */
export function LinkTile({
  href,
  icon,
  title,
  hint,
  page,
}: {
  href: string;
  icon: ReactNode;
  title: string;
  hint: string;
  /** Which page colour the icon takes (PAGE_COLORS). */
  page: PageKey;
}) {
  return (
    <Link
      href={href}
      style={{ "--tile": PAGE_COLORS[page] } as CSSProperties}
      className={cn(
        "group glass flex min-h-16 items-center gap-3 rounded-2xl border border-line px-3 py-3 transition-colors",
        "hover:border-[color-mix(in_srgb,var(--tile)_45%,var(--line))] hover:bg-[color-mix(in_srgb,var(--tile)_6%,var(--surface))]",
      )}
    >
      <span
        className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--tile)_14%,var(--surface))] text-[color-mix(in_srgb,var(--tile),var(--tint-mix)_var(--tint-lift))] [&>svg]:size-5"
        aria-hidden
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-semibold">{title}</span>
        <span className="text-sm leading-snug text-muted">{hint}</span>
      </span>
      <ChevronRight
        className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5"
        aria-hidden
      />
    </Link>
  );
}
