"use client";

import { ArrowLeftRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { switchMyAccessLevelAction } from "@/app/actions/role-grants";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import type { AccessLevel } from "@/lib/permissions";

/**
 * A person with more than one Super-Admin-granted access level can switch between
 * them from Home (owner, 2026-11-25). Their own stored level is always one of the
 * choices, alongside whatever extra ones were granted.
 */
export function RoleSwitchButton({
  levels,
  current,
}: {
  levels: AccessLevel[];
  current: AccessLevel;
}) {
  const t = useTranslations("roleSwitch");
  const tl = useTranslations("levels");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const switchTo = (level: AccessLevel) =>
    startTransition(async () => {
      const result = await switchMyAccessLevelAction(level);
      if (result.ok) {
        toast.success(t("switched", { level: tl(level) }));
        setOpen(false);
        router.refresh();
      } else toast.error(t("error"));
    });

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-surface px-4 font-semibold hover:bg-sunken"
      >
        <ArrowLeftRight className="size-5" aria-hidden /> {t("button")}
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title={t("title")} description={t("subtitle")}>
        <ul className="flex flex-col gap-2">
          {levels.map((level) => (
            <li key={level}>
              <button
                type="button"
                disabled={pending || level === current}
                onClick={() => switchTo(level)}
                className="flex min-h-14 w-full items-center justify-between gap-2 rounded-2xl border border-line px-4 py-2 text-left font-semibold hover:bg-sunken disabled:opacity-60"
              >
                {tl(level)}
                {level === current && (
                  <span className="text-sm font-normal text-muted">{t("current")}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}
