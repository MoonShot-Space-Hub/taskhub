"use client";

import { Check, Plus, Undo2, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  decideAiAccessAction,
  grantAiAccessAction,
  revokeAiAccessAction,
} from "@/app/(app)/admin/ai/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Select } from "@/components/ui/field";
import { AI_ACCESS_KINDS, type AiAccessKind } from "@/lib/ai-access";

type Row = {
  id: string;
  employeeId: string;
  name: string;
  kind: AiAccessKind;
  status: "pending" | "approved";
  reason: string;
  requestedAt: string;
};

/** Super Admin: decide requests, take AI back, or give it to someone directly. */
export function AiAccessAdmin({
  rows,
  candidates,
}: {
  rows: Row[];
  candidates: { id: string; name: string }[];
}) {
  const t = useTranslations("aiAccess");
  const format = useFormatter();
  const [busy, startTransition] = useTransition();
  const [person, setPerson] = useState(candidates[0]?.id ?? "");
  const [kind, setKind] = useState<AiAccessKind>("ai");

  const run = (action: () => Promise<{ ok: boolean; error?: string }>, okText: string) =>
    startTransition(async () => {
      const result = await action();
      if (result.ok) toast.success(okText);
      else toast.error(t(`errors.${result.error ?? "generic"}`));
    });

  const pending = rows.filter((r) => r.status === "pending");
  const granted = rows.filter((r) => r.status === "approved");

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="ai-requests" className="flex flex-col gap-2">
        <h2 id="ai-requests" className="text-lg font-semibold">
          {t("requests")} ({pending.length})
        </h2>
        {pending.length === 0 && <Card className="text-muted">{t("noRequests")}</Card>}
        {pending.map((r) => (
          <Card key={r.id} className="flex flex-col gap-3">
            <div className="min-w-0">
              <p className="font-semibold [overflow-wrap:anywhere]">
                {r.name} · {t(`kind.${r.kind}`)}
              </p>
              <p className="text-sm text-muted">
                {format.dateTime(new Date(r.requestedAt), {
                  day: "numeric",
                  month: "short",
                  timeZone: "Asia/Kolkata",
                })}
              </p>
              {r.reason && <p className="mt-1 [overflow-wrap:anywhere]">“{r.reason}”</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={busy}
                onClick={() => run(() => decideAiAccessAction(r.id, true, ""), t("approved"))}
              >
                <Check aria-hidden /> {t("approve")}
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => run(() => decideAiAccessAction(r.id, false, ""), t("declined"))}
              >
                <X aria-hidden /> {t("decline")}
              </Button>
            </div>
          </Card>
        ))}
      </section>

      <section aria-labelledby="ai-granted" className="flex flex-col gap-2">
        <h2 id="ai-granted" className="text-lg font-semibold">
          {t("whoHas")} ({granted.length})
        </h2>
        <p className="text-sm text-muted">{t("alwaysHave")}</p>
        {granted.map((r) => (
          <Card key={r.id} className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">
              {r.name} · {t(`kind.${r.kind}`)}
            </p>
            <Button
              variant="danger"
              size="sm"
              disabled={busy}
              onClick={() => run(() => revokeAiAccessAction(r.id), t("revoked"))}
            >
              <Undo2 aria-hidden /> {t("revoke")}
            </Button>
          </Card>
        ))}
      </section>

      {candidates.length > 0 && (
        <Card className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">{t("give")}</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t("person")}>
              <Select
                id="ai-give-person"
                value={person}
                onChange={(e) => setPerson(e.target.value)}
              >
                {candidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("what")}>
              <Select
                id="ai-give-kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as AiAccessKind)}
              >
                {AI_ACCESS_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(`kind.${k}`)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Button
            className="self-start"
            disabled={busy || !person}
            onClick={() => run(() => grantAiAccessAction(person, kind), t("approved"))}
          >
            <Plus aria-hidden /> {t("giveButton")}
          </Button>
        </Card>
      )}
    </div>
  );
}
