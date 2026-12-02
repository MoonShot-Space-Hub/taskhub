"use client";

import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/**
 * Something failed while showing a screen (a weak phone signal during a save, a
 * database hiccup). Before this, the whole app turned into a blank "Application error"
 * page with no way back except closing it. Now the side menu and bottom buttons stay,
 * and "Try again" loads the screen again.
 */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("errors");
  const tc = useTranslations("common");
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div role="alert" className="flex flex-col items-center gap-4 py-16 text-center">
      <p className="text-lg font-semibold">{t("generic")}</p>
      <Button onClick={() => retry()}>
        <RefreshCw aria-hidden />
        {tc("tryAgain")}
      </Button>
    </div>
  );
}
