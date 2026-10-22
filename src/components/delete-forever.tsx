"use client";

import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { purgeAction } from "@/app/actions/purge";
import { Button } from "@/components/ui/button";
import type { PurgeKind } from "@/server/purge";

/**
 * Super Admin: "Delete forever" → "Yes, delete forever" (can't be undone). Only shown
 * to the Super Admin; the server and the database check again.
 */
export function DeleteForever({
  kind,
  id,
  name,
  onDone,
}: {
  kind: PurgeKind;
  id: string;
  name: string;
  onDone?: () => void;
}) {
  const t = useTranslations("purge");
  const [confirm, setConfirm] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!confirm) {
    return (
      <Button
        size="sm"
        variant="danger"
        onClick={() => setConfirm(true)}
        aria-label={t("deleteName", { name })}
      >
        <Trash2 /> {t("delete")}
      </Button>
    );
  }
  return (
    <span className="flex w-full flex-col gap-2 rounded-xl border border-red/50 bg-red/5 p-2.5">
      <span className="text-sm font-semibold text-red">{t("sure", { name })}</span>
      <span className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="danger"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await purgeAction(kind, id);
              if (result.ok) {
                toast.success(t("deleted"));
                setConfirm(false);
                onDone?.();
              } else toast.error(t(`errors.${result.error}`));
            })
          }
        >
          <Trash2 /> {t("yes")}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
          {t("cancel")}
        </Button>
      </span>
    </span>
  );
}
