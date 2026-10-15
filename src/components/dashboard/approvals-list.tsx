"use client";

import { Check, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { decideMoreTimeAction } from "@/app/(app)/tasks/actions";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";
import { Button } from "@/components/ui/button";
import { ErrorText, Input } from "@/components/ui/field";
import type { PendingApproval } from "@/server/task-queries";

/** "Need more time" requests: approve with one tap (moves the date) or decline with a note. */
export function ApprovalsList({ items }: { items: PendingApproval[] }) {
  const t = useTranslations("approvals");
  const te = useTranslations("errors");
  const format = useFormatter();
  const { names, openTask } = useTaskSheet();
  const [declining, setDeclining] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const date = (d: string) =>
    format.dateTime(new Date(`${d}T00:00:00+05:30`), { day: "numeric", month: "short" });

  function decide(id: string, approve: boolean) {
    setError(null);
    startTransition(async () => {
      const result = await decideMoreTimeAction(id, approve, approve ? "" : note);
      if (result.ok) {
        toast.success(approve ? t("approved") : t("declined"));
        setDeclining(null);
        setNote("");
      } else {
        setError(te(`task.${result.error}`));
      }
    });
  }

  if (items.length === 0) return <p className="px-4 py-4 text-muted">{t("empty")}</p>;

  return (
    <ul className="divide-y divide-line">
      {items.map((a) => (
        <li key={a.id} className="flex flex-col gap-2 px-4 py-3">
          <button type="button" onClick={() => openTask(a.taskId)} className="text-left">
            <span className="block font-semibold">
              {t("asks", { name: names.people[a.requestedById] ?? "—" })}
            </span>
            <span className="block text-sm text-muted">
              {a.taskCode} · {a.taskTitle}
            </span>
            <span className="block text-sm font-medium">
              {t("dates", { from: date(a.currentDueDate), to: date(a.requestedDueDate) })}
            </span>
            {a.message && <span className="mt-1 block text-sm italic">“{a.message}”</span>}
          </button>
          {declining === a.id ? (
            <div className="flex flex-col gap-2">
              <Input
                autoFocus
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t("declineNote")}
                aria-label={t("declineNote")}
              />
              <div className="flex gap-2">
                <Button
                  variant="danger"
                  disabled={pending || !note.trim()}
                  onClick={() => decide(a.id, false)}
                >
                  <X /> {t("decline")}
                </Button>
                <Button variant="ghost" onClick={() => setDeclining(null)}>
                  ←
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <Button disabled={pending} onClick={() => decide(a.id, true)}>
                <Check /> {t("approve")}
              </Button>
              <Button variant="secondary" disabled={pending} onClick={() => setDeclining(a.id)}>
                <X /> {t("decline")}
              </Button>
            </div>
          )}
        </li>
      ))}
      {error && (
        <li className="px-4 py-2">
          <ErrorText>{error}</ErrorText>
        </li>
      )}
    </ul>
  );
}
