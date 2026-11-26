"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Select } from "@/components/ui/field";
import type { ShowFilter } from "@/lib/tasks/model";

/**
 * Open / Overdue / Blocked / Finished as one dropdown instead of four separate
 * buttons — the filter area was "looking too messy" (owner, 2026-11-26). Each
 * option's href already carries every other filter that's on, same as the chips
 * it replaces.
 */
export function ShowFilterSelect({
  current,
  options,
}: {
  current: ShowFilter;
  options: { value: ShowFilter; href: string }[];
}) {
  const router = useRouter();
  const t = useTranslations("taskList");

  return (
    <Select
      aria-label={t("showFilter")}
      value={current}
      onChange={(e) => {
        const next = options.find((o) => o.value === e.target.value);
        if (next) router.push(next.href);
      }}
      className="min-h-11 w-auto"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {t(`shows.${o.value}`)}
        </option>
      ))}
    </Select>
  );
}
