import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The page's round pick-one button (same look as the old department buttons). */
export function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 font-semibold whitespace-nowrap",
        on ? "border-ink bg-ink text-ink-foreground" : "border-line bg-surface hover:bg-sunken",
      )}
    >
      {children}
    </button>
  );
}
