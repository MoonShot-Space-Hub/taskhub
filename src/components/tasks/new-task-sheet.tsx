"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { acceptRequestAction, makeTaskFromMessageAction } from "@/app/(app)/messages/actions";
import { assignablePeopleAction, createTaskAction } from "@/app/(app)/tasks/actions";
import { projectTaskChoicesAction, saveSubTaskAction } from "@/app/(app)/tasks/projects/actions";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { useWorkCalendar } from "@/components/work-calendar-provider";
import { dueDateChips } from "@/lib/dates";
import { workingDueChips } from "@/lib/workdays";
import { PRIORITIES, type Priority } from "@/lib/tasks/model";
import { REPEATS, type Repeat } from "@/lib/tasks/repeat";
import { cn } from "@/lib/utils";
import { SmartFillBox } from "./smart-fill";
import { useTaskSheet, type NewTaskOptions } from "./task-sheet-provider";

/** Golden rule 2: What · Who · By when. Priority optional (Medium). */
export function NewTaskSheet({
  options,
  onClose,
}: {
  options: NewTaskOptions;
  onClose: () => void;
}) {
  const t = useTranslations("taskNew");
  const tp = useTranslations("priority");
  const tr = useTranslations("repeat");
  const te = useTranslations("errors");
  const { meId, names, aiReady } = useTaskSheet();
  const calendar = useWorkCalendar();
  const chips = workingDueChips(dueDateChips().today, calendar);

  const [people, setPeople] = useState<{ id: string; name: string; teamId: string }[] | null>(null);
  const [title, setTitle] = useState(options.title ?? "");
  const [ownerId, setOwnerId] = useState(options.ownerId ?? meId);
  const [dueDate, setDueDate] = useState(
    options.dueDate && options.dueDate >= chips.today ? options.dueDate : chips.today,
  );
  const [priority, setPriority] = useState<Priority>("medium");
  const [details, setDetails] = useState("");
  const [repeat, setRepeat] = useState<Repeat>("none");
  // Optional: "Part of a project?" → the task becomes a sub task of that project task.
  const [projectTasks, setProjectTasks] = useState<{ id: string; label: string; team: string }[]>(
    [],
  );
  const [projectTaskId, setProjectTaskId] = useState("");
  const [startDate, setStartDate] = useState(chips.today);
  const tpr = useTranslations("projects");
  const plainTask = !options.from;
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let alive = true;
    assignablePeopleAction().then((list) => alive && setPeople(list));
    if (plainTask) {
      projectTaskChoicesAction().then((list) => alive && setProjectTasks(list));
    }
    return () => {
      alive = false;
    };
  }, [plainTask]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      if (projectTaskId) {
        const saved = await saveSubTaskAction({
          id: null,
          projectTaskId,
          title,
          ownerId,
          startDate: startDate > dueDate ? dueDate : startDate,
          endDate: dueDate,
          status: "not_started",
          repeat,
        });
        if (saved.ok) {
          toast.success(t("createdInProject"));
          onClose();
        } else {
          setError(tpr(`errors.${saved.error}`));
        }
        return;
      }
      const fields = { title, ownerId, dueDate, priority, details, repeat };
      const result =
        options.from?.kind === "request"
          ? await acceptRequestAction(options.from.id, fields)
          : options.from?.kind === "message"
            ? await makeTaskFromMessageAction(options.from.id, fields)
            : await createTaskAction(fields);
      if (result.ok) {
        toast.success(t("created", { code: result.code ?? "" }));
        onClose();
      } else {
        setError(te(`task.${result.error}`));
      }
    });
  }

  const dateChips = [
    { label: t("today"), value: chips.today },
    { label: t("tomorrow"), value: chips.tomorrow },
    { label: t("inAWeek"), value: chips.inAWeek },
  ];

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()} title={t("title")}>
      <form onSubmit={submit} className="flex flex-col gap-5">
        {aiReady && !options.from && (
          <SmartFillBox
            onFill={(fill) => {
              setTitle(fill.title);
              if (fill.ownerId) setOwnerId(fill.ownerId);
              if (fill.dueDate) setDueDate(fill.dueDate);
              setPriority(fill.priority);
            }}
          />
        )}
        <Field label={t("what")}>
          <Input
            required
            autoFocus
            maxLength={300}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t("whatPlaceholder")}
          />
        </Field>

        <Field label={t("who")}>
          <Select value={ownerId} onChange={(e) => setOwnerId(e.target.value)} disabled={!people}>
            {!people && <option value={ownerId}>{names.people[ownerId] ?? "…"}</option>}
            {people?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id === meId
                  ? `${t("me")} (${p.name})`
                  : `${p.name} · ${names.teams[p.teamId] ?? ""}`}
              </option>
            ))}
          </Select>
        </Field>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 font-medium">{t("byWhen")}</legend>
          <div className="grid grid-cols-3 gap-2">
            {dateChips.map((chip) => (
              <button
                key={chip.value}
                type="button"
                aria-pressed={dueDate === chip.value}
                onClick={() => setDueDate(chip.value)}
                className={cn(
                  "min-h-12 rounded-xl border px-2 font-semibold",
                  dueDate === chip.value
                    ? "border-ink bg-ink text-ink-foreground"
                    : "border-line bg-surface hover:bg-sunken",
                )}
              >
                {chip.label}
              </button>
            ))}
          </div>
          <label className="flex flex-col gap-1 text-sm text-muted">
            {t("pickDate")}
            <Input
              type="date"
              required
              min={chips.today}
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </label>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 font-medium">{t("priority")}</legend>
          <div className="grid grid-cols-3 gap-2">
            {PRIORITIES.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={priority === p}
                onClick={() => setPriority(p)}
                className={cn(
                  "min-h-11 rounded-xl border px-2 font-semibold",
                  priority === p
                    ? "border-ink bg-ink/10 text-ink"
                    : "border-line bg-surface text-muted hover:bg-sunken",
                )}
              >
                {tp(p)}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 font-medium">{t("repeat")}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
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
                {tr(r)}
              </button>
            ))}
          </div>
          {repeat !== "none" && <p className="text-sm text-muted">{t("repeatHint")}</p>}
        </fieldset>

        {projectTasks.length > 0 && (
          <details className="rounded-xl border border-line px-3" open={Boolean(projectTaskId)}>
            <summary className="flex min-h-11 cursor-pointer items-center font-medium">
              {t("partOfProject")}
            </summary>
            <div className="flex flex-col gap-3 pb-3">
              <Field label={t("projectTask")}>
                <Select value={projectTaskId} onChange={(e) => setProjectTaskId(e.target.value)}>
                  <option value="">{t("noProject")}</option>
                  {projectTasks.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                      {p.team ? ` · ${p.team}` : ""}
                    </option>
                  ))}
                </Select>
              </Field>
              {projectTaskId && (
                <Field label={t("startDate")}>
                  <Input
                    type="date"
                    required
                    max={dueDate}
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </Field>
              )}
              <p className="text-sm text-muted">{t("projectHint")}</p>
            </div>
          </details>
        )}

        <Field label={t("details")}>
          <Textarea value={details} maxLength={5000} onChange={(e) => setDetails(e.target.value)} />
        </Field>

        {error && <ErrorText>{error}</ErrorText>}
        <Button type="submit" size="lg" block disabled={pending || !title.trim()}>
          <Plus />
          {pending ? t("creating") : t("create")}
        </Button>
      </form>
    </Sheet>
  );
}
