"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Select } from "@/components/ui/field";
import type { BoardRange } from "@/lib/tasks/views";

/**
 * Any time / Due today / Due this week / Due this month, for the Board (Employee/HOD
 * only — owner, 2026-12-02: "addd filter drop down for today, week and monthly").
 */
export function BoardRangeSelect({
  current,
  options,
}: {
  current: BoardRange;
  options: { value: BoardRange; href: string }[];
}) {
  const router = useRouter();
  const t = useTranslations("taskList");

  return (
    <Select
      aria-label={t("rangeFilter")}
      value={current}
      onChange={(e) => {
        const next = options.find((o) => o.value === e.target.value);
        if (next) router.push(next.href);
      }}
      className="min-h-11 w-auto"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {t(`ranges.${o.value}`)}
        </option>
      ))}
    </Select>
  );
}
