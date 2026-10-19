"use client";

import { Check, X } from "lucide-react";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { decideSuggestionAction, decideToolAccessAction } from "@/app/(app)/tools/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";

export type PendingRequest = {
  id: string;
  person: string;
  tool: string;
  reason: string;
  requestedAt: string;
};
export type PendingSuggestion = {
  id: string;
  person: string;
  tool: string;
  team: string;
  reason: string;
};

/** AI Automation / Devang: approve with one tap (until taken back) or decline with a note. */
export function AccessRequests({
  requests,
  suggestions,
}: {
  requests: PendingRequest[];
  suggestions: PendingSuggestion[];
}) {
  const t = useTranslations("tools");
  const te = useTranslations("errors");
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const [pending, startTransition] = useTransition();
  const [declining, setDeclining] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    startTransition(async () => {
      const result = await fn();
      if (result.ok) toast.success(done);
      else toast.error(te(`tool.${result.error ?? "generic"}`));
    });

  if (requests.length === 0 && suggestions.length === 0) return null;
  return (
    <ul className="divide-y divide-line">
      {requests.map((r) => (
        <li key={r.id} className="flex flex-col gap-2 px-4 py-3">
          <p>
            <span className="font-semibold">{r.person}</span> {t("wantsAccess")}{" "}
            <span className="font-semibold">{r.tool}</span>
            <span className="text-sm text-muted">
              {" "}
              · {format.relativeTime(new Date(r.requestedAt), now)}
            </span>
          </p>
          {r.reason && <p className="text-sm text-muted">“{r.reason}”</p>}
          {declining === r.id ? (
            <div className="flex flex-wrap gap-2">
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t("declineWhy")}
                aria-label={t("declineWhy")}
              />
              <Button
                variant="danger"
                disabled={pending}
                onClick={() => {
                  run(() => decideToolAccessAction(r.id, false, note), t("declinedToast"));
                  setDeclining(null);
                  setNote("");
                }}
              >
                <X /> {t("decline")}
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                disabled={pending}
                onClick={() =>
                  run(() => decideToolAccessAction(r.id, true, ""), t("approvedToast"))
                }
              >
                <Check /> {t("approve")}
              </Button>
              <Button variant="ghost" onClick={() => setDeclining(r.id)}>
                {t("decline")}
              </Button>
              <span className="text-xs text-muted">{t("approveNote")}</span>
            </div>
          )}
        </li>
      ))}
      {suggestions.map((s) => (
        <li key={s.id} className="flex flex-col gap-2 px-4 py-3">
          <p>
            <span className="font-semibold">{s.person}</span> {t("suggestsTool")}{" "}
            <span className="font-semibold">{s.tool}</span>
            <span className="text-sm text-muted"> · {s.team}</span>
          </p>
          {s.reason && <p className="text-sm text-muted">“{s.reason}”</p>}
          <div className="flex gap-2">
            <Button
              disabled={pending}
              onClick={() => run(() => decideSuggestionAction(s.id, true), t("addedToast"))}
            >
              <Check /> {t("addTool")}
            </Button>
            <Button
              variant="ghost"
              disabled={pending}
              onClick={() => run(() => decideSuggestionAction(s.id, false), t("declinedToast"))}
            >
              {t("decline")}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
