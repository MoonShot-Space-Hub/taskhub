"use client";

import { KeyRound } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { changeMyPassword, type ChangePasswordState } from "@/app/actions/password";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input } from "@/components/ui/field";

export function ChangePasswordForm({ canSkip }: { canSkip: boolean }) {
  const t = useTranslations("changePassword");
  const te = useTranslations("errors");
  const tc = useTranslations("common");
  const [state, action, pending] = useActionState<ChangePasswordState, FormData>(changeMyPassword, {
    status: "idle",
  });

  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label={t("newLabel")} hint={t("hint")}>
        <Input name="password" type="password" autoComplete="new-password" required minLength={8} />
      </Field>
      <Field label={t("againLabel")}>
        <Input name="again" type="password" autoComplete="new-password" required minLength={8} />
      </Field>
      {state.status === "error" && <ErrorText>{te(state.error)}</ErrorText>}
      <Button type="submit" size="lg" block disabled={pending}>
        <KeyRound />
        {pending ? tc("saving") : t("button")}
      </Button>
      {canSkip && (
        <Button asChild variant="ghost" block>
          <Link href="/me">{tc("cancel")}</Link>
        </Button>
      )}
    </form>
  );
}
