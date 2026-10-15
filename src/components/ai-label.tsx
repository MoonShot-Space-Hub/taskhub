import { Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** Small consistent "AI" label on everything the AI wrote (golden rule 11). */
export function AiLabel({ className }: { className?: string }) {
  const t = useTranslations("common");
  return (
    <span
      title={t("aiLabelTitle")}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-ink/40 bg-ink/10 px-2 py-0.5 text-xs font-bold text-ink",
        className,
      )}
    >
      <Sparkles className="size-3" aria-hidden />
      {t("aiLabel")}
      <span className="sr-only">: {t("aiLabelTitle")}</span>
    </span>
  );
}
