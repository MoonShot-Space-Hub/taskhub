import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { StorageLimit } from "@/components/storage-limit";
import { Card } from "@/components/ui/card";
import { humanSize } from "@/lib/chat-files";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";
import { loadStorageUsage } from "@/server/storage-usage";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("storage"))("title") };
}

/** Space usage (Super Admin): total vs plan, by kind (chat / notes / SOPs) and by person. */
export default async function StoragePage() {
  const me = await getCurrentEmployee();
  const usage = await loadStorageUsage(me);
  if (!usage) notFound();
  const t = await getTranslations("storage");
  const tc = await getTranslations("common");
  const { people } = await loadDirectory();
  const nameOf = (id: string | null) =>
    id ? (people.find((p) => p.id === id)?.name ?? t("unknown")) : t("unknown");

  const total = usage.rows.reduce((n, r) => n + r.bytes, 0);
  const files = usage.rows.reduce((n, r) => n + r.files, 0);
  const limitBytes = usage.limitGb * 1024 ** 3;
  const percent = Math.min(100, (total / limitBytes) * 100);
  const byKind = (["chat", "notes", "sops", "trainings"] as const).map((kind) => {
    const rows = usage.rows.filter((r) => r.kind === kind);
    return {
      kind,
      bytes: rows.reduce((n, r) => n + r.bytes, 0),
      files: rows.reduce((n, r) => n + r.files, 0),
    };
  });
  const byPerson = [
    ...usage.rows
      .reduce((map, r) => {
        const key = r.employeeId ?? "";
        const cur = map.get(key) ?? { id: r.employeeId, bytes: 0, files: 0, chat: 0, notes: 0 };
        cur.bytes += r.bytes;
        cur.files += r.files;
        if (r.kind === "chat") cur.chat += r.bytes;
        if (r.kind === "notes") cur.notes += r.bytes;
        map.set(key, cur);
        return map;
      }, new Map<string, { id: string | null; bytes: number; files: number; chat: number; notes: number }>())
      .values(),
  ].sort((a, b) => b.bytes - a.bytes);

  return (
    <>
      <Link
        data-back-link
        href="/admin"
        className="mb-2 inline-flex min-h-11 items-center gap-2 text-muted"
      >
        <ArrowLeft className="size-5" aria-hidden /> {tc("back")}
      </Link>
      <PageHeader page="adminStorage" title={t("title")} subtitle={t("intro")} className="mb-4" />

      <div className="flex flex-col gap-4">
        <Card className="flex flex-col gap-3">
          <p className="text-3xl font-bold tabular-nums">
            {humanSize(total)}{" "}
            <span className="text-base font-semibold text-muted">
              {t("ofLimit", { limit: `${usage.limitGb} GB` })}
            </span>
          </p>
          <div className="h-3 overflow-hidden rounded-full bg-sunken" aria-hidden>
            <div
              className={
                percent > 80
                  ? "h-full bg-red"
                  : percent > 60
                    ? "h-full bg-haldi"
                    : "h-full bg-green"
              }
              style={{ width: `${Math.max(percent, 0.5)}%` }}
            />
          </div>
          <p className="text-sm text-muted">
            {t("summary", { percent: percent.toFixed(percent < 1 ? 2 : 0), files })}
          </p>
          <StorageLimit current={usage.limitGb} />
        </Card>

        <Card className="p-0">
          <h2 className="border-b border-line px-4 py-3 text-lg font-bold">{t("byKind")}</h2>
          <ul className="divide-y divide-line">
            {byKind.map((k) => (
              <li key={k.kind} className="flex items-center gap-3 px-4 py-3">
                <span className="flex-1 font-semibold">{t(`kinds.${k.kind}`)}</span>
                <span className="text-sm text-muted">{t("files", { count: k.files })}</span>
                <span className="w-24 text-right font-bold tabular-nums">{humanSize(k.bytes)}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-0">
          <h2 className="border-b border-line px-4 py-3 text-lg font-bold">{t("byPerson")}</h2>
          {byPerson.length === 0 ? (
            <p className="px-4 py-6 text-center text-muted">{t("nothing")}</p>
          ) : (
            <ul className="divide-y divide-line">
              {byPerson.map((p) => (
                <li
                  key={p.id ?? "none"}
                  className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-3"
                >
                  <span className="min-w-0 flex-1 truncate font-semibold">{nameOf(p.id)}</span>
                  <span className="text-xs text-muted">
                    {t("split", { chat: humanSize(p.chat), notes: humanSize(p.notes) })}
                  </span>
                  <span className="w-24 text-right font-bold tabular-nums">
                    {humanSize(p.bytes)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
