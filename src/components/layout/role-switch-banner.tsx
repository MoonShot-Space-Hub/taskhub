"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { switchMyAccessLevelAction } from "@/app/actions/role-grants";
import { Button } from "@/components/ui/button";
import type { AccessLevel } from "@/lib/permissions";

/**
 * Stays on screen while someone is using MV Connect at a level the Super Admin gave
 * them in addition to their own, so it's never mistaken for a permanent change
 * (owner, 2026-11-25).
 */
export function RoleSwitchBanner({
  currentLevel,
  homeLevel,
}: {
  currentLevel: AccessLevel;
  homeLevel: AccessLevel;
}) {
  const t = useTranslations("roleSwitch");
  const tl = useTranslations("levels");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div className="sticky top-0 z-40 flex flex-wrap items-center justify-between gap-2 bg-haldi/80 px-4 py-2 text-sm font-semibold text-white">
      <span>{t("banner", { level: tl(currentLevel) })}</span>
      <Button
        size="sm"
        variant="secondary"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await switchMyAccessLevelAction(homeLevel);
            if (result.ok) {
              toast.success(t("switched", { level: tl(homeLevel) }));
              router.refresh();
            } else toast.error(t("error"));
          })
        }
      >
        {t("switchBack", { level: tl(homeLevel) })}
      </Button>
    </div>
  );
}
