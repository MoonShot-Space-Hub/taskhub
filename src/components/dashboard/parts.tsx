import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { ProjectCountCell } from "@/components/dashboard/project-count-cell";
import { TeamProjectsCell } from "@/components/dashboard/team-projects-cell";
import { Card } from "@/components/ui/card";
import { seedColorIndex } from "@/lib/color-seed";
import { cn } from "@/lib/utils";

/** A number tile. Tapping it opens the matching filtered task list. */
export function Tile({
  label,
  value,
  href,
  tone,
  sub,
}: {
  label: string;
  value: number | string;
  href: string;
  tone?: "haldi" | "red" | "green";
  sub?: string;
}) {
  const color =
    tone === "red"
      ? "text-red"
      : tone === "haldi"
        ? "text-haldi"
        : tone === "green"
          ? "text-green"
          : "";
  // Soft pastel tile background per kind (Royal Navy theme, owner, 2026-12-10) — reuses
  // the Tasks Board's own Overdue/Done pastels; "haldi" (due today) gets the board's
  // "in progress" blue, matching the owner's own spec for this tile exactly. Set via
  // the "glass" utility's own --glass-bg variable (an inline style, not a bg-* class,
  // since glass sets the full "background" shorthand — a plain utility class of equal
  // specificity could lose to it depending on stylesheet order; overriding the
  // variable it already reads can't).
  const glassBg =
    tone === "red"
      ? "var(--status-bg-overdue)"
      : tone === "haldi"
        ? "var(--status-bg-progress)"
        : tone === "green"
          ? "var(--status-bg-done)"
          : undefined;
  return (
    <Link
      href={href}
      style={glassBg ? ({ "--glass-bg": glassBg } as CSSProperties) : undefined}
      className="glass flex min-h-24 flex-col justify-between gap-1 rounded-2xl border border-line p-3 transition hover:-translate-y-0.5 hover:shadow-md lg:p-4"
    >
      <span className="text-sm leading-tight text-muted">{label}</span>
      <span className={cn("text-3xl font-bold tabular-nums lg:text-4xl", color)}>{value}</span>
      {sub && <span className="text-xs text-muted">{sub}</span>}
    </Link>
  );
}

export function Section({
  title,
  action,
  children,
  className,
  style,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <Card className={cn("p-0", className)} style={style}>
      <div className="flex min-h-12 items-center justify-between gap-3 border-b border-line px-4 py-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {action}
      </div>
      <div>{children}</div>
    </Card>
  );
}

/** A bar for open / overdue so a person's load is visible at a glance (with numbers). */
export function LoadBar({ open, overdue, max }: { open: number; overdue: number; max: number }) {
  const width = (n: number) => `${max === 0 ? 0 : Math.round((n / max) * 100)}%`;
  return (
    <span className="flex h-2.5 w-full overflow-hidden rounded-full bg-sunken" aria-hidden>
      <span className="h-full bg-red" style={{ width: width(overdue) }} />
      <span className="h-full bg-ink" style={{ width: width(open - overdue) }} />
    </span>
  );
}

/** One project, as much as the Manager's "All teams" count pop-ups show — a name
 * and its status, nothing to tap through to. */
export type ProjectSummary = {
  id: string;
  name: string;
  status: "not_started" | "in_progress" | "blocked" | "on_hold" | "done" | "cancelled";
  overdue: boolean;
};

export type TeamRow = {
  id: string;
  slug: string;
  name: string;
  hod: string;
  open: number;
  overdue: number;
  blocked: number;
  doneWeek: number;
  onTime: number | null;
  // Manager-only columns (owner, 2026-11-27 → 2026-11-30): Total / To do / In
  // progress / Total done, all counting the team's own projects.
  total?: number;
  todo?: number;
  inProgress?: number;
  doneTotal?: number;
  // The projects behind those four numbers, so tapping one opens a list naming
  // them (owner, 2026-11-30: "what all things are there... same formula goes
  // for the every team").
  projects?: ProjectSummary[];
};

