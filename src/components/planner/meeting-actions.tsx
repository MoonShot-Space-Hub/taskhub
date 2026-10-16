"use client";

import { Ban, Pin, Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  cancelMeetingAction,
  respondToMeetingAction,
  saveMeetingNotesAction,
} from "@/app/actions/planner";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { cn } from "@/lib/utils";

const ANSWERS = ["yes", "maybe", "no"] as const;

/** Yes / Maybe / No, meeting notes (→ tasks), and Cancel for the organiser. */
export function MeetingActions({
  meetingId,
  myResponse,
  isOrganiser,
  cancelled,
  notes: savedNotes,
}: {
  meetingId: string;
  myResponse: string | null;
  isOrganiser: boolean;
  cancelled: boolean;
  notes: string;
}) {
  const t = useTranslations("meetings");
  const tp = useTranslations("planner");
  const te = useTranslations("errors");
  const { openNewTask } = useTaskSheet();
  const [notes, setNotes] = useState(savedNotes);
  const [answer, setAnswer] = useState(myResponse);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [pending, startTransition] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean }>, done?: string) =>
    startTransition(async () => {
      const result = await fn();
      if (result.ok) {
        if (done) toast.success(done);
      } else toast.error(te("generic"));
    });

  if (cancelled) return null;
  const lines = notes
    .split("\n")
    .map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim())
    .filter(Boolean);

  return (
    <>
      {myResponse !== null && !isOrganiser && (
        <section className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
          <h2 className="font-semibold">{t("areYouComing")}</h2>
          <div className="grid grid-cols-3 gap-2">
            {ANSWERS.map((a) => (
              <button
                key={a}
                type="button"
                aria-pressed={answer === a}
                disabled={pending}
                onClick={() => {
                  setAnswer(a);
                  run(() => respondToMeetingAction(meetingId, a));
                }}
                className={cn(
                  "min-h-12 rounded-xl border px-2 font-semibold",
                  answer === a
                    ? "border-ink bg-ink text-ink-foreground"
                    : "border-line bg-surface hover:bg-sunken",
                )}
              >
                {tp(`response.${a}`)}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
        <h2 className="font-semibold">{t("notes")}</h2>
        <p className="text-sm text-muted">{t("notesHint")}</p>
        <Textarea
          value={notes}
          maxLength={20000}
          rows={6}
          onChange={(e) => setNotes(e.target.value)}
          aria-label={t("notes")}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={pending || notes === savedNotes}
            onClick={() => run(() => saveMeetingNotesAction(meetingId, notes), t("notesSaved"))}
          >
            <Save /> {t("saveNotes")}
          </Button>
        </div>
        {lines.length > 0 && (
          <div className="mt-2 flex flex-col gap-1">
            <p className="text-sm font-semibold">{t("makeTasks")}</p>
            <ul className="flex flex-col">
              {lines.slice(0, 30).map((line, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate">{line}</span>
                  <button
                    type="button"
                    onClick={() => openNewTask({ title: line.slice(0, 300) })}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl px-2 text-sm font-semibold text-ink hover:bg-sunken"
                  >
                    <Pin className="size-4" aria-hidden />
                    {t("makeTask")}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {isOrganiser &&
        (confirmCancel ? (
          <div className="flex flex-col gap-2 rounded-2xl border border-red/40 p-4">
            <p>{t("cancelConfirm")}</p>
            <Button
              variant="danger"
              disabled={pending}
              onClick={() => run(() => cancelMeetingAction(meetingId), t("cancelledToast"))}
            >
              <Ban /> {t("cancelMeeting")}
            </Button>
          </div>
        ) : (
          <Button variant="danger" onClick={() => setConfirmCancel(true)}>
            <Ban /> {t("cancelMeeting")}
          </Button>
        ))}
    </>
  );
}
