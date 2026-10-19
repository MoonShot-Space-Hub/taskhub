"use client";

import { History, Pause, Play, XCircle } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { type ReactNode, useState, useTransition } from "react";
import { toast } from "sonner";
import { setSubscriptionAction } from "@/app/(app)/tools/actions";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import type { ToolAccount, ToolAccountEvent } from "@/server/tool-queries";

type Status = ToolAccount["subscription"];

const TONE: Record<Status, string> = {
  active: "border-green/50 bg-green/10 text-green",
  paused: "border-haldi/50 bg-haldi/10 text-haldi",
  cancelled: "border-red/50 bg-red/10 text-red",
};

/** "Active" / "Paused" / "Cancelled" — words, not only colour. */
export function SubscriptionBadge({ account }: { account: ToolAccount }) {
  const t = useTranslations("tools");
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold",
        TONE[account.subscription],
      )}
    >
      {t(`subscription.${account.subscription}`)}
    </span>
  );
}

/**
 * Keepers: Pause / Cancel / Start again (with a short reason), and the account's
 * history — who changed what and when, so a tool stopped and restarted keeps its story.
 */
export function SubscriptionPanel({
  account,
  keeper,
  leading = null,
}: {
  account: ToolAccount;
  keeper: boolean;
  /** Shown first in the same row of buttons (e.g. "Show login"). */
  leading?: ReactNode;
}) {
  const t = useTranslations("tools");
  const te = useTranslations("errors");
  const format = useFormatter();
  const { names } = useTaskSheet();
  const [pending, startTransition] = useTransition();
  const [changing, setChanging] = useState<Status | null>(null);
  const [note, setNote] = useState("");
  const [showHistory, setShowHistory] = useState(false);

  const when = (iso: string) =>
    format.dateTime(new Date(iso), { day: "numeric", month: "short", year: "numeric" });
  const dateText = (d: string) =>
    d
      ? format.dateTime(new Date(`${d}T00:00:00+05:30`), {
          day: "numeric",
          month: "short",
          year: "numeric",
        })
      : "—";

  const choices: Status[] =
    account.subscription === "active"
      ? ["paused", "cancelled"]
      : account.subscription === "paused"
        ? ["active", "cancelled"]
        : ["active"];

  function describe(e: ToolAccountEvent) {
    if (e.kind === "created") return t("history.created");
    if (e.kind === "status") {
      return e.newValue === "active"
        ? t("history.startedAgain")
        : t(`history.${e.newValue as "paused" | "cancelled"}`);
    }
    const change = (v: string) => (e.kind === "renewal" ? dateText(v) : v || "—");
    return t(`history.${e.kind}`, { from: change(e.oldValue), to: change(e.newValue) });
  }

  function save(status: Status) {
    startTransition(async () => {
      const result = await setSubscriptionAction(account.id, status, note);
      if (result.ok) {
        toast.success(t(`subscriptionToast.${status}`));
        setChanging(null);
        setNote("");
      } else toast.error(te(`tool.${result.error}`));
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {account.subscriptionChangedAt && account.subscription !== "active" && (
        <p className="text-sm text-muted">
          {t(`since.${account.subscription}`, { date: when(account.subscriptionChangedAt) })}
        </p>
      )}

      <div className="flex flex-wrap gap-1.5">
        {leading}
        {keeper &&
          !changing &&
          choices.map((status) => (
            <Button key={status} variant="secondary" size="sm" onClick={() => setChanging(status)}>
              {status === "active" ? <Play /> : status === "paused" ? <Pause /> : <XCircle />}
              {t(`subscriptionAction.${status}`)}
            </Button>
          ))}
        {account.events.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setShowHistory((v) => !v)}
            aria-expanded={showHistory}
          >
            <History /> {t("historyTitle", { count: account.events.length })}
          </Button>
        )}
      </div>

      {changing && (
        <div className="flex flex-col gap-2 rounded-xl border border-line p-3">
          <Input
            autoFocus
            value={note}
            maxLength={500}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t("subscriptionWhy")}
            aria-label={t("subscriptionWhy")}
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={changing === "cancelled" ? "danger" : "primary"}
              disabled={pending}
              onClick={() => save(changing)}
            >
              {t(`subscriptionAction.${changing}`)}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setChanging(null)}>
              {t("cancel")}
            </Button>
          </div>
        </div>
      )}

      {showHistory && (
        <ol className="flex flex-col gap-1.5 border-l-2 border-line pl-3 text-sm">
          {account.events.map((e) => (
            <li key={e.id}>
              <span className="font-medium">{describe(e)}</span>
              <span className="text-muted">
                {" "}
                · {when(e.createdAt)} ·{" "}
                {e.employeeId ? (names.people[e.employeeId] ?? "—") : t("history.system")}
              </span>
              {e.note && <span className="block text-muted">“{e.note}”</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
