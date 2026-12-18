import { ArrowLeft, Bell, BellOff, Smartphone } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { getCurrentEmployee } from "@/lib/session";
import { USAGE_FILTERS, type UsageFilter, matchesUsage, usageStatus } from "@/lib/team-usage";
import { loadDirectory } from "@/server/directory";
import { loadTeamUsage } from "@/server/team-usage";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("teamUsage"))("title") };
}

const when = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});
const day = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
});

const STATUS_STYLE = {
  today: "bg-[color-mix(in_srgb,var(--green)_14%,transparent)] text-green",
  week: "bg-sunken text-ink",
  inactive: "bg-[color-mix(in_srgb,var(--haldi)_14%,transparent)] text-haldi",
  never: "bg-[color-mix(in_srgb,var(--red)_12%,transparent)] text-red",
} as const;

/** Super Admin: is everyone using the app? Sign-in, last active, installed app, alerts. */
export default async function TeamUsagePage({ searchParams }: PageProps<"/admin/usage">) {
  const me = await getCurrentEmployee();
  const rows = await loadTeamUsage(me);
  if (!rows) notFound();
  const t = await getTranslations("teamUsage");
  const tc = await getTranslations("common");
  const { show: raw } = await searchParams;
  const show: UsageFilter = USAGE_FILTERS.includes(raw as UsageFilter)
    ? (raw as UsageFilter)
    : "all";
  const { teams } = await loadDirectory();
  const teamName = Object.fromEntries(teams.map((tm) => [tm.id, tm.name]));
  const now = new Date();

  const statusLabel = {
    today: t("activeToday"),
    week: t("thisWeek"),
    inactive: t("notActive"),
    never: t("never"),
  };
  const counts = { today: 0, week: 0, inactive: 0, never: 0 };
  for (const r of rows) counts[usageStatus(r, now)]++;
  const installed = rows.filter((r) => r.appInstalledAt).length;
  const alertsOn = rows.filter((r) => r.alertDevices > 0).length;
  const shown = rows.filter((r) => matchesUsage(r, show, now));
  const fmt = (iso: string | null) => (iso ? when.format(new Date(iso)) : t("neverShort"));

  const tiles = [
    { label: t("activeToday"), value: counts.today },
    { label: t("thisWeek"), value: counts.week },
    { label: t("notActive"), value: counts.inactive },
    { label: t("never"), value: counts.never },
    { label: t("appInstalled"), value: installed },
    { label: t("alertsOn"), value: alertsOn },
  ];

  return (
    <>
      <Link
        data-back-link
        href="/admin"
        className="mb-2 inline-flex min-h-11 items-center gap-2 text-muted"
      >
        <ArrowLeft className="size-5" aria-hidden /> {tc("back")}
      </Link>
      <PageHeader page="adminUsage" title={t("title")} subtitle={t("intro")} className="mb-4" />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {tiles.map((tile) => (
          <Card key={tile.label} className="flex flex-col gap-1">
            <span className="text-2xl font-bold">
              {tile.value}
              <span className="text-base font-normal text-muted"> / {rows.length}</span>
            </span>
            <span className="text-sm text-muted">{tile.label}</span>
          </Card>
        ))}
      </div>

      <nav className="mb-4 flex flex-wrap gap-2" aria-label={t("title")}>
        {USAGE_FILTERS.map((f) => (
          <Link
            key={f}
            href={f === "all" ? "/admin/usage" : `/admin/usage?show=${f}`}
            aria-current={show === f ? "page" : undefined}
            className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium ${
              show === f
                ? "border-ink bg-ink text-ink-foreground"
                : "border-line bg-surface hover:bg-sunken"
            }`}
          >
            {t(`filters.${f}`)}
            <span className="ml-1.5 opacity-75">
              {rows.filter((r) => matchesUsage(r, f, now)).length}
            </span>
          </Link>
        ))}
      </nav>

      {shown.length === 0 ? (
        <Card className="text-muted">{t("none")}</Card>
      ) : (
        <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          {shown.map((r) => {
            const status = usageStatus(r, now);
            return (
              <li key={r.id}>
                <Card className="flex h-full flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{r.name}</p>
                      <p className="truncate text-sm text-muted">{teamName[r.teamId] ?? ""}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLE[status]}`}
                    >
                      {statusLabel[status]}
                    </span>
                  </div>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                    <dt className="text-muted">{t("lastSignIn")}</dt>
                    <dd>{fmt(r.lastSignInAt)}</dd>
                    <dt className="text-muted">{t("lastActive")}</dt>
                    <dd>{fmt(r.lastSeenAt)}</dd>
                    <dt className="text-muted">{t("app")}</dt>
                    <dd className="flex items-center gap-1.5">
                      <Smartphone className="size-4 text-muted" aria-hidden />
                      {r.appInstalledAt
                        ? t("installedOn", { date: day.format(new Date(r.appInstalledAt)) })
                        : t("notInstalled")}
                    </dd>
                    <dt className="text-muted">{t("alerts")}</dt>
                    <dd className="flex items-center gap-1.5">
                      {r.alertDevices > 0 ? (
                        <Bell className="size-4 text-green" aria-hidden />
                      ) : (
                        <BellOff className="size-4 text-muted" aria-hidden />
                      )}
                      {r.alertDevices > 0
                        ? t("alertsDevices", { count: r.alertDevices })
                        : t("alertsOff")}
                    </dd>
                  </dl>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-4 text-sm text-muted">{t("appNote")}</p>
    </>
  );
}
