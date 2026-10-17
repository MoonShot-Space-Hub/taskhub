"use client";

import { Lightbulb, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Tool, ToolAccess } from "@/server/tool-queries";
import { ToolCard } from "./tool-card";
import { ToolForm } from "./tool-form";

export type ToolRow = {
  tool: Tool;
  teamName: string;
  ownerName: string | null;
  canManage: boolean;
  canSeeDirectly: boolean;
  canRequest: boolean;
  myAccess: ToolAccess | null;
  myAccessLive: boolean;
  peopleWithAccess: string[] | null;
  shown90d: number | null;
};

/** The tools list (grouped by team, with a team filter) and the add / suggest forms. */
export function ToolsView({
  rows,
  manageTeams,
  myTeams,
  people,
}: {
  rows: ToolRow[];
  manageTeams: { id: string; name: string }[];
  myTeams: { id: string; name: string }[];
  people: { id: string; name: string; teamIds: string[] }[];
}) {
  const t = useTranslations("tools");
  const [form, setForm] = useState<
    null | { mode: "add" | "suggest" } | { mode: "edit"; tool: Tool }
  >(null);
  const [team, setTeam] = useState<string>("all");
  const teamsShown = [...new Map(rows.map((r) => [r.tool.teamId, r.teamName])).entries()].sort(
    (a, b) => a[1].localeCompare(b[1]),
  );
  const visible = rows.filter((r) => team === "all" || r.tool.teamId === team);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {manageTeams.length > 0 && (
          <Button onClick={() => setForm({ mode: "add" })}>
            <Plus /> {t("addTool")}
          </Button>
        )}
        {myTeams.length > 0 && (
          <Button variant="secondary" onClick={() => setForm({ mode: "suggest" })}>
            <Lightbulb /> {t("suggestTool")}
          </Button>
        )}
      </div>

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

      {visible.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-muted">
          {t("empty")}
        </p>
      ) : (
        teamsShown
          .filter(([id]) => team === "all" || id === team)
          .map(([teamId, teamName]) => (
            <section key={teamId} className="flex flex-col gap-2">
              <h2 className="text-lg font-semibold">{teamName}</h2>
              <ul className="grid gap-3 lg:grid-cols-2">
                {visible
                  .filter((r) => r.tool.teamId === teamId)
                  .map((r) => (
                    <ToolCard
                      key={r.tool.id}
                      {...r}
                      onEdit={() => setForm({ mode: "edit", tool: r.tool })}
                    />
                  ))}
              </ul>
            </section>
          ))
      )}

      {form && (
        <ToolForm
          mode={form.mode}
          tool={form.mode === "edit" ? form.tool : undefined}
          teams={form.mode === "suggest" ? myTeams : manageTeams}
          people={people}
          onClose={() => setForm(null)}
        />
      )}
    </div>
  );
}
