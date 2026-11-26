import { FolderKanban } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { Project } from "@/server/projects";

/**
 * Home: AI Automation projects at a glance (AI team, Admins, Super Admins) — each open
 * project with done / pending / late sub tasks and a progress bar. Tap opens Projects.
 */
export async function ProjectsCard({
  projects,
  today,
  latestOnly = false,
}: {
  projects: Project[];
  today: string;
  /** Employee / HOD / HR Admin's Home: only the 3 newest projects, not the usual
   * worst-first order (owner, 2026-11-26: "only top 3 latest"). */
  latestOnly?: boolean;
}) {
  const t = await getTranslations("projects");
  const rows = projects
    .filter((p) => p.status !== "done" && p.status !== "cancelled")
    .map((p) => {
      const subs = p.tasks.flatMap((x) => x.subTasks).filter((s) => s.status !== "cancelled");
      const done = subs.filter((s) => s.status === "done").length;
      const late = subs.filter((s) => s.status !== "done" && s.endDate < today).length;
      return {
        id: p.id,
        name: p.name,
        srNo: p.srNo,
        done,
        pending: subs.length - done,
        late,
        total: subs.length,
        createdAt: p.createdAt,
      };
    })
    .sort((a, b) =>
      latestOnly
        ? b.createdAt.localeCompare(a.createdAt)
        : b.late - a.late || b.pending - a.pending,
    );
  const shown = latestOnly ? rows.slice(0, 3) : rows.slice(0, 8);
  const totals = rows.reduce(
    (n, r) => ({ done: n.done + r.done, pending: n.pending + r.pending, late: n.late + r.late }),
    { done: 0, pending: 0, late: 0 },
  );

  return (
    <section className="overflow-hidden rounded-2xl border border-l-[6px] border-line border-l-ink bg-surface">
      <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <h2 className="flex items-center gap-2 font-bold">
          <FolderKanban className="size-5 text-ink" aria-hidden /> {t("homeTitle")}
        </h2>
        <Link
          href="/tasks/projects"
          className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-ink hover:bg-sunken"
        >
          {t("seeAll")}
        </Link>
      </header>
      <ul className="grid grid-cols-3 gap-2 border-b border-line px-4 py-3 text-center">
        <li>
          <p className="text-xl font-bold text-green tabular-nums">{totals.done}</p>
          <p className="text-xs text-muted">{t("homeDone")}</p>
        </li>
        <li>
          <p className="text-xl font-bold tabular-nums">{totals.pending}</p>
          <p className="text-xs text-muted">{t("homePending")}</p>
        </li>
        <li>
          <p className={`text-xl font-bold tabular-nums ${totals.late ? "text-red" : ""}`}>
            {totals.late}
          </p>
          <p className="text-xs text-muted">{t("homeLate")}</p>
        </li>
      </ul>
      {rows.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted">{t("empty")}</p>
      ) : (
        <ul className="divide-y divide-line">
          {shown.map((r) => (
            <li key={r.id}>
              <Link
                href="/tasks/projects"
                className="flex flex-col gap-1 px-4 py-2.5 hover:bg-sunken"
              >
                <span className="flex items-baseline gap-2">
                  <span className="text-xs font-bold text-muted">#{r.srNo}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{r.name}</span>
                  {r.late > 0 && (
                    <span className="shrink-0 text-xs font-bold text-red">
                      {t("lateCount", { count: r.late })}
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-2">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken" aria-hidden>
                    <span
                      className="block h-full rounded-full bg-ink"
                      style={{ width: `${r.total ? Math.round((r.done / r.total) * 100) : 0}%` }}
                    />
                  </span>
                  <span className="shrink-0 text-xs text-muted tabular-nums">
                    {t("donePending", { done: r.done, pending: r.pending })}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
