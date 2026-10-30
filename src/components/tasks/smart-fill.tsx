"use client";

import { Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { smartFillAction } from "@/app/(app)/assistant/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";

type Fill = {
  title: string;
  ownerId: string | null;
  dueDate: string | null;
  priority: "low" | "medium" | "high";
};

/** One sentence → the form below is filled by AI; the person checks it and saves. */
export function SmartFillBox({ onFill }: { onFill: (fill: Fill) => void }) {
  const t = useTranslations("ai");
  const [text, setText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const fill = () =>
    startTransition(async () => {
      setNote(null);
      const result = await smartFillAction(text);
      if (!result.ok) return setNote(t(`errors.${result.error}`));
      onFill(result);
      setNote(
        result.personName && !result.ownerId
          ? t("filledNoPerson", { name: result.personName })
          : t("filled"),
      );
    });

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-ink/30 bg-ink/5 p-3">
      <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
        <Sparkles className="size-4" aria-hidden /> {t("smartTitle")}
        <span className="rounded bg-ink px-1.5 text-[10px] font-bold text-ink-foreground">AI</span>
      </span>
      <div className="flex gap-2">
        <Input
          value={text}
          maxLength={500}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (text.trim()) fill();
            }
          }}
          placeholder={t("smartPlaceholder")}
          aria-label={t("smartTitle")}
        />
        <Button type="button" variant="secondary" disabled={pending || !text.trim()} onClick={fill}>
          {pending ? t("thinking") : t("fill")}
        </Button>
      </div>
      {note && (
        <p role="status" className="text-sm text-muted">
          {note}
        </p>
      )}
    </div>
  );
}
