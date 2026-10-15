"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { AiLabel } from "@/components/ai-label";
import { LanguagePicker } from "@/components/language-picker";
import { Stamp, TASK_STATUSES, type TaskStatus } from "@/components/stamp";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Sheet } from "@/components/ui/sheet";

const SWATCHES = [
  ["ink", "bg-ink"],
  ["paper", "bg-paper"],
  ["surface", "bg-surface"],
  ["text", "bg-text"],
  ["muted", "bg-muted"],
  ["line", "bg-line"],
  ["haldi", "bg-haldi"],
  ["red", "bg-red"],
  ["green", "bg-green"],
] as const;

export function DesignPreview() {
  const t = useTranslations("devUi");
  const [status, setStatus] = useState<TaskStatus>("not_started");
  const [sheetOpen, setSheetOpen] = useState(false);

  const next = () =>
    setStatus((s) => TASK_STATUSES[(TASK_STATUSES.indexOf(s) + 1) % TASK_STATUSES.length]!);

  return (
    <div className="mt-6 flex flex-col gap-4">
      <LanguagePicker />

      <Card>
        <CardTitle>{t("colours")}</CardTitle>
        <ul className="mt-3 grid grid-cols-3 gap-3">
          {SWATCHES.map(([name, cls]) => (
            <li key={name} className="flex flex-col items-center gap-1 text-sm">
              <span className={`h-12 w-full rounded-xl border border-line ${cls}`} />
              {name}
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardTitle>{t("stamp")}</CardTitle>
        <p className="text-muted">{t("stampHint")}</p>
        <div className="mt-4 flex flex-wrap gap-4">
          {TASK_STATUSES.map((s) => (
            <Stamp key={s} status={s} />
          ))}
        </div>
        <button
          type="button"
          onClick={next}
          data-testid="stamp-demo"
          className="mt-6 flex min-h-20 w-full items-center justify-center rounded-xl border border-dashed border-line"
        >
          <Stamp status={status} className="text-base" />
        </button>
      </Card>

      <Card>
        <CardTitle>{t("buttons")}</CardTitle>
        <div className="mt-3 flex flex-wrap gap-3">
          <Button>
            <Plus /> Add task
          </Button>
          <Button variant="secondary">Need more time</Button>
          <Button variant="ghost">Cancel</Button>
          <Button variant="secondary" onClick={() => toast.success(t("toastText"))}>
            {t("toast")}
          </Button>
          <Button variant="secondary" onClick={() => setSheetOpen(true)}>
            {t("sheet")}
          </Button>
        </div>
      </Card>

      <Card>
        <div className="flex items-center justify-between">
          <CardTitle>{t("aiContent")}</CardTitle>
          <AiLabel />
        </div>
        <p className="mt-2">{t("aiExample")}</p>
      </Card>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen} title={t("sheetTitle")}>
        <p>{t("sheetBody")}</p>
        <Button block className="mt-4" onClick={() => setSheetOpen(false)}>
          OK
        </Button>
      </Sheet>
    </div>
  );
}
