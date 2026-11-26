"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Select } from "@/components/ui/field";

/**
 * For me / Given / My team / All as one dropdown instead of a row of tabs — the
 * same simplification as ShowFilterSelect, for the other filter row on this page
 * (owner, 2026-11-26: "make it like a filter way").
 */
export function ViewFilterSelect({
  current,
  options,
}: {
  current: string;
  options: { value: string; label: string; href: string }[];
}) {
  const router = useRouter();
  const t = useTranslations("taskList");

  return (
    <Select
      aria-label={t("viewFilter")}
      value={current}
      onChange={(e) => {
        const next = options.find((o) => o.value === e.target.value);
        if (next) router.push(next.href);
      }}
      className="min-h-11 w-auto"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  );
}
