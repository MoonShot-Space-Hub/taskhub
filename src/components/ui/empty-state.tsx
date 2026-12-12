import type { LucideIcon } from "lucide-react";

/**
 * A plain line of grey text was the old empty-state everywhere in this app — this is
 * the same lifted-card-with-icon treatment Messages got (owner: wants the overall app
 * "more catchy, more attractive", not just one screen), generalised so any list screen
 * can use it: an icon chip in the app's own --focus accent, a heading, and an optional
 * one-line hint.
 */
export function EmptyState({
  icon: Icon,
  title,
  hint,
}: {
  icon: LucideIcon;
  title: string;
  hint?: string;
}) {
  return (
    <div className="mx-auto flex max-w-sm animate-fade-in flex-col items-center gap-3 rounded-2xl border border-line bg-surface px-6 py-10 text-center shadow-lg">
      <span
        className="flex size-14 items-center justify-center rounded-2xl"
        style={{ backgroundColor: "color-mix(in srgb, var(--surface) 80%, var(--focus) 20%)" }}
        aria-hidden
      >
        <Icon className="size-7" style={{ color: "var(--focus)" }} />
      </span>
      <p className="font-semibold">{title}</p>
      {hint && <p className="text-sm text-muted">{hint}</p>}
    </div>
  );
}
