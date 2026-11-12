"use client";

import { Clock, Lock, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { requestAiAccessAction } from "@/app/(app)/assistant/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Textarea } from "@/components/ui/field";
import type { AiAccessKind } from "@/lib/ai-access";

/**
 * Shown instead of an AI screen to people who don't have that AI yet: one tap asks the
 * Super Admin (with an optional reason); then it says "waiting" until they decide.
 */
export function AiAccessRequest({
  kind,
  pending,
  canAsk,
}: {
  kind: AiAccessKind;
  pending: boolean;
  canAsk: boolean;
}) {
  const t = useTranslations("aiAccess");
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [sent, setSent] = useState(pending);
  const [busy, startTransition] = useTransition();

  const ask = () =>
    startTransition(async () => {
      const result = await requestAiAccessAction(kind, reason);
      if (result.ok || result.error === "alreadyAsked") {
        setSent(true);
        toast.success(t("sent"));
      } else if (result.error === "alreadyHas") {
        // Allowed in the meantime: reload so the AI screen opens.
        toast.success(t("youHaveIt"));
        router.refresh();
      } else toast.error(t(`errors.${result.error}`));
    });

  if (sent)
    return (
      <Card className="flex items-start gap-3">
        <Clock className="mt-0.5 size-6 shrink-0 text-haldi" aria-hidden />
        <div className="min-w-0">
          <h2 className="font-semibold">{t("waitingTitle")}</h2>
          <p className="text-muted">{t("waitingBody", { what: t(`kind.${kind}`) })}</p>
        </div>
      </Card>
    );

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <Lock className="mt-0.5 size-6 shrink-0 text-muted" aria-hidden />
        <div className="min-w-0">
          <h2 className="font-semibold">{t("askTitle", { what: t(`kind.${kind}`) })}</h2>
          <p className="text-muted">{t(canAsk ? "askBody" : "notForYou")}</p>
        </div>
      </div>
      {canAsk && (
        <>
          <Field label={t("reason")} hint={t("reasonHint")}>
            <Textarea
              id={`ai-access-reason-${kind}`}
              value={reason}
              maxLength={500}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <Button onClick={ask} disabled={busy} className="self-start">
            <Send aria-hidden /> {t("askButton")}
          </Button>
        </>
      )}
    </Card>
  );
}
