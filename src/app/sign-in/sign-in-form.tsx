"use client";

import { Mail } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { sendSignInLink, signInWithGoogle, type LinkState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input } from "@/components/ui/field";

function GoogleLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path
        fill="#4285F4"
        d="M22.6 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-7.9Z"
      />
      <path
        fill="#34A853"
        d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23Z"
      />
      <path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2.1a11 11 0 0 0 0 9.8l3.7-2.8Z" />
      <path
        fill="#EA4335"
        d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4Z"
      />
    </svg>
  );
}

export function SignInForm({ next }: { next: string }) {
  const t = useTranslations("signIn");
  const te = useTranslations("errors");
  const [state, sendLink, sending] = useActionState<LinkState, FormData>(sendSignInLink, {
    status: "idle",
  });

  if (state.status === "sent") {
    return (
      <p role="status" className="rounded-2xl border border-green/40 bg-green/10 p-4 text-lg">
        {t("sent", { email: state.email })}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <form action={signInWithGoogle}>
        <input type="hidden" name="next" value={next} />
        <Button type="submit" variant="secondary" size="lg" block>
          <GoogleLogo />
          {t("google")}
        </Button>
      </form>

      <div className="flex items-center gap-3 text-muted" aria-hidden>
        <span className="h-px flex-1 bg-line" />
        {t("or")}
        <span className="h-px flex-1 bg-line" />
      </div>

      <form action={sendLink} className="flex flex-col gap-3">
        <input type="hidden" name="next" value={next} />
        <Field label={t("emailLabel")}>
          <Input
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            placeholder={t("emailPlaceholder")}
          />
        </Field>
        {state.status === "error" && <ErrorText>{te(state.error)}</ErrorText>}
        <Button type="submit" size="lg" block disabled={sending}>
          <Mail />
          {sending ? t("sending") : t("emailButton")}
        </Button>
      </form>
    </div>
  );
}
