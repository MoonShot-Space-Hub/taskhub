"use client";

import { Lightbulb, Plus, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import type { Tool, ToolAccount } from "@/server/tool-queries";
import { AccountForm } from "./account-form";
import type { TagPerson } from "./people-tags";
import { ToolCard, type ToolRow } from "./tool-card";
import { ToolForm } from "./tool-form";

export type { ToolRow };

const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "#"];

/** "Adobe" → "A"; names starting with a number or sign go under "#". */
function letterOf(name: string) {
  const first = name.trim().charAt(0).toUpperCase();
  return first >= "A" && first <= "Z" ? first : "#";
}

/** A department uses a tool if the tool or any of its accounts is tagged with it. */
function usedBy(r: ToolRow, teamId: string) {
  return r.tool.teamIds.includes(teamId) || r.tool.accounts.some((a) => a.teamIds.includes(teamId));
}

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
  people,
  defaultTeamId,
}: {
  rows: ToolRow[];
  keeper: boolean;
  teams: { id: string; name: string }[];
  people: TagPerson[];
  defaultTeamId: string;
}) {
  const t = useTranslations("tools");
  const [form, setForm] = useState<FormState>(null);
  const [team, setTeam] = useState<string>("all");
  const [person, setPerson] = useState<string>("");
  const [query, setQuery] = useState("");
  // Departments with how many tools each uses.
  const teamsShown = teams
    .map((x) => ({ ...x, count: rows.filter((r) => usedBy(r, x.id)).length }))
    .filter((x) => x.count > 0);
  // People tagged on any account ("who handles what").
  const tagged = people.filter((p) =>
    rows.some((r) => r.tool.accounts.some((a) => a.peopleIds.includes(p.id))),
  );
  const q = query.trim().toLowerCase();
  const visible = rows.filter(
    (r) =>
      (team === "all" || usedBy(r, team)) &&
      (!person || r.tool.accounts.some((a) => a.peopleIds.includes(person))) &&
      (!q ||
        r.tool.name.toLowerCase().includes(q) ||
        r.tool.notes.toLowerCase().includes(q) ||
        r.tool.accounts.some((a) => a.label.toLowerCase().includes(q))),
  );
  // A to Z, then "#".
  const groups = LETTERS.map((letter) => ({
    letter,
    rows: visible
      .filter((r) => letterOf(r.tool.name) === letter)
      .sort((a, b) => a.tool.name.localeCompare(b.tool.name, "en", { sensitivity: "base" })),
  })).filter((g) => g.rows.length > 0);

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

      {teamsShown.length > 0 && (
        <nav className="flex flex-wrap gap-1.5" aria-label={t("department")}>
          {[{ id: "all", name: t("allTeams"), count: rows.length }, ...teamsShown].map((x) => (
            <button
              key={x.id}
              type="button"
              aria-pressed={team === x.id}
              onClick={() => setTeam(x.id)}
              className={cn(
                "inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-sm font-semibold whitespace-nowrap pointer-coarse:min-h-11",
                team === x.id
                  ? "border-ink bg-ink text-ink-foreground"
                  : "border-line bg-surface hover:bg-sunken",
              )}
            >
              {x.name}
              <span className={team === x.id ? "opacity-80" : "text-muted"}>{x.count}</span>
            </button>
          ))}
        </nav>
      )}

      {tagged.length > 0 && (
        <label className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          {t("lookedAfterFilter")}
          <Select
            value={person}
            onChange={(e) => setPerson(e.target.value)}
            className="min-h-9 w-auto flex-1 py-1 text-base sm:flex-none lg:text-sm pointer-coarse:min-h-11"
          >
            <option value="">{t("anyone")}</option>
            {tagged.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ·{" "}
                {rows.filter((r) => r.tool.accounts.some((a) => a.peopleIds.includes(p.id))).length}
              </option>
            ))}
          </Select>
        </label>
      )}

      <p className="text-sm text-muted">{t("toolCount", { count: visible.length })}</p>

      {visible.length > 0 && (
        // A–Z: tap a letter to jump to the tools starting with it.
        <nav
          aria-label={t("jumpToLetter")}
          className="sticky top-0 z-10 -mx-1 grid grid-cols-[repeat(14,minmax(0,1fr))] gap-0.5 bg-paper/95 px-1 py-1 backdrop-blur lg:flex lg:flex-wrap lg:gap-1"
        >
          {LETTERS.map((letter) => {
            const has = groups.some((g) => g.letter === letter);
            return (
              <button
                key={letter}
                type="button"
                disabled={!has}
                onClick={() =>
                  document
                    .getElementById(`tools-letter-${letter}`)
                    ?.scrollIntoView({ behavior: "smooth", block: "start" })
                }
                aria-label={t("jumpTo", { letter })}
                className={cn(
                  "flex min-h-9 items-center justify-center rounded-lg text-sm font-bold lg:min-h-11 lg:min-w-9",
                  has ? "text-ink hover:bg-ink/10" : "text-muted/40",
                )}
              >
                {letter}
              </button>
            );
          })}
        </nav>
      )}

      {visible.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-muted">
          {q ? t("noMatch") : t("empty")}
        </p>
      ) : (
        groups.map((g) => (
          <section
            key={g.letter}
            id={`tools-letter-${g.letter}`}
            className="flex scroll-mt-16 flex-col gap-2"
          >
            <h2 className="border-b border-line pb-1 text-lg font-bold text-ink">{g.letter}</h2>
            <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2 lg:items-start">
              {g.rows.map((r) => (
                <ToolCard
                  key={r.tool.id}
                  row={r}
                  onEditTool={() => setForm({ mode: "edit", tool: r.tool })}
                  onEditAccount={(account) => setForm({ mode: "account", tool: r.tool, account })}
                  onAddAccount={() => setForm({ mode: "account", tool: r.tool })}
                />
              ))}
            </ul>
          </section>
        ))
      )}

      {form?.mode === "account" ? (
        <AccountForm
          toolId={form.tool.id}
          toolName={form.tool.name}
          account={form.account}
          people={people}
          teams={teams}
          defaultTeamIds={form.tool.teamIds}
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
