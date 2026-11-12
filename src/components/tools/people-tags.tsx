"use client";

import { Plus, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Input } from "@/components/ui/field";

export type TagPerson = { id: string; name: string; team: string };

/**
 * "Looked after by": tap "+ Tag a person", type a name, tap to add. Each tag can be
 * removed with ×. Only real people from the team list, so "who handles what" adds up.
 */
export function PeopleTags({
  people,
  value,
  onChange,
}: {
  people: TagPerson[];
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const t = useTranslations("tools");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const matches = people
    .filter((p) => !value.includes(p.id))
    .filter((p) => !q || p.name.toLowerCase().includes(q) || p.team.toLowerCase().includes(q))
    .slice(0, 8);

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-wrap gap-1.5">
        {value.map((id) => {
          const person = people.find((p) => p.id === id);
          return (
            <li key={id}>
              <span className="inline-flex min-h-9 items-center gap-1 rounded-full border border-ink/40 bg-ink/10 pr-1 pl-3 text-sm font-semibold text-ink pointer-coarse:min-h-11">
                {person?.name ?? "—"}
                <button
                  type="button"
                  onClick={() => onChange(value.filter((x) => x !== id))}
                  className="flex size-7 items-center justify-center rounded-full hover:bg-ink/15 pointer-coarse:size-11"
                  aria-label={t("untag", { name: person?.name ?? "" })}
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              </span>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="inline-flex min-h-9 items-center gap-1 rounded-full border border-dashed border-line px-3 text-sm font-semibold text-muted hover:bg-sunken pointer-coarse:min-h-11"
          >
            <Plus className="size-4" aria-hidden /> {t("tagPerson")}
          </button>
        </li>
      </ul>
      {open && (
        <div className="flex flex-col gap-1 rounded-xl border border-line p-2">
          <label className="relative block">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
              aria-hidden
            />
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("tagSearch")}
              aria-label={t("tagSearch")}
              className="pl-9"
            />
          </label>
          <ul>
            {matches.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => {
                    onChange([...value, p.id]);
                    setQuery("");
                  }}
                  className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-2 text-left hover:bg-sunken"
                >
                  <span className="font-medium">{p.name}</span>
                  <span className="text-xs text-muted">{p.team}</span>
                </button>
              </li>
            ))}
            {matches.length === 0 && <li className="px-2 py-2 text-sm text-muted">—</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