export function TeamTable({
  rows,
  labels,
  variant = "full",
}: {
  rows: TeamRow[];
  labels: {
    team: string;
    hod: string;
    open: string;
    overdue: string;
    blocked: string;
    doneWeek: string;
    onTime: string;
    noHod: string;
    total?: string;
    todo?: string;
    inProgress?: string;
    doneTotal?: string;
    noProjectsYet?: string;
  };
  /** "manager": Total / To do / In progress / Done / Overdue (each counting the
   * team's own projects), instead of the usual Open/Overdue/Blocked/Done this
   * week/On time (owner, 2026-11-27 → 2026-11-30). */
  variant?: "full" | "manager";
}) {
  return (
    <div className="overflow-x-auto rounded-2xl">
      <table className="w-full min-w-[640px] table-fixed text-left">
        <thead className="bg-[linear-gradient(165deg,var(--status-bg-progress)_0%,var(--status-header-progress)_100%)] text-sm text-muted">
          <tr className="border-b border-line">
            <th className="w-[24%] px-4 py-2 font-medium">{labels.team}</th>
            <th className="w-[20%] px-2 py-2 font-medium">{labels.hod}</th>
            {variant === "manager" ? (
              <>
                <th className="w-[11.2%] px-2 py-2 text-right font-medium">{labels.total}</th>
                <th className="w-[11.2%] px-2 py-2 text-right font-medium">{labels.todo}</th>
                <th className="w-[11.2%] px-2 py-2 text-right font-medium">{labels.inProgress}</th>
                <th className="w-[11.2%] px-2 py-2 text-right font-medium">{labels.doneTotal}</th>
                <th className="w-[11.2%] px-4 py-2 text-right font-medium">{labels.overdue}</th>
              </>
            ) : (
              <>
                <th className="w-[11.2%] px-2 py-2 text-right font-medium">{labels.open}</th>
                <th className="w-[11.2%] px-2 py-2 text-right font-medium">{labels.overdue}</th>
                <th className="w-[11.2%] px-2 py-2 text-right font-medium">{labels.blocked}</th>
                <th className="w-[11.2%] px-2 py-2 text-right font-medium">{labels.doneWeek}</th>
                <th className="w-[11.2%] px-4 py-2 text-right font-medium">{labels.onTime}</th>
              </>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r, i) => (
            <tr
              key={r.id}
              className={cn(
                "transition-colors hover:bg-sunken",
                i % 2 === 1 &&
                  "bg-[color-mix(in_srgb,var(--status-bg-progress)_35%,var(--surface))]",
              )}
            >
              <td className="px-4 py-2">
                {variant === "manager" ? (
                  <TeamProjectsCell
                    teamId={r.id}
                    teamName={r.name}
                    hodLabel={labels.hod}
                    hod={r.hod}
                    noHodLabel={labels.noHod}
                    noProjectsLabel={labels.noProjectsYet ?? ""}
                    projects={r.projects ?? []}
                  />
                ) : (
                  <Link
                    href={`/tasks?view=all&team=${r.slug}`}
                    className="flex items-center gap-2 font-semibold text-ink underline-offset-2 hover:underline"
                  >
                    {/* A small per-team colour dot (owner: make the overall look more
                        catchy) — same deterministic palette as a chat's own avatar
                        colour in Messages, so each team reads as its own distinct row
                        at a glance instead of a column of identical blue links. */}
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: `var(--chat-sender-${seedColorIndex(r.id)})` }}
                      aria-hidden
                    />
                    {r.name}
                  </Link>
                )}
              </td>
              <td className={cn("px-2 py-2", !r.hod && "text-muted")}>{r.hod || labels.noHod}</td>
              {variant === "manager" ? (
                <>
                  <td className="p-0">
                    <ProjectCountCell
                      count={r.total ?? 0}
                      projects={r.projects ?? []}
                      label={labels.total ?? ""}
                      teamName={r.name}
                      bold
                    />
                  </td>
                  <td className="p-0">
                    <ProjectCountCell
                      count={r.todo ?? 0}
                      projects={(r.projects ?? []).filter((p) => p.status === "not_started")}
                      label={labels.todo ?? ""}
                      teamName={r.name}
                    />
                  </td>
                  <td className="p-0">
                    <ProjectCountCell
                      count={r.inProgress ?? 0}
                      projects={(r.projects ?? []).filter(
                        (p) =>
                          p.status !== "not_started" &&
                          p.status !== "done" &&
                          p.status !== "cancelled",
                      )}
                      label={labels.inProgress ?? ""}
                      teamName={r.name}
                    />
                  </td>
                  <td className="p-0">
                    <ProjectCountCell
                      count={r.doneTotal ?? 0}
                      projects={(r.projects ?? []).filter((p) => p.status === "done")}
                      label={labels.doneTotal ?? ""}
                      teamName={r.name}
                    />
                  </td>
                  <td className="p-0">
                    <ProjectCountCell
                      count={r.overdue}
                      projects={(r.projects ?? []).filter((p) => p.overdue)}
                      label={labels.overdue}
                      teamName={r.name}
                      tone="red"
                      className="px-4"
                    />
                  </td>
                </>
              ) : (
                <>
                  <td className="px-2 py-2 text-right tabular-nums">{r.open}</td>
                  <td
                    className={cn(
                      "px-2 py-2 text-right tabular-nums",
                      r.overdue > 0 && "font-bold text-red",
                    )}
                  >
                    {r.overdue}
                  </td>
                  <td
                    className={cn(
                      "px-2 py-2 text-right tabular-nums",
                      r.blocked > 0 && "font-semibold text-haldi",
                    )}
                  >
                    {r.blocked}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">{r.doneWeek}</td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {r.onTime === null ? "—" : `${r.onTime}%`}
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export type PersonRow = {
  id: string;
  name: string;
  sub: string;
  open: number;
  overdue: number;
  doneWeek: number;
};

export function PeopleLoad({
  rows,
  labels,
}: {
  rows: PersonRow[];
  labels: { open: string; overdue: string; doneWeek: string };
}) {
  const max = Math.max(1, ...rows.map((r) => r.open));
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.id}>
          <Link
            href={`/tasks?person=${r.id}`}
            className="grid min-h-14 grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 px-4 py-2 hover:bg-sunken lg:grid-cols-[14rem_1fr_auto]"
          >
            <span className="min-w-0">
              <span className="block truncate font-semibold">{r.name}</span>
              {r.sub && <span className="block truncate text-sm text-muted">{r.sub}</span>}
            </span>
            <span className="col-span-2 row-start-2 lg:col-span-1 lg:row-start-auto">
              <LoadBar open={r.open} overdue={r.overdue} max={max} />
            </span>
            <span className="text-right text-sm whitespace-nowrap tabular-nums lg:col-start-3 lg:row-start-1">
              {r.open} {labels.open}
              {r.overdue > 0 && (
                <span className="font-bold text-red">
                  {" "}
                  · {r.overdue} {labels.overdue}
                </span>
              )}
              <span className="text-muted">
                {" "}
                · {r.doneWeek} {labels.doneWeek}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
