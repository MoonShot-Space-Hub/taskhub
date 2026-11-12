"use client";

import { MessageCircle, Search } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/field";

export type MemberRow = {
  id: string;
  name: string;
  email: string;
  /** "Super Admin", "Admin", "HOD"… — shown as a tag. */
  badge?: string;
};
export type MemberGroup = { id: string; title: string; members: MemberRow[]; top?: boolean };

/**
 * Members: owners first, then every department with its HOD at the top. One search box
 * filters by name, email or department.
 */
export function MembersDirectory({ groups, meId }: { groups: MemberGroup[]; meId: string }) {
  const t = useTranslations("me");
  const tc = useTranslations("common");
  const tm = useTranslations("messages");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const shown = groups
    .map((g) => ({
      ...g,
      members:
        !q || g.title.toLowerCase().includes(q)
          ? g.members
          : g.members.filter(
              (m) => m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q),
            ),
    }))
    .filter((g) => g.members.length > 0);

  return (
    <div className="flex flex-col gap-4">
      <label className="relative block">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
          aria-hidden
        />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchMembers")}
          aria-label={t("searchMembers")}
          className="pl-9"
        />
      </label>

      {shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-muted">
          {t("noMembers")}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
          {shown.map((g) => (
            <Card key={g.id} className={g.top ? "border-ink/40 p-0 lg:col-span-2" : "p-0"}>
              <h2 className="flex items-center justify-between gap-2 border-b border-line px-4 py-3 text-lg font-bold">
                {g.title}
                <span className="text-sm font-semibold text-muted">{g.members.length}</span>
              </h2>
              <ul
                className={
                  g.top
                    ? "divide-y divide-line lg:grid lg:grid-cols-2 lg:divide-y-0"
                    : "divide-y divide-line"
                }
              >
                {g.members.map((p) => (
                  <li key={p.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">
                        {p.name}
                        {p.id === meId && (
                          <span className="font-normal text-muted"> ({tc("you")})</span>
                        )}
                      </span>
                      <span className="block truncate text-sm text-muted">{p.email}</span>
                    </span>
                    {p.badge && (
                      <span className="shrink-0 rounded-full border border-ink/40 bg-ink/10 px-2 py-0.5 text-xs font-bold text-ink">
                        {p.badge}
                      </span>
                    )}
                    {p.id !== meId && (
                      <Link
                        href={`/messages/dm/${p.id}`}
                        className="flex size-11 shrink-0 items-center justify-center rounded-full text-ink hover:bg-sunken"
                        aria-label={tm("messagePerson", { name: p.name })}
                      >
                        <MessageCircle className="size-5" aria-hidden />
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
