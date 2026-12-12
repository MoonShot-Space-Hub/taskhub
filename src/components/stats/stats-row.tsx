import { ChevronDown } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

/**
 * One full-width Home row that opens and closes (owner, 2026-12-12: "My Stats complete
 * row and Team Stats complete row, and a drop down — according to the drop down it will
 * get open"). The title and a short summary always show; the filters and numbers show
 * once it is opened. A plain <details>, so it works with a tap, the keyboard and screen
 * readers without any script.
 */
export function StatsRow({
  title,
  summary,
  action,
  defaultOpen = false,
  style,
  children,
}: {
  title: string;
  /** One short line shown even while closed, e.g. "221 leads · 153 pending". */
  summary?: ReactNode;
  /** Filters (range, team, template…), shown at the top once opened. */
  action?: ReactNode;
  defaultOpen?: boolean;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <details
      open={defaultOpen || undefined}
      className="group glass rounded-2xl border border-line shadow-xs"
      style={style}
    >
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3 hover:bg-sunken/60 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-col">
          <span className="text-lg font-semibold">{title}</span>
          {summary && <span className="truncate text-sm text-muted">{summary}</span>}
        </span>
        <ChevronDown
          className="size-5 shrink-0 text-muted transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="border-t border-line">
        {action && <div className="flex flex-wrap items-center gap-2 px-4 pt-3">{action}</div>}
        {children}
      </div>
    </details>
  );
}
