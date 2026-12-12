import type { CSSProperties, ReactNode } from "react";
import { ClayIcon } from "@/components/ui/clay-icon";
import { PAGE_COLORS, type PageKey } from "@/lib/page-theme";
import { cn } from "@/lib/utils";

/**
 * Every tab's title block — a banner card (owner, 2026-12-12, "Option B") in the
 * page's own colour (`PAGE_COLORS`), with that page's 3D clay icon, the title, a
 * one-line description, optional live numbers ("Open 7", "Overdue 2") and the page's
 * own buttons on the right. Buttons inside keep the app's usual colours.
 */
export type HeaderStat = {
  label: string;
  value: number | string;
  /** Red number (e.g. overdue) — the label still says what it is, so colour is never the only signal. */
  alert?: boolean;
};

export function PageHeader({
  page,
  title,
  subtitle,
  stats,
  actions,
  className,
}: {
  page: PageKey;
  title: ReactNode;
  subtitle?: ReactNode;
  stats?: HeaderStat[];
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header
      style={{ "--page": PAGE_COLORS[page] } as CSSProperties}
      className={cn(
        "relative flex flex-wrap items-center gap-x-4 gap-y-3 overflow-hidden rounded-2xl border px-4 py-3 lg:px-5",
        "border-[color-mix(in_srgb,var(--page)_24%,transparent)]",
        "bg-[linear-gradient(120deg,color-mix(in_srgb,var(--page)_16%,var(--surface))_0%,color-mix(in_srgb,var(--page)_8%,var(--surface))_60%,color-mix(in_srgb,var(--page)_12%,var(--surface))_100%)]",
        "shadow-[0_4px_16px_color-mix(in_srgb,var(--page)_12%,transparent)]",
        className,
      )}
    >
      {/* A soft glow in the top-right corner — decorative only. */}
      <span
        aria-hidden
        className="pointer-events-none absolute -top-16 -right-10 size-48 rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--page)_24%,transparent)_0%,transparent_70%)]"
      />
      <div className="relative flex min-w-0 flex-1 basis-80 items-center gap-3">
        <ClayIcon page={page} className="-my-1 h-16 w-14 shrink-0" />
        <div className="min-w-0">
          <h1 className="text-2xl leading-tight font-bold break-words text-[color-mix(in_srgb,var(--page)_var(--tint-text),var(--text))] lg:text-[1.7rem]">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-0.5 text-sm text-[color-mix(in_srgb,var(--page)_var(--tint-sub),var(--text))]">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {stats && stats.length > 0 && (
        <ul className="relative flex flex-wrap gap-2">
          {stats.map((s) => (
            <li
              key={s.label}
              className="flex items-baseline gap-1.5 rounded-xl border border-[color-mix(in_srgb,var(--page)_16%,transparent)] bg-surface px-3 py-1.5 text-sm text-muted"
            >
              {s.label}
              <span
                className={cn(
                  "text-base font-bold tabular-nums",
                  s.alert
                    ? "text-red"
                    : "text-[color-mix(in_srgb,var(--page)_var(--tint-text),var(--text))]",
                )}
              >
                {s.value}
              </span>
            </li>
          ))}
        </ul>
      )}
      {actions && <div className="relative flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
