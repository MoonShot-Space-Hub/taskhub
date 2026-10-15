import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("notAllowed");
  return { title: t("title") };
}

export default async function NotAllowedPage({ searchParams }: PageProps<"/not-allowed">) {
  const { email } = await searchParams;
  const t = await getTranslations("notAllowed");

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col justify-center gap-6 px-4 py-10 text-center">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <p className="text-lg text-muted">
        {typeof email === "string" && email ? t("body", { email }) : t("bodyNoEmail")}
      </p>
      <Button asChild size="lg" variant="secondary">
        <Link href="/sign-in">{t("tryAgain")}</Link>
      </Button>
    </main>
  );
}
