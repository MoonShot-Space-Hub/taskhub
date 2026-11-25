"use client";

import { ArrowLeftRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { startImpersonationAction } from "@/app/actions/impersonation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import type { SwitchCandidate } from "@/server/impersonation";

/** The owner's own order: Employee → HOD → Manager → HR Admin → Admin. */
const LEVEL_BUCKETS = ["employee", "hod", "manager", "hrAdmin", "admin"] as const;
type LevelBucket = (typeof LEVEL_BUCKETS)[number];

function bucketOf(c: SwitchCandidate): LevelBucket {
  if (c.accessLevel === "FOUNDER") return "admin";
  if (c.accessLevel === "MANAGER") return "manager";
  if (c.accessLevel === "ADMIN") return "hrAdmin";
  return c.isHod ? "hod" : "employee";
}

/** Super Admin: switch to view/act as someone else, fully, until switching back. */
export function SwitchAccount({
  candidates,
  onDone,
}: {
  candidates: SwitchCandidate[];
  onDone?: () => void;
}) {
  const t = useTranslations("impersonation");
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [levels, setLevels] = useState<Set<LevelBucket>>(new Set());
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const toggleLevel = (level: LevelBucket) =>
    setLevels((prev) => {
      const next = new Set(prev);
      if (next.has(level)) next.delete(level);
      else next.add(level);
      return next;
    });

  const matches = candidates
    .filter((c) => c.name.toLowerCase().includes(search.trim().toLowerCase()))
    .filter((c) => levels.size === 0 || levels.has(bucketOf(c)))
    .slice(0, 30);
  const confirming = candidates.find((c) => c.id === confirmId) ?? null;

  if (confirming) {
    return (
      <div className="flex flex-col gap-3 rounded-2xl border border-haldi/40 bg-haldi/10 p-4">
        <p>{t("confirm", { name: confirming.name })}</p>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await startImpersonationAction(confirming.id);
                if (result.ok) {
                  toast.success(t("switched", { name: confirming.name }));
                  onDone?.();
                  router.push("/");
                  router.refresh();
                } else {
                  toast.error(t(`errors.${result.error ?? "generic"}`));
                  setConfirmId(null);
                }
              })
            }
          >
            <ArrowLeftRight aria-hidden /> {t("switchButton")}
          </Button>
          <Button variant="ghost" onClick={() => setConfirmId(null)}>
            {t("cancel")}
          </Button>
        </div>
      </div>
    );
  }

  const showList = search.trim() || levels.size > 0;

  return (
    <div className="flex flex-col gap-2">
      <Input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={t("searchPeople")}
        aria-label={t("searchPeople")}
      />
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("filterByLevel")}>
        {LEVEL_BUCKETS.map((level) => (
          <button
            key={level}
            type="button"
            aria-pressed={levels.has(level)}
            onClick={() => toggleLevel(level)}
            className={cn(
              "min-h-9 rounded-full border px-3 text-sm font-semibold",
              levels.has(level)
                ? "border-ink bg-ink text-ink-foreground"
                : "border-line bg-surface text-text hover:bg-sunken",
            )}
          >
            {t(`level.${level}`)}
          </button>
        ))}
      </div>
      {showList && (
        <ul className="max-h-72 overflow-y-auto rounded-2xl border border-line">
          {matches.length === 0 && <li className="px-4 py-3 text-muted">{t("nobodyFound")}</li>}
          {matches.map((c) => (
            <li key={c.id} className="border-b border-line last:border-0">
              <button
                type="button"
                onClick={() => setConfirmId(c.id)}
                className="flex min-h-14 w-full items-center justify-between gap-2 px-4 py-2 text-left hover:bg-sunken"
              >
                <span className="font-medium">{c.name}</span>
                <span className="text-sm text-muted">
                  {c.team} · {t(`level.${bucketOf(c)}`)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
