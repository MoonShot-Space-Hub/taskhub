"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useTransition } from "react";
import { signOut } from "@/app/actions/auth";
import { switchTeam } from "@/app/actions/teams";
import { Avatar, projectColorClass } from "@/components/ui";
import type { Team } from "@/lib/types";

type Props = {
  userName: string;
  userEmail: string;
  teams: Team[];
  currentTeamId: string;
  projects: { id: string; name: string; color: string }[];
};

const NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/projects", label: "Projects" },
  { href: "/team", label: "Team" },
];

export function Sidebar({ userName, userEmail, teams, currentTeamId, projects }: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [switching, startSwitch] = useTransition();

  const linkClass = (active: boolean) =>
    `flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition ${
      active
        ? "bg-surface-muted font-medium text-foreground"
        : "text-muted hover:bg-surface-muted hover:text-foreground"
    }`;

  return (
    <aside className="border-b border-border bg-surface md:sticky md:top-0 md:h-screen md:w-64 md:shrink-0 md:border-b-0 md:border-r">
      <div className="flex items-center justify-between px-4 py-3 md:py-5">
        <Link href="/dashboard" className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-sm font-bold text-accent-foreground">
            T
          </span>
          <span className="font-semibold tracking-tight">TaskHub</span>
        </Link>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="rounded-lg border border-border px-3 py-1.5 text-sm md:hidden"
          aria-expanded={open}
        >
          Menu
        </button>
      </div>

      <div
        className={`${open ? "flex" : "hidden"} flex-col gap-6 px-3 pb-4 md:flex md:h-[calc(100vh-72px)] md:overflow-y-auto`}
      >
        <label className="flex flex-col gap-1 px-1 text-xs font-medium uppercase tracking-wide text-muted">
          Team
          <select
            value={currentTeamId}
            disabled={switching || teams.length < 2}
            onChange={(e) => startSwitch(() => switchTeam(e.target.value))}
            className="rounded-lg border border-border bg-surface px-2 py-1.5 text-sm font-medium normal-case tracking-normal text-foreground"
          >
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>

        <nav className="flex flex-col gap-0.5" onClick={() => setOpen(false)}>
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={linkClass(pathname === item.href)}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex flex-col gap-0.5" onClick={() => setOpen(false)}>
          <p className="px-3 pb-1 text-xs font-medium uppercase tracking-wide text-muted">Projects</p>
          {projects.length === 0 && <p className="px-3 text-sm text-muted">No projects yet</p>}
          {projects.map((p) => (
            <Link
              key={p.id}
              href={`/projects/${p.id}`}
              className={linkClass(pathname === `/projects/${p.id}`)}
            >
              <span className={`h-2 w-2 shrink-0 rounded-full ${projectColorClass[p.color] ?? "bg-indigo-500"}`} />
              <span className="truncate">{p.name}</span>
            </Link>
          ))}
        </div>

        <div className="mt-auto flex items-center gap-2 border-t border-border px-1 pt-4">
          <Avatar name={userName} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{userName}</p>
            <p className="truncate text-xs text-muted">{userEmail}</p>
          </div>
          <form action={signOut}>
            <button type="submit" className="rounded-lg px-2 py-1 text-xs text-muted hover:bg-surface-muted hover:text-foreground">
              Log out
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}
