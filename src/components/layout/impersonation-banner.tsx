"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { endImpersonationAction } from "@/app/actions/impersonation";
import { Button } from "@/components/ui/button";

/**
 * Stays on screen everywhere while a Super Admin is switched to view/act as someone
 * else, so it's never mistaken for being actually signed in as them (owner, 2026-11-24).
 */
export function ImpersonationBanner({
  actingAsName,
  superAdminName,
}: {
  actingAsName: string;
  superAdminName: string;
}) {
  const t = useTranslations("impersonation");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div className="sticky top-0 z-40 flex flex-wrap items-center justify-between gap-2 bg-haldi px-4 py-2 text-sm font-semibold text-white">
      <span>{t("banner", { superAdmin: superAdminName, name: actingAsName })}</span>
      <Button
        size="sm"
        variant="secondary"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await endImpersonationAction();
            if (result.ok) {
              toast.success(t("exited"));
              router.push("/");
              router.refresh();
            } else toast.error(t("error"));
          })
        }
      >
        <LogOut aria-hidden /> {t("exit")}
      </Button>
    </div>
  );
}
