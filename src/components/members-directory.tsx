"use client";

import { MessageCircle, Search } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Input, Select } from "@/components/ui/field";
import { TeamTag } from "@/components/ui/team-tag";
import { seedColorIndex } from "@/lib/color-seed";

export type MemberRow = {
  id: string;
  name: string;
  email: string;
  /** Main department first, then any extra ones. */
  teamIds: string[];
  /** Employee, HOD, Manager… (effective level code). */
  level: string;
  teams: string[];
  /** "Co-founder", "HOD", "Manager"… — shown as a tag. */
  badge?: string;
};

/** "Vishal B Malkan" → "VM". */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? "?";
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase();
}

/**
 * People directory (owner, 2026-12-16): everyone in one A–Z list of cards — not split
 * by team — each with their department(s), role tag and a message button. A search box
 * (name, email or department), a department dropdown and a role dropdown (Employee,
 * HOD, Manager, HR Admin, Admin, Super Admin) narrow it.
 */
export function MembersDirectory({
  members,
  teams,
  roles,
  meId,
}: {
  members: MemberRow[];
  teams: { id: string; name: string }[];
  /** The Role dropdown's choices, lowest to highest. */
  roles: { value: string; label: string }[];
  meId: string;
}) {
  const t = useTranslations("me");
  const tc = useTranslations("common");
  const tm = useTranslations("messages");
  const [query, setQuery] = useState("");
  const [team, setTeam] = useState("");
  const [role, setRole] = useState("");
  const q = query.trim().toLowerCase();

  const shown = members.filter(
    (m) =>
      (!team || m.teamIds.includes(team)) &&
      (!role || m.level === role) &&
      (!q ||
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.teams.some((name) => name.toLowerCase().includes(q))),
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative block flex-1">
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
        <Select
          value={team}
          onChange={(e) => setTeam(e.target.value)}
          aria-label={t("filterDepartment")}
          className="sm:w-56"
        >
          <option value="">{t("allDepartments")}</option>
          {teams.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </Select>
        <Select
          value={role}
          onChange={(e) => setRole(e.target.value)}
          aria-label={t("filterRole")}
          className="sm:w-44"
        >
          <option value="">{t("allRoles")}</option>
          {roles.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </Select>
      </div>
      <p className="text-sm text-muted" aria-live="polite">
        {t("peopleShown", { count: shown.length })}
      </p>

      {shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-muted">
          {t("noMembers")}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((p) => {
            const color = `var(--chat-sender-${seedColorIndex(p.id)})`;
            return (
              <li
                key={p.id}
                className="glass flex items-start gap-3 rounded-2xl border border-line px-3 py-3"
              >
                <span
                  className="flex size-11 shrink-0 items-center justify-center rounded-full text-sm font-bold"
                  style={{
                    backgroundColor: `color-mix(in srgb, var(--surface) 82%, ${color} 18%)`,
                    color,
                  }}
                  aria-hidden
                >
                  {initials(p.name)}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-semibold">
                      {p.name}
                      {p.id === meId && (
                        <span className="font-normal text-muted"> ({tc("you")})</span>
                      )}
                    </span>
                    {p.badge && (
                      <span className="shrink-0 text-xs font-semibold text-muted">· {p.badge}</span>
                    )}
                  </span>
                  <span className="truncate text-sm text-muted">{p.email}</span>
                  {p.teamIds.length > 0 && (
                    <span className="mt-1 flex flex-wrap gap-1.5">
                      {p.teamIds.map((id, i) => (
                        <TeamTag key={id} id={id} name={p.teams[i] ?? ""} />
                      ))}
                    </span>
                  )}
                </span>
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
            );
          })}
        </ul>
      )}
    </div>
  );
}
