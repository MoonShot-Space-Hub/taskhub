"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { InstallIcon } from "@/components/layout/nav-icons";
import { Button } from "@/components/ui/button";
import { CenterPopup } from "@/components/ui/center-popup";
import { promptInstall, useInstallApp } from "@/lib/use-install-app";

type Browser = "edge" | "chrome" | "safari" | "other";

function whichBrowser(): Browser {
  const ua = navigator.userAgent;
  if (/Edg\//.test(ua)) return "edge";
  if (/Chrome\//.test(ua) && !/OPR\//.test(ua)) return "chrome";
  if (/Safari\//.test(ua) && !/Chrome|Chromium|Android/.test(ua)) return "safari";
  return "other";
}

/**
 * "Install app" at the bottom of the computer side menu (owner, 2026-12-16: "a simple
 * button which will do all the work so people can just download the app and thats it").
 * One click opens Chrome / Edge's own "Install MV Connect?" window; after that the app
 * has its own window, a desktop / Start menu / taskbar icon, and still updates itself
 * from the website. Where the browser can't do that in one click (Safari, Firefox, or
 * Chrome before it is ready), the same click shows short steps instead. Hidden for good
 * once the app is installed, and never shown inside the installed app itself.
 */
export function InstallAppButton({ compact = false }: { compact?: boolean }) {
  const t = useTranslations("installApp");
  const { ready, installed, canPrompt } = useInstallApp();
  const [stepsFor, setStepsFor] = useState<Browser | null>(null);

  if (!ready || installed) return null;

  async function onClick() {
    if (canPrompt) {
      const outcome = await promptInstall();
      if (outcome === "accepted") toast.success(t("done"));
      if (outcome !== "unavailable") return;
    }
    setStepsFor(whichBrowser());
  }

  return (
    <>
      <Button
        onClick={onClick}
        block={!compact}
        size={compact ? "icon" : "default"}
        aria-label={compact ? t("button") : undefined}
        title={compact ? t("button") : t("hint")}
      >
        <InstallIcon aria-hidden />
        {!compact && t("button")}
      </Button>
      <CenterPopup
        open={stepsFor !== null}
        onOpenChange={(open) => !open && setStepsFor(null)}
        title={t("stepsTitle")}
      >
        {stepsFor && (
          <div className="flex flex-col gap-3">
            <ol className="flex list-decimal flex-col gap-2 pl-5">
              {(["1", "2", "3"] as const).map((n) => (
                <li key={n}>{t(`steps.${stepsFor}${n}`)}</li>
              ))}
            </ol>
            <p className="text-sm text-muted">{t("after")}</p>
          </div>
        )}
      </CenterPopup>
    </>
  );
}
