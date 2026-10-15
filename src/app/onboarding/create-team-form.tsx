"use client";

import { useActionState } from "react";
import { createTeam } from "@/app/actions/teams";
import { Button, Field, FormMessage, inputClass } from "@/components/ui";

export function CreateTeamForm() {
  const [state, action, pending] = useActionState(createTeam, {});

  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="Team name">
        <input name="name" required maxLength={80} placeholder="e.g. MoonShot" className={inputClass} />
      </Field>
      <FormMessage state={state} />
      <Button type="submit" disabled={pending}>
        {pending ? "Creating…" : "Create team"}
      </Button>
    </form>
  );
}
