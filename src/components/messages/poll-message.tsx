"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { PollData } from "@/server/message-queries";

/** A poll's options under its question (the message's own body), like WhatsApp. */
export function PollMessage({
  poll,
  onVote,
}: {
  poll: PollData;
  onVote: (optionId: string) => void;
}) {
  const t = useTranslations("messages");
  const totalVotes = poll.options.reduce((sum, o) => sum + o.votes, 0);

  return (
    <div className="clear-both mt-1.5 flex w-56 flex-col gap-1.5 sm:w-64">
      <p className="text-[11px] font-semibold opacity-70">
        {poll.multiple ? t("pollMultipleTag") : t("pollSingleTag")}
      </p>
      {poll.options.map((o) => {
        const pct = totalVotes > 0 ? Math.round((o.votes / totalVotes) * 100) : 0;
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => onVote(o.id)}
            aria-pressed={o.mine}
            className={cn(
              "relative overflow-hidden rounded-lg border px-2.5 py-1.5 text-left text-sm",
              o.mine ? "border-wa-green" : "border-black/10 dark:border-white/15",
            )}
          >
            <span
              className="absolute inset-y-0 left-0 bg-wa-green/15"
              style={{ width: `${pct}%` }}
              aria-hidden
            />
            <span className="relative flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5">
                {o.mine && <Check className="size-3.5 shrink-0 text-wa-green" aria-hidden />}
                <span className="truncate">{o.text}</span>
              </span>
              {totalVotes > 0 && <span className="shrink-0 text-xs opacity-70">{pct}%</span>}
            </span>
          </button>
        );
      })}
      <p className="text-[11px] opacity-70">{t("pollVoterCount", { count: poll.totalVoters })}</p>
    </div>
  );
}
