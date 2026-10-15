"use client";

import { useActionState } from "react";
import { createProject, updateProject } from "@/app/actions/projects";
import { Button, Field, FormMessage, inputClass, projectColorClass } from "@/components/ui";
import { PROJECT_COLORS, type Project } from "@/lib/types";

export function ProjectForm({ project }: { project?: Project }) {
  const [state, action, pending] = useActionState(
    project ? updateProject.bind(null, project.id) : createProject,
    {},
  );

  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="Name">
        <input
          name="name"
          required
          maxLength={120}
          defaultValue={project?.name}
          placeholder="e.g. Website relaunch"
          className={inputClass}
        />
      </Field>
      <Field label="Description">
        <textarea
          name="description"
          rows={3}
          defaultValue={project?.description}
          placeholder="What is this project about?"
          className={inputClass}
        />
      </Field>
      <fieldset className="flex flex-col gap-1.5 text-sm">
        <legend className="mb-1.5 font-medium">Color</legend>
        <div className="flex gap-2">
          {PROJECT_COLORS.map((color) => (
            <label key={color} className="cursor-pointer">
              <input
                type="radio"
                name="color"
                value={color}
                defaultChecked={(project?.color ?? "indigo") === color}
                className="peer sr-only"
              />
              <span
                className={`block h-7 w-7 rounded-full ring-offset-2 ring-offset-surface peer-checked:ring-2 peer-checked:ring-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-accent ${projectColorClass[color]}`}
                title={color}
              />
            </label>
          ))}
        </div>
      </fieldset>
      <FormMessage state={state} />
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : project ? "Save changes" : "Create project"}
      </Button>
    </form>
  );
}
