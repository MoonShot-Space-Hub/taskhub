"use client";

import { useActionState, useTransition } from "react";
import { createTask, deleteTask, updateTask } from "@/app/actions/tasks";
import type { FormState } from "@/app/actions/auth";
import { Modal } from "@/components/modal";
import { Button, Field, FormMessage, displayName, inputClass } from "@/components/ui";
import { PRIORITIES, STATUSES, type Task, type TaskStatus, type TeamMember } from "@/lib/types";

type Props = {
  projectId: string;
  task: Task | null;
  defaultStatus: TaskStatus;
  members: TeamMember[];
  onClose: () => void;
};

export function TaskDialog({ projectId, task, defaultStatus, members, onClose }: Props) {
  const [deleting, startDelete] = useTransition();
  const [state, action, pending] = useActionState(
    async (prev: FormState, formData: FormData) => {
      const result = task
        ? await updateTask(task.id, prev, formData)
        : await createTask(projectId, prev, formData);
      if (!result.error) onClose();
      return result;
    },
    {},
  );

  return (
    <Modal title={task ? "Edit task" : "New task"} onClose={onClose}>
      <form action={action} className="flex flex-col gap-4">
        <Field label="Title">
          <input
            name="title"
            required
            maxLength={200}
            autoFocus
            defaultValue={task?.title}
            placeholder="What needs to be done?"
            className={inputClass}
          />
        </Field>
        <Field label="Description">
          <textarea
            name="description"
            rows={4}
            defaultValue={task?.description}
            placeholder="Add details, links or acceptance criteria"
            className={inputClass}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Status">
            <select name="status" defaultValue={task?.status ?? defaultStatus} className={inputClass}>
              {STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Priority">
            <select name="priority" defaultValue={task?.priority ?? "medium"} className={inputClass}>
              {PRIORITIES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Assignee">
            <select name="assignee_id" defaultValue={task?.assignee_id ?? ""} className={inputClass}>
              <option value="">Unassigned</option>
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {displayName(m.profile)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Due date">
            <input
              name="due_date"
              type="date"
              defaultValue={task?.due_date ?? ""}
              className={inputClass}
            />
          </Field>
        </div>

        <FormMessage state={state} />

        <div className="flex items-center gap-2">
          {task && (
            <Button
              type="button"
              variant="danger"
              disabled={deleting}
              onClick={() => {
                if (confirm("Delete this task?")) {
                  startDelete(async () => {
                    await deleteTask(task.id);
                    onClose();
                  });
                }
              }}
            >
              {deleting ? "Deleting…" : "Delete"}
            </Button>
          )}
          <div className="ml-auto flex gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : task ? "Save" : "Create task"}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
