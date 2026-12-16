import type { ReactNode } from "react";
import type { Intent, Status, Temperature } from "./types";

export const TEMP_LABEL: Record<Temperature | "unscored", string> = {
  hot: "Hot",
  warm: "Warm",
  cold: "Cold",
  unscored: "Not chatted yet",
};

const TEMP_ICON: Record<Temperature | "unscored", string> = { hot: "▲", warm: "●", cold: "▼", unscored: "○" };

/** Temperature is always shown as icon + word, never colour alone. */
export function TempBadge({ value }: { value: Temperature | null }) {
  const key = value ?? "unscored";
  return (
    <span className="inline-flex items-center gap-1.5 text-sm whitespace-nowrap">
      <span aria-hidden style={{ color: `var(--${key === "unscored" ? "muted" : key})` }}>
        {TEMP_ICON[key]}
      </span>
      <span>{TEMP_LABEL[key]}</span>
    </span>
  );
}

export const INTENT_LABEL: Record<Intent, string> = {
  sales: "Sales enquiry",
  support: "Support",
  refund: "Refund",
  complaint: "Complaint",
  other: "Other",
};

export function IntentTag({ value }: { value: Intent | null }) {
  if (!value) return <span className="text-muted text-sm">—</span>;
  const flagged = value === "refund" || value === "complaint";
  return (
    <span className={`text-xs rounded-full px-2 py-0.5 border border-line whitespace-nowrap ${flagged ? "text-bad" : "text-ink-2"}`}>
      {flagged ? "! " : ""}
      {INTENT_LABEL[value]}
    </span>
  );
}

export const STATUS_LABEL: Record<Status, string> = {
  new: "New",
  contacted: "Contacted",
  qualified: "Qualified",
  converted: "Converted",
  lost: "Lost",
};

export function StatTile({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="card p-4 min-w-0">
      <div className="text-sm text-ink-2">{label}</div>
      <div className="text-3xl font-semibold mt-1">{value}</div>
      {hint && <div className="text-xs text-muted mt-1">{hint}</div>}
    </div>
  );
}

export function Card({ title, action, children, className = "" }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card p-4 min-w-0 ${className}`}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 mb-3">
          {title && <h2 className="font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <div role="alert" className="card p-3 text-sm border-bad text-bad">
      {error instanceof Error ? error.message : String(error)}
    </div>
  );
}

export const fmt = (n: number | null | undefined) => (n ?? 0).toLocaleString("en-IN");

export function ago(iso: string | null | undefined) {
  if (!iso) return "—";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export const AI_STAGE_LABEL: Record<string, string> = {
  trying_to_pay: "Trying to pay",
  ready_to_buy: "Ready to buy",
  interested: "Interested",
  just_browsing: "Just browsing",
  existing_customer: "Existing customer",
  not_interested: "Not interested",
  spam_or_unrelated: "Spam / unrelated",
};
