"use client";

import { BellRing, Download, Smartphone, Volume2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { alertSoundOn, playAlertSound, setAlertSoundOn } from "@/lib/alert-sound";
import { usePhoneAlerts } from "@/lib/use-phone-alerts";
import { BlockedAlertsHelp } from "./blocked-alerts-help";

/** Me page: turn phone alerts on/off for this device, and how to put the app on the home screen. */
export function PhoneAlerts({ publicKey }: { publicKey: string }) {
  const t = useTranslations("alerts");
  const { state, installed, ios, installEvent, pending, turnOn, turnOff, test, install } =
    usePhoneAlerts(publicKey);

  return (
    <>
      <Card className="flex flex-col gap-3">
        <CardTitle className="flex items-center gap-2">
          <BellRing className="size-5" aria-hidden />
          {t("phoneAlerts")}
        </CardTitle>
        <p className="text-muted">{t("phoneAlertsHint")}</p>

        {state === "checking" && <p className="text-muted">…</p>}
        {state === "notSetUp" && <p className="text-muted">{t("notSetUp")}</p>}
        {state === "unsupported" && <p className="text-muted">{t("unsupported")}</p>}
        {state === "needsInstall" && <p className="font-medium">{t("iosInstallFirst")}</p>}
        {state === "blocked" && (
          <div className="flex flex-col gap-2">
            <p className="font-medium text-red">{t("blocked")}</p>
            <BlockedAlertsHelp />
          </div>
        )}
        {state === "off" && (
          <Button
            onClick={() =>
              turnOn((ok) => toast[ok ? "success" : "error"](t(ok ? "turnedOn" : "couldNotTurnOn")))
            }
            disabled={pending}
            size="lg"
            block
          >
            <BellRing />
            {t("turnOn")}
          </Button>
        )}
        {state === "on" && (
          <>
            <p className="font-semibold text-green">✓ {t("isOn")}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={() =>
                  test(({ pushed, whatsapp }) => {
                    toast[pushed > 0 ? "success" : "error"](
                      t(pushed > 0 ? "testSent" : "testFailed"),
                    );
                    if (whatsapp !== "skipped") {
                      toast[whatsapp === "sent" ? "success" : "error"](
                        t(whatsapp === "sent" ? "testWhatsAppSent" : "testWhatsAppFailed"),
                      );
                    }
                  })
                }
                disabled={pending}
              >
                {t("sendTest")}
              </Button>
              <Button variant="ghost" onClick={turnOff} disabled={pending}>
                {t("turnOff")}
              </Button>
            </div>
          </>
        )}
        <AlertSound />
      </Card>

      <Card className="flex flex-col gap-3">
        <CardTitle className="flex items-center gap-2">
          <Smartphone className="size-5" aria-hidden />
          {t("installTitle")}
        </CardTitle>
        {installed ? (
          <p className="font-semibold text-green">✓ {t("installed")}</p>
        ) : (
          <>
            <p className="text-muted">{t("installHint")}</p>
            {installEvent && (
              <Button onClick={install} size="lg" block>
                <Download />
                {t("installButton")}
              </Button>
            )}
            <ol className="flex list-decimal flex-col gap-1 pl-5">
              {(ios ? ["ios1", "ios2", "ios3"] : ["android1", "android2", "android3"]).map((k) => (
                <li key={k}>{t(`steps.${k}`)}</li>
              ))}
            </ol>
            {!ios && <p className="text-sm text-muted">{t("steps.computer")}</p>}
          </>
        )}
      </Card>
    </>
  );
}

const noSubscribe = () => () => {};

/** "Alert sound" on/off for this device, plus a button to hear it. */
function AlertSound() {
  const t = useTranslations("alerts");
  const stored = useSyncExternalStore(noSubscribe, alertSoundOn, () => true);
  const [changed, setChanged] = useState<boolean | null>(null);
  const on = changed ?? stored;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          className="size-5 accent-[var(--ink)]"
          checked={on}
          onChange={(e) => {
            setAlertSoundOn(e.target.checked);
            setChanged(e.target.checked);
            if (e.target.checked) playAlertSound({ force: true });
          }}
        />
        <span className="flex flex-col">
          <span className="font-medium">{t("sound")}</span>
          <span className="text-sm text-muted">{t("soundHint")}</span>
        </span>
      </label>
      <Button variant="secondary" onClick={() => playAlertSound({ force: true })}>
        <Volume2 className="size-4" aria-hidden />
        {t("soundPlay")}
      </Button>
    </div>
  );
}
