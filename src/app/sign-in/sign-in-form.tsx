"use client";

import { LogIn } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { signInWithPassword, type SignInState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input } from "@/components/ui/field";

export function SignInForm({ next }: { next: string }) {
  const t = useTranslations("signIn");
  const te = useTranslations("errors");
  const [state, signIn, pending] = useActionState<SignInState, FormData>(signInWithPassword, {
    status: "idle",
  });

  return (
    <form action={signIn} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <Field label={t("emailLabel")}>
        <Input
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          required
          placeholder={t("emailPlaceholder")}
        />
      </Field>
      <Field label={t("passwordLabel")}>
        <Input name="password" type="password" autoComplete="current-password" required />
      </Field>
      {state.status === "error" && <ErrorText>{te(state.error)}</ErrorText>}
      <Button type="submit" size="lg" block disabled={pending}>
        <LogIn />
        {pending ? t("signingIn") : t("button")}
      </Button>
      <p className="text-center text-muted">{t("forgot")}</p>
    </form>
  );
}
