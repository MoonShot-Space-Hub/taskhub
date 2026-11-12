"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/** Tap departments on / off (several allowed). */
export function DepartmentChips({
  teams,
  value,
  onChange,
}: {
  teams: { id: string; name: string }[];
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {teams.map((x) => {
        const on = value.includes(x.id);
        return (
          <button
            key={x.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((id) => id !== x.id) : [...value, x.id])}
            className={cn(
              "inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-sm font-semibold pointer-coarse:min-h-11",
              on
                ? "border-ink bg-ink text-ink-foreground"
                : "border-line bg-surface text-muted hover:bg-sunken",
            )}
          >
            {on && <Check className="size-4" aria-hidden />}
            {x.name}
          </button>
        );
      })}
    </div>
  );
}
