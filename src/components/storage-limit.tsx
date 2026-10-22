"use client";

import { Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setStorageLimitAction } from "@/app/(app)/admin/storage/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";

/** The plan size (Supabase Free 1 GB, Pro 100 GB) used for "of N GB". */
export function StorageLimit({ current }: { current: number }) {
  const t = useTranslations("storage");
  const [value, setValue] = useState(String(current));
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const r = await setStorageLimitAction(Number(value));
          if (r.ok) toast.success(t("limitSaved"));
          else toast.error(t("limitInvalid"));
        });
      }}
    >
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {t("limitLabel")}
        <Input
          inputMode="decimal"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="w-28"
        />
      </label>
      <Button size="sm" variant="secondary" type="submit" disabled={pending}>
        <Save /> {t("save")}
      </Button>
    </form>
  );
}
