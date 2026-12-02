"use client";

import { Ban, BellPlus, CheckCheck, Clock, Hand, Pause, Play, RotateCcw, Send } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  addCommentAction,
  addStepAction,
  askMoreTimeAction,
  assignablePeopleAction,
  changeStatusAction,
  editTaskAction,
  loadTaskSheetAction,
  removeStepAction,
  setStepDoneAction,
  type TaskSheetData,
} from "@/app/(app)/tasks/actions";
import { Stamp } from "@/components/stamp";
import { Button } from "@/components/ui/button";
import { ErrorText, Input, Select, Textarea } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { addDays, istDate } from "@/lib/dates";
import { activityTimeline } from "@/lib/tasks/activity";
import { PRIORITIES, isOverdue, type Priority } from "@/lib/tasks/model";
import { REPEATS, type Repeat } from "@/lib/tasks/repeat";
import { cn } from "@/lib/utils";
import { useTaskSheet } from "./task-sheet-provider";
import { TaskFiles } from "./task-files";
import { TaskLabelsWatch } from "./task-labels-watch";
import { TaskSteps } from "./task-steps";

type Panel = null | "blocked" | "moreTime" | "edit" | "cancel";

/** Task details with only the actions this person is allowed to use. */
/** History lines that read as one sentence ("added a label: Reel"). */
const TASK_EVENTS = new Set(["label_added", "label_removed", "file_added", "file_removed"]);

