import { Hammer } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";

export async function ComingSoon({ title }: { title: string }) {
  const t = await getTranslations("common");
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">{title}</h1>
      <Card className="flex flex-col items-center gap-3 py-10 text-center">
        <Hammer className="size-10 text-muted" aria-hidden />
        <p className="text-lg font-semibold">{t("comingSoon")}</p>
        <p className="text-muted">{t("comingSoonBody")}</p>
      </Card>
    </>
  );
}
