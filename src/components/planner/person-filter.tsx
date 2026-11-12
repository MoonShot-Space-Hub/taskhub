"use client";

import { UserRound } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

/**
 * Admins and the Super Admin: look at one person's calendar (their tasks and project
 * work by day, week or month). Everyone else only sees their own.
 */
export function PersonFilter({
  people,
  value,
  meId,
}: {
  people: { id: string; name: string }[];
  value: string;
  meId: string;
}) {
  const t = useTranslations("planner");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm font-semibold">
      <UserRound className="size-4 text-muted" aria-hidden />
      {t("whoseCalendar")}
      <select
        value={value}
        onChange={(e) => {
          const next = new URLSearchParams(params.toString());
          if (e.target.value === meId) next.delete("person");
          else next.set("person", e.target.value);
          router.push(`${pathname}?${next.toString()}`);
        }}
        className="min-h-11 rounded-xl border border-line bg-surface px-3 text-base font-normal"
      >
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.id === meId ? t("myCalendar") : p.name}
          </option>
        ))}
      </select>
    </label>
  );
}
