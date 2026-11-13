import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { getCurrentEmployee } from "@/lib/session";
import { firstName } from "@/lib/utils";
import { ChangePasswordForm } from "./change-password-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("changePassword"))("title") };
}

// Outside the 4-tab app on purpose: people with a starting password land here first.
export default async function ChangePasswordPage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("changePassword");

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col justify-center gap-6 px-4 py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo.png"
          alt="Malkansview"
          width={200}
          height={95}
          className="h-auto w-48 dark:rounded-xl dark:bg-white dark:p-2"
        />
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-muted">
          {me.mustChangePassword ? t("introFirst", { name: firstName(me.name) }) : t("intro")}
        </p>
      </div>
      <Card>
        <ChangePasswordForm canSkip={!me.mustChangePassword} />
      </Card>
    </main>
  );
}
