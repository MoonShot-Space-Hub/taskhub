"use client";

import { ClipboardPlus, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { declineRequestAction } from "@/app/(app)/messages/actions";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";
import { Button } from "@/components/ui/button";
import { ErrorText, Input } from "@/components/ui/field";
import type { TeamRequest } from "@/server/task-queries";

/** Requests from other teams: one tap turns a request into a task. */
export function TeamRequests({ items }: { items: TeamRequest[] }) {
  const t = useTranslations("askTeam");
  const ta = useTranslations("approvals");
  const te = useTranslations("errors");
  const format = useFormatter();
  const { names, openNewTask } = useTaskSheet();
  const [declining, setDeclining] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function decline(id: string) {
    setError(null);
    startTransition(async () => {
      const result = await declineRequestAction(id, note);
      if (result.ok) {
        toast.success(ta("declined"));
        setDeclining(null);
        setNote("");
      } else {
        setError(te(`chat.${result.error}`));
      }
    });
  }

  return (
    <ul className="divide-y divide-line">
      {items.map((r) => (
        <li key={r.id} className="flex flex-col gap-2 px-4 py-3">
          <p className="font-semibold">
            {t("from", {
              name: names.people[r.requestedById] ?? "—",
              team: names.teams[r.teamId] ?? "",
            })}
          </p>
          <p className="[overflow-wrap:anywhere] whitespace-pre-wrap">“{r.message}”</p>
          {r.requestedDueDate && (
            <p className="text-sm text-muted">
              {t("neededBy", {
                date: format.dateTime(new Date(`${r.requestedDueDate}T00:00:00+05:30`), {
                  day: "numeric",
                  month: "short",
                }),
              })}
            </p>
          )}
          {declining === r.id ? (
            <div className="flex flex-col gap-2">
              <Input
                autoFocus
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={ta("declineNote")}
                aria-label={ta("declineNote")}
              />
              <div className="flex gap-2">
                <Button
                  variant="danger"
                  disabled={pending || !note.trim()}
                  onClick={() => decline(r.id)}
                >
                  <X /> {ta("decline")}
                </Button>
                <Button variant="ghost" onClick={() => setDeclining(null)}>
                  ←
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() =>
                  openNewTask({
                    title: r.message.slice(0, 300),
                    dueDate: r.requestedDueDate ?? undefined,
                    from: { kind: "request", id: r.id },
                  })
                }
              >
                <ClipboardPlus /> {t("createTask")}
              </Button>
              <Button variant="secondary" onClick={() => setDeclining(r.id)}>
                <X /> {ta("decline")}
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