export function TaskSheet({ taskId, onClose }: { taskId: string; onClose: () => void }) {
  const t = useTranslations("taskSheet");
  const te = useTranslations("errors");
  const tp = useTranslations("priority");
  const tr = useTranslations("repeat");
  const format = useFormatter();
  const { names, openReminder, meId } = useTaskSheet();
  const [data, setData] = useState<TaskSheetData | null | undefined>(undefined);
  const [panel, setPanel] = useState<Panel>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const reload = useCallback(() => {
    // Offline: say so instead of showing "Loading…" forever.
    loadTaskSheetAction(taskId)
      .then(setData)
      .catch(() => setError(te("generic")));
  }, [taskId, te]);
  useEffect(reload, [reload]);

  const today = istDate();
  /**
   * Runs a change. `instant` shows the result at once (stamp, tick); if saving fails
   * the panel reloads the real state and says why.
   */
  const run = (
    fn: () => Promise<{ ok: boolean; error?: string }>,
    success?: string,
    instant?: (d: TaskSheetData) => TaskSheetData,
  ) => {
    setError(null);
    if (instant) setData((d) => (d ? instant(d) : d));
    startTransition(async () => {
      const result = await fn();
      if (result.ok) {
        if (success) toast.success(success);
        setPanel(null);
        reload();
      } else {
        if (instant) reload();
        setError(te(`task.${result.error ?? "generic"}`));
      }
    });
  };

  const date = (d: string) =>
    format.dateTime(new Date(`${d}T00:00:00+05:30`), {
      day: "numeric",
      month: "short",
      weekday: "short",
    });
  const when = (iso: string) =>
    format.dateTime(new Date(iso), {
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    });
  const person = (id: string | null) => (id ? (names.people[id] ?? "—") : "—");

  if (data === undefined || data === null) {
    return (
      <Sheet
        open
        onOpenChange={(open) => !open && onClose()}
        title={data === null ? t("notFound") : t("loading")}
      >
        <p className="py-6 text-center text-muted">
          {data === null ? t("notFound") : (error ?? t("loading"))}
        </p>
      </Sheet>
    );
  }

  const { task, can } = data;
  const open = !["done", "cancelled"].includes(task.status);
  const late = isOverdue(task, today);

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={task.title} description={task.code}>
      <div className="flex flex-col gap-5">
        <div className="flex items-start justify-between gap-3">
          <Stamp status={task.status} className="text-sm" />
          {task.priority === "high" && (
            <span className="rounded-full border border-red/50 px-2 py-0.5 text-sm font-semibold text-red">
              {tp("high")}
            </span>
          )}
        </div>

        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          <dt className="text-muted">{t("doneBy")}</dt>
          <dd className="font-medium">{person(task.ownerId)}</dd>
          <dt className="text-muted">{t("givenBy")}</dt>
          <dd className="font-medium">{person(task.createdById)}</dd>
          <dt className="text-muted">{t("byWhen")}</dt>
          <dd className={cn("font-medium", late && "text-red")}>{date(task.dueDate)}</dd>
          <dt className="text-muted">{t("team")}</dt>
          <dd className="font-medium">{names.teams[task.teamId] ?? "—"}</dd>
          {task.repeat !== "none" && (
            <>
              <dt className="text-muted">{t("repeats")}</dt>
              <dd className="font-medium">🔁 {tr(task.repeat)}</dd>
            </>
          )}
          {task.status === "blocked" && task.blocker && (
            <>
              <dt className="text-muted">{t("blockedBecause")}</dt>
              <dd className="font-medium text-red">{task.blocker}</dd>
            </>
          )}
        </dl>

        <TaskLabelsWatch
          taskId={task.id}
          labelIds={data.labelIds}
          allLabels={data.allLabels}
          watcherIds={data.watcherIds}
          meId={meId}
          names={names.people}
          canLabel={can.update}
          canMakeLabels={can.makeLabels}
          canWatch={can.comment}
          onChanged={reload}
        />

        {task.details && (
          <div>
            <h3 className="mb-1 font-semibold">{t("details")}</h3>
            <p className="[overflow-wrap:anywhere] whitespace-pre-wrap">{task.details}</p>
          </div>
        )}

        <TaskSteps
          steps={data.steps}
          canEdit={can.update && open}
          pending={pending}
          onAdd={(body) => run(() => addStepAction(task.id, body))}
          onToggle={(id, isDone) =>
            run(
              () => setStepDoneAction(id, isDone),
              undefined,
              (d) => ({
                ...d,
                steps: d.steps.map((st) => (st.id === id ? { ...st, done: isDone } : st)),
              }),
            )
          }
          onRemove={(id) => run(() => removeStepAction(id))}
        />

        {data.pendingMoreTime && (
          <p className="rounded-xl border border-haldi/50 bg-haldi/10 px-3 py-2 text-haldi">
            {t("pending", { date: date(data.pendingMoreTime.requestedDueDate) })}
          </p>
        )}

        {/* Actions */}
        <div className="grid grid-cols-2 gap-2">
          {can.update && open && task.status !== "in_progress" && task.status !== "blocked" && (
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() =>
                run(
                  () => changeStatusAction(task.id, "start"),
                  undefined,
                  (d) => withStatus(d, "in_progress"),
                )
              }
            >
              <Play /> {t("start")}
            </Button>
          )}
          {can.update && open && (
            <Button
              disabled={pending}
              onClick={() =>
                run(
                  () => changeStatusAction(task.id, "done"),
                  undefined,
                  (d) => withStatus(d, "done"),
                )
              }
            >
              <CheckCheck /> {t("markDone")}
            </Button>
          )}
          {can.update && open && task.status !== "blocked" && (
            <Button variant="secondary" disabled={pending} onClick={() => setPanel("blocked")}>
              <Hand /> {t("blocked")}
            </Button>
          )}
          {can.askMoreTime && open && !data.pendingMoreTime && (
            <Button variant="secondary" disabled={pending} onClick={() => setPanel("moreTime")}>
              <Clock /> {t("moreTime")}
            </Button>
          )}
          {can.update && !open && (
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() =>
                run(
                  () => changeStatusAction(task.id, "reopen"),
                  undefined,
                  (d) => withStatus(d, "in_progress"),
                )
              }
            >
              <RotateCcw /> {t("reopen")}
            </Button>
          )}
          {can.manage && open && (
            <Button variant="secondary" disabled={pending} onClick={() => setPanel("edit")}>
              {t("changeDate")}
            </Button>
          )}
          {can.manage && open && task.status !== "on_hold" && (
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() =>
                run(
                  () => changeStatusAction(task.id, "hold"),
                  undefined,
                  (d) => withStatus(d, "on_hold"),
                )
              }
            >
              <Pause /> {t("hold")}
            </Button>
          )}
          {open && (
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() =>
                openReminder({ taskId: task.id, employeeId: task.ownerId, message: task.title })
              }
            >
              <BellPlus /> {t("remind")}
            </Button>
          )}
          {can.manage && open && (
            <Button variant="danger" disabled={pending} onClick={() => setPanel("cancel")}>
              <Ban /> {t("cancelTask")}
            </Button>
          )}
        </div>

        {panel === "blocked" && (
          <BlockedPanel
            pending={pending}
            onSave={(text) =>
              run(
                () => changeStatusAction(task.id, "blocked", text),
                undefined,
                (d) => withStatus(d, "blocked", text),
              )
            }
          />
        )}
        {panel === "moreTime" && (
          <MoreTimePanel
            min={addDays(task.dueDate < today ? today : task.dueDate, 1)}
            pending={pending}
            onSave={(d, reason) =>
              run(() => askMoreTimeAction(task.id, d, reason), t("requestSent"))
            }
          />
        )}
        {panel === "edit" && (
          <EditPanel
            dueDate={task.dueDate}
            startDate={task.startDate ?? ""}
            priority={task.priority}
            ownerId={task.ownerId}
            repeat={task.repeat}
            pending={pending}
            onSave={(input) => run(() => editTaskAction(task.id, input), t("saved"))}
          />
        )}
        {panel === "cancel" && (
          <div className="flex flex-col gap-3 rounded-xl border border-red/40 p-3">
            <p>{t("cancelConfirm")}</p>
            <Button
              variant="danger"
              disabled={pending}
              onClick={() => run(() => changeStatusAction(task.id, "cancel"))}
            >
              <Ban /> {t("cancelTask")}
            </Button>
          </div>
        )}
        {error && <ErrorText>{error}</ErrorText>}

        <TaskFiles
          taskId={task.id}
          files={data.files}
          canAdd={can.comment}
          canRemove={(f) => f.addedBy === meId || can.manage}
          onChanged={reload}
        />

        {/* Activity: comments, changes and files in one timeline, oldest first. */}
        <section>
          <h3 className="mb-2 font-semibold">{t("activity")}</h3>
          <ul className="flex flex-col gap-2">
            {activityTimeline(data.comments, data.history).map((item) =>
              item.kind === "comment" ? (
                <li key={`c${item.id}`} className="rounded-xl bg-sunken px-3 py-2">
                  <p className="text-sm text-muted">
                    <span className="font-semibold text-text">{person(item.authorId)}</span> ·{" "}
                    {when(item.createdAt)}
                  </p>
                  <p className="[overflow-wrap:anywhere] whitespace-pre-wrap">{item.body}</p>
                </li>
              ) : (
                <li key={`h${item.id}`} className="border-l-2 border-line pl-3 text-sm">
                  <span className="font-semibold">
                    {item.actorLabel === "Manual" ? t("manual") : person(item.actorId)}
                  </span>{" "}
                  {item.field === "created"
                    ? t("created")
                    : TASK_EVENTS.has(item.field)
                      ? t(`events.${item.field}` as "events.label_added", {
                          name: item.newValue ?? "",
                        })
                      : item.field.startsWith("step_")
                        ? t(`stepHistory.${item.field.slice(5)}` as "stepHistory.added", {
                            step: item.newValue ?? "",
                          })
                        : t("changed", { field: t(`fields.${item.field}` as "fields.title") })}
                  {item.field !== "created" &&
                    item.field !== "details" &&
                    !TASK_EVENTS.has(item.field) &&
                    !item.field.startsWith("step_") && (
                      <span className="text-muted">
                        {": "}
                        {historyValue(item.field, item.oldValue)} →{" "}
                        {historyValue(item.field, item.newValue)}
                      </span>
                    )}
                  <span className="text-muted"> · {when(item.createdAt)}</span>
                </li>
              ),
            )}
          </ul>
          {data.comments.length === 0 && (
            <p className="mt-2 text-sm text-muted">{t("noComments")}</p>
          )}
          <CommentBox
            pending={pending}
            onSend={(body) => run(() => addCommentAction(task.id, body))}
          />
        </section>
      </div>
    </Sheet>
  );

  function historyValue(field: string, value: string | null) {
    if (value === null || value === "") return "—";
    if (field === "owner_id" || field === "team_id")
      return field === "owner_id" ? person(value) : (names.teams[value] ?? "—");
    if (field === "due_date" || field === "start_date") return date(value);
    if (field === "priority") return tp(value as Priority);
    if (field === "repeat") return tr(value as Repeat);
    return value;
  }
}

