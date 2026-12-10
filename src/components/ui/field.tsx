import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

// Premium form controls (owner, 2026-12-10): a soft inset depth + a light blue
// border, with a crisper focus highlight (ring, not just the border colour change
// it already had) — purely visual, same sizing/behaviour as before.
export const inputClass =
  "min-h-12 w-full rounded-xl border border-line bg-surface px-3 text-base text-text placeholder:text-muted shadow-[inset_0_1px_2px_rgba(30,58,138,0.05)] transition-shadow focus-visible:border-ink focus-visible:ring-2 focus-visible:ring-ink/20";

/** A labelled form field. The label is always visible (no placeholder-only fields). */
export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("flex flex-col gap-1.5", className)}>
      <span className="font-medium">{label}</span>
      {children}
      {hint && <span className="text-sm text-muted">{hint}</span>}
    </label>
  );
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(inputClass, className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn(inputClass, "pr-8", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(inputClass, "min-h-24 py-2", className)} {...props} />;
}

export function Checkbox({
  label,
  hint,
  className,
  ...props
}: Omit<ComponentProps<"input">, "type"> & { label: string; hint?: string }) {
  return (
    <label className={cn("flex min-h-11 items-start gap-3 py-1", className)}>
      <input type="checkbox" className="mt-0.5 size-6 shrink-0 accent-[var(--ink)]" {...props} />
      <span className="flex flex-col">
        <span className="font-medium">{label}</span>
        {hint && <span className="text-sm text-muted">{hint}</span>}
      </span>
    </label>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-xl border border-red/40 bg-red/10 px-3 py-2 text-red">
      {children}
    </p>
  );
}
