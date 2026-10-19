"use client";

import { Lightbulb, Plus, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import type { Tool, ToolAccount } from "@/server/tool-queries";
import { AccountForm } from "./account-form";
import { ToolCard, type ToolRow } from "./tool-card";
import { ToolForm } from "./tool-form";

export type { ToolRow };

type FormState =
  | null
  | { mode: "add" | "suggest" }
  | { mode: "edit"; tool: Tool }
  | { mode: "account"; tool: Tool; account?: ToolAccount };

/** All company tools A–Z, with search and a team filter; add / suggest forms. */
export function ToolsView({
  rows,
  keeper,
  teams,
  defaultTeamId,
}: {
  rows: ToolRow[];
  keeper: boolean;
  teams: { id: string; name: string }[];
  defaultTeamId: string;
}) {
  const t = useTranslations("tools");
  const [form, setForm] = useState<FormState>(null);
  const [team, setTeam] = useState<string>("all");
  const [query, setQuery] = useState("");
  const teamsShown = [...new Map(rows.map((r) => [r.tool.teamId, r.teamName])).entries()].sort(
    (a, b) => a[1].localeCompare(b[1]),
  );
  const q = query.trim().toLowerCase();
  const visible = rows.filter(
    (r) =>
      (team === "all" || r.tool.teamId === team) &&
      (!q ||
        r.tool.name.toLowerCase().includes(q) ||
        r.tool.notes.toLowerCase().includes(q) ||
        r.tool.accounts.some((a) => a.label.toLowerCase().includes(q))),
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {keeper ? (
          <Button onClick={() => setForm({ mode: "add" })}>
            <Plus /> {t("addTool")}
          </Button>
        ) : (
          <Button variant="secondary" onClick={() => setForm({ mode: "suggest" })}>
            <Lightbulb /> {t("suggestTool")}
          </Button>
        )}
      </div>

      <label className="relative block">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
          aria-hidden
        />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchTools")}
          aria-label={t("searchTools")}
          className="pl-9"
        />
      </label>

      {teamsShown.length > 1 && (
        <nav className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" aria-label={t("team")}>
          {[["all", t("allTeams")] as const, ...teamsShown].map(([id, name]) => (
            <button
              key={id}
              type="button"
              aria-pressed={team === id}
              onClick={() => setTeam(id)}
              className={cn(
                "inline-flex min-h-11 items-center rounded-full border px-4 font-semibold whitespace-nowrap",
                team === id
                  ? "border-ink bg-ink text-ink-foreground"
                  : "border-line bg-surface hover:bg-sunken",
              )}
            >
              {name}
            </button>
          ))}
        </nav>
      )}

      <p className="text-sm text-muted">{t("toolCount", { count: visible.length })}</p>

      {visible.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-muted">
          {q ? t("noMatch") : t("empty")}
        </p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2 lg:items-start">
          {visible.map((r) => (
            <ToolCard
              key={r.tool.id}
              row={r}
              onEditTool={() => setForm({ mode: "edit", tool: r.tool })}
              onEditAccount={(account) => setForm({ mode: "account", tool: r.tool, account })}
              onAddAccount={() => setForm({ mode: "account", tool: r.tool })}
            />
          ))}
        </ul>
      )}

      {form?.mode === "account" ? (
        <AccountForm
          toolId={form.tool.id}
          toolName={form.tool.name}
          account={form.account}
          onClose={() => setForm(null)}
        />
      ) : form ? (
        <ToolForm
          mode={form.mode}
          tool={form.mode === "edit" ? form.tool : undefined}
          teams={teams}
          defaultTeamId={defaultTeamId}
          onClose={() => setForm(null)}
        />
      ) : null}
    </div>
  );
}