/** The task as it will look after a status change (shown before the server answers). */
function withStatus(
  d: TaskSheetData,
  status: TaskSheetData["task"]["status"],
  blocker = "",
): TaskSheetData {
  return { ...d, task: { ...d.task, status, blocker: status === "blocked" ? blocker : "" } };
}

function BlockedPanel({ pending, onSave }: { pending: boolean; onSave: (text: string) => void }) {
  const t = useTranslations("taskSheet");
  const [text, setText] = useState("");
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line p-3">
      <label className="font-medium" htmlFor="blocker">
        {t("blockerQuestion")}
      </label>
      <Textarea id="blocker" autoFocus value={text} onChange={(e) => setText(e.target.value)} />
      <Button disabled={pending || !text.trim()} onClick={() => onSave(text)}>
        {t("save")}
      </Button>
    </div>
  );
}

function MoreTimePanel({
  min,
  pending,
  onSave,
}: {
  min: string;
  pending: boolean;
  onSave: (date: string, reason: string) => void;
}) {
  const t = useTranslations("taskSheet");
  const [date, setDate] = useState(min);
  const [reason, setReason] = useState("");
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line p-3">
      <label className="flex flex-col gap-1 font-medium">
        {t("newDate")}
        <Input type="date" min={min} value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1 font-medium">
        {t("reason")}
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <Button disabled={pending || !reason.trim() || !date} onClick={() => onSave(date, reason)}>
        <Send /> {t("send")}
      </Button>
    </div>
  );
}

