"use client";

import { useActionState, useTransition } from "react";
import { cancelInvite, inviteMember, removeMember, updateProfile } from "@/app/actions/teams";
import { Button, Field, FormMessage, inputClass } from "@/components/ui";

export function InviteForm() {
  const [state, action, pending] = useActionState(inviteMember, {});

  return (
    <form action={action} className="flex flex-col gap-3">
      <input
        name="email"
        type="email"
        required
        placeholder="teammate@company.com"
        aria-label="Email address"
        className={inputClass}
      />
      <FormMessage state={state} />
      <Button type="submit" disabled={pending}>
        {pending ? "Inviting…" : "Send invite"}
      </Button>
    </form>
  );
}

export function ProfileForm({ fullName }: { fullName: string }) {
  const [state, action, pending] = useActionState(updateProfile, {});

  return (
    <form action={action} className="flex flex-col gap-3">
      <Field label="Display name">
        <input name="full_name" required defaultValue={fullName} className={inputClass} />
      </Field>
      <FormMessage state={state} />
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}

export function RemoveMemberButton({ userId, name }: { userId: string; name: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      className="text-xs"
      disabled={pending}
      onClick={() => {
        if (confirm(`Remove ${name} from the team?`)) start(() => removeMember(userId));
      }}
    >
      Remove
    </Button>
  );
}

export function CancelInviteButton({ inviteId }: { inviteId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      className="text-xs"
      disabled={pending}
      onClick={() => start(() => cancelInvite(inviteId))}
    >
      Cancel
    </Button>
  );
}
