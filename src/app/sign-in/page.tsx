import type { Metadata } from "next";
import { ClearSavedScreens } from "@/components/clear-saved-screens";
import { getTranslations } from "next-intl/server";
import { LanguagePicker } from "@/components/language-picker";
import { safeNextPath } from "@/lib/site-url";
import { SignInForm } from "./sign-in-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("signIn");
  return { title: t("title") };
}

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const { next, error } = await searchParams;
  const t = await getTranslations("signIn");

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col justify-center gap-8 px-4 py-10">
      <ClearSavedScreens />
      <div className="flex flex-col items-center gap-3 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.svg" alt="" width={72} height={72} className="rounded-2xl" />
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-muted">{t("subtitle")}</p>
      </div>

      {error === "link" && (
        <p role="alert" className="rounded-xl border border-red/40 bg-red/10 px-3 py-2 text-red">
          {t("linkFailed")}
        </p>
      )}

      <SignInForm next={safeNextPath(typeof next === "string" ? next : null)} />

      <LanguagePicker />
    </main>
  );
}