function EditPanel({
  dueDate,
  startDate,
  priority,
  ownerId,
  repeat,
  pending,
  onSave,
}: {
  dueDate: string;
  startDate: string;
  priority: Priority;
  ownerId: string;
  repeat: Repeat;
  pending: boolean;
  onSave: (input: {
    dueDate: string;
    startDate: string;
    priority: Priority;
    ownerId: string;
    repeat: Repeat;
  }) => void;
}) {
  const t = useTranslations("taskSheet");
  const tp = useTranslations("priority");
  const tr = useTranslations("repeat");
  const { names } = useTaskSheet();
  const [form, setForm] = useState({ dueDate, startDate, priority, ownerId, repeat });
  const [people, setPeople] = useState<{ id: string; name: string }[] | null>(null);
  useEffect(() => {
    assignablePeopleAction().then(setPeople);
  }, []);

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line p-3">
      <label className="flex flex-col gap-1 font-medium">
        {t("startDate")}
        <Input
          type="date"
          max={form.dueDate}
          value={form.startDate}
          onChange={(e) => setForm({ ...form, startDate: e.target.value })}
        />
        <span className="text-sm font-normal text-muted">{t("startDateHint")}</span>
      </label>
      <label className="flex flex-col gap-1 font-medium">
        {t("changeDate")}
        <Input
          type="date"
          min={istDate()}
          value={form.dueDate}
          onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1 font-medium">
        {t("giveTo")}
        <Select
          value={form.ownerId}
          onChange={(e) => setForm({ ...form, ownerId: e.target.value })}
        >
          {!people?.some((p) => p.id === ownerId) && (
            <option value={ownerId}>{names.people[ownerId] ?? "—"}</option>
          )}
          {people?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </label>
      <label className="flex flex-col gap-1 font-medium">
        {t("changePriority")}
        <Select
          value={form.priority}
          onChange={(e) => setForm({ ...form, priority: e.target.value as Priority })}
        >
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {tp(p)}
            </option>
          ))}
        </Select>
      </label>
      <label className="flex flex-col gap-1 font-medium">
        {t("repeats")}
        <Select
          value={form.repeat}
          onChange={(e) => setForm({ ...form, repeat: e.target.value as Repeat })}
        >
          {REPEATS.map((r) => (
            <option key={r} value={r}>
              {tr(r)}
            </option>
          ))}
        </Select>
      </label>
      <Button disabled={pending} onClick={() => onSave(form)}>
        {t("save")}
      </Button>
    </div>
  );
}

function CommentBox({ pending, onSend }: { pending: boolean; onSend: (body: string) => void }) {
  const t = useTranslations("taskSheet");
  const [body, setBody] = useState("");
  return (
    <form
      className="mt-3 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!body.trim()) return;
        onSend(body);
        setBody("");
      }}
    >
      <Input
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={t("commentPlaceholder")}
        aria-label={t("commentPlaceholder")}
      />
      <Button type="submit" size="icon" disabled={pending || !body.trim()} aria-label={t("send")}>
        <Send />
      </Button>
    </form>
  );
}
