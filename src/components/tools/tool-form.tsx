"use client";

import { Check, Save, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveToolAction, suggestToolAction } from "@/app/(app)/tools/actions";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Textarea } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import type { Tool } from "@/server/tool-queries";

/**
 * "Add tool" / "Edit tool" (AI Automation, Devang, Admins) or "Suggest a tool"
 * (anyone). Accounts and their logins are added on the tool card.
 */
export function ToolForm({
  mode,
  tool,
  teams,
  defaultTeamId,
  onClose,
}: {
  mode: "add" | "edit" | "suggest";
  tool?: Tool;
  teams: { id: string; name: string }[];
  defaultTeamId: string;
  onClose: () => void;
}) {
  const t = useTranslations("tools");
  const te = useTranslations("errors");
  const [teamIds, setTeamIds] = useState<string[]>(tool?.teamIds ?? [defaultTeamId]);
  const [name, setName] = useState(tool?.name ?? "");
  const [website, setWebsite] = useState(tool?.website ?? "");
  const [notes, setNotes] = useState(tool?.notes ?? "");
  const [price, setPrice] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const suggest = mode === "suggest";

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const amount = price.trim() === "" ? null : Number(price.replace(/[,₹\s]/g, ""));
      const result = suggest
        ? await suggestToolAction({
            teamId: teamIds[0]!,
            name,
            website,
            reason: notes,
            priceAmount: amount,
          })
        : await saveToolAction({ id: tool?.id ?? null, teamIds, name, website, notes });
      if (result.ok) {
        toast.success(suggest ? t("suggested") : t("saved"));
        onClose();
      } else setError(te(`tool.${result.error}`));
    });
  }

  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={suggest ? t("suggestTitle") : mode === "edit" ? t("editTitle") : t("addTitle")}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label={t("name")}>
          <Input
            required
            autoFocus
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Canva"
          />
        </Field>
        <Field label={t("website")}>
          <Input
            inputMode="url"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            placeholder="https://www.canva.com"
          />
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 font-medium">{t("usedByDepartments")}</legend>
          <p className="-mt-1 text-sm text-muted">{t("usedByDepartmentsHint")}</p>
          <div className="flex flex-wrap gap-1.5">
            {teams.map((x) => {
              const on = teamIds.includes(x.id);
              return (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setTeamIds((list) => (on ? list.filter((id) => id !== x.id) : [...list, x.id]))
                  }
                  className={cn(
                    "inline-flex min-h-10 items-center gap-1 rounded-full border px-3 text-sm font-semibold",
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
        </fieldset>
        {suggest && (
          <Field label={t("priceGuess")}>
            <Input
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="₹"
            />
          </Field>
        )}
        <Field label={suggest ? t("whyTool") : t("whatFor")}>
          <Textarea
            value={notes}
            maxLength={suggest ? 1000 : 2000}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={suggest ? "" : t("whatForPlaceholder")}
          />
        </Field>
        {!suggest && !tool && <p className="text-sm text-muted">{t("addAccountsAfter")}</p>}

        {error && <ErrorText>{error}</ErrorText>}
        <Button
          type="submit"
          size="lg"
          block
          disabled={pending || !name.trim() || teamIds.length === 0}
        >
          {suggest ? <Send /> : <Save />}
          {suggest ? t("sendSuggestion") : t("save")}
        </Button>
      </form>
    </Sheet>
  );
}
