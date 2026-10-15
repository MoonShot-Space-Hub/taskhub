"use client";

import { useActionState } from "react";
import { signUp } from "@/app/actions/auth";
import { Button, Field, FormMessage, inputClass } from "@/components/ui";

export function SignupForm() {
  const [state, action, pending] = useActionState(signUp, {});

  if (state.message) return <FormMessage state={state} />;

  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="Full name">
        <input name="full_name" autoComplete="name" required className={inputClass} />
      </Field>
      <Field label="Work email">
        <input name="email" type="email" autoComplete="email" required className={inputClass} />
      </Field>
      <Field label="Password">
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          className={inputClass}
        />
      </Field>
      <FormMessage state={state} />
      <Button type="submit" disabled={pending}>
        {pending ? "Creating account…" : "Sign up"}
      </Button>
    </form>
  );
}
