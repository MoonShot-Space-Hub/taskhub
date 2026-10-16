"use client";

import { BellPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { createReminderAction } from "@/app/actions/planner";
import { assignablePeopleAction } from "@/app/(app)/tasks/actions";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Select } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { istDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { isoToIst, istToIso, reminderChips } from "@/lib/when";

export type ReminderOptions = { taskId?: string; employeeId?: string; message?: string };

const REPEATS = ["none", "daily", "weekly"] as const;

/** "Remind me / remind someone": what, who, when, repeat. */
export function ReminderSheet({
  options,
  onClose,
}: {
  options: ReminderOptions;
  onClose: () => void;
}) {
  const t = useTranslations("reminders");
  const te = useTranslations("errors");
  const { meId, names } = useTaskSheet();
  const chips = reminderChips();
  const start = isoToIst(chips.tomorrowMorning);

  const [people, setPeople] = useState<{ id: string; name: string }[] | null>(null);
  const [message, setMessage] = useState(options.message ?? "");
  const [employeeId, setEmployeeId] = useState(options.employeeId ?? meId);
  const [date, setDate] = useState(start.date);
  const [time, setTime] = useState(start.time);
  const [repeat, setRepeat] = useState<(typeof REPEATS)[number]>("none");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let alive = true;
    assignablePeopleAction().then((list) => alive && setPeople(list));
    return () => {
      alive = false;
    };
  }, []);

  const quick = [
    { key: "inOneHour", at: chips.inOneHour },
    { key: "thisEvening", at: chips.thisEvening },
    { key: "tomorrowMorning", at: chips.tomorrowMorning },
  ].filter((c): c is { key: string; at: string } => Boolean(c.at));
  const chosen = istToIso(date, time);

  function pick(at: string) {
    const v = isoToIst(at);
    setDate(v.date);
    setTime(v.time);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await createReminderAction({
        message,
        dueAt: chosen,
        employeeId,
        repeat,
        taskId: options.taskId ?? null,
      });
      if (result.ok) {
        toast.success(t("saved"));
        onClose();
      } else {
        setError(te(`reminder.${result.error}`));
      }
    });
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={t("new")}>
      <form onSubmit={submit} className="flex flex-col gap-5">
        <Field label={t("what")}>
          <Input
            required
            autoFocus
            maxLength={300}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={t("whatPlaceholder")}
          />
        </Field>

        <Field label={t("who")}>
          <Select
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
            disabled={!people}
          >
            {!people && <option value={employeeId}>{names.people[employeeId] ?? "…"}</option>}
            {people?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id === meId ? t("me") : p.name}
              </option>
            ))}
          </Select>
        </Field>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 font-medium">{t("when")}</legend>
          <div className="grid grid-cols-3 gap-2">
            {quick.map((c) => (
              <button
                key={c.key}
                type="button"
                aria-pressed={chosen === c.at}
                onClick={() => pick(c.at)}
                className={cn(
                  "min-h-12 rounded-xl border px-2 text-sm font-semibold",
                  chosen === c.at
                    ? "border-ink bg-ink text-ink-foreground"
                    : "border-line bg-surface hover:bg-sunken",
                )}
              >
                {t(`chips.${c.key}`)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-sm text-muted">
              {t("date")}
              <Input
                type="date"
                required
                min={istDate()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm text-muted">
              {t("time")}
              <Input type="time" required value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 font-medium">{t("repeat")}</legend>
          <div className="grid grid-cols-3 gap-2">
            {REPEATS.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={repeat === r}
                onClick={() => setRepeat(r)}
                className={cn(
                  "min-h-11 rounded-xl border px-2 font-semibold",
                  repeat === r
                    ? "border-ink bg-ink/10 text-ink"
                    : "border-line bg-surface text-muted hover:bg-sunken",
                )}
              >
                {t(`repeats.${r}`)}
              </button>
            ))}
          </div>
        </fieldset>

        {error && <ErrorText>{error}</ErrorText>}
        <Button type="submit" size="lg" block disabled={pending || !message.trim()}>
          <BellPlus />
          {t("save")}
        </Button>
      </form>
    </Sheet>
  );
}
