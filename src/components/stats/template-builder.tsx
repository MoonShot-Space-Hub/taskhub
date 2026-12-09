"use client";

import { ArrowDown, ArrowUp, Plus, Save, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveStatsTemplateAction } from "@/app/(app)/stats/actions";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Checkbox, ErrorText, Field, Input, Select, Textarea } from "@/components/ui/field";
import {
  DEFAULT_STATS_FIELDS,
  STATS_AGGREGATIONS,
  STATS_FIELD_TYPES,
  STATS_FREQUENCIES,
  statsKeyFromLabel,
  type StatsAggregation,
  type StatsFieldType,
  type StatsFrequency,
  type StatsTemplate,
  type StatsTemplateVersionSummary,
} from "@/lib/stats";

type FieldDraft = {
  key: string;
  label: string;
  type: StatsFieldType;
  required: boolean;
  options: string;
  aggregation: StatsAggregation;
  showOnHome: boolean;
  showOnChatSummary: boolean;
};

function toDraft(f: (typeof DEFAULT_STATS_FIELDS)[number]): FieldDraft {
  return { ...f, options: (f.options ?? []).join("\n") };
}

/**
 * HOD / Manager / Admins: what a daily stats report has for this team. Every save is a
 * brand-new, append-only template version — field keys never change once made, so a
 * past submission always stays interpretable against the version active when it was
 * made. This screen only sets the template up; submitting against it (Messages →
 * Submit Stats) and the Home sections come in a later PR.
 */
export function StatsTemplateBuilder({
  teamId,
  teamChoices,
  template,
  history,
  names,
}: {
  teamId: string;
  teamChoices: { id: string; name: string }[];
  template: StatsTemplate | null;
  history: StatsTemplateVersionSummary[];
  names: Record<string, string>;
}) {
  const t = useTranslations("stats");
  const router = useRouter();
  const [fields, setFields] = useState<FieldDraft[]>(
    (template?.fields ?? DEFAULT_STATS_FIELDS).map(toDraft),
  );
  const [campaigns, setCampaigns] = useState((template?.campaigns ?? []).join("\n"));
  const [frequency, setFrequency] = useState<StatsFrequency>(template?.frequency ?? "daily");
  const [deadlineTime, setDeadlineTime] = useState(template?.deadlineTime ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const moveField = (i: number, by: number) =>
    setFields((list) => {
      const next = [...list];
      const [f] = next.splice(i, 1);
      next.splice(i + by, 0, f!);
      return next;
    });

  function save() {
    setError(null);
    startTransition(async () => {
      const result = await saveStatsTemplateAction(teamId, {
        fields: fields.map((f) => ({
          key: f.key,
          label: f.label,
          type: f.type,
          required: f.required,
          aggregation: f.aggregation,
          showOnHome: f.showOnHome,
          showOnChatSummary: f.showOnChatSummary,
          ...(f.type === "choice"
            ? {
                options: f.options
                  .split(/\n|,/)
                  .map((o) => o.trim())
                  .filter(Boolean),
              }
            : {}),
        })),
        campaigns: campaigns
          .split("\n")
          .map((c) => c.trim())
          .filter(Boolean),
        frequency,
        deadlineTime: deadlineTime || null,
      });
      if (!result.ok) return setError(t(`errors.${result.error}`));
      toast.success(t("saved"));
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-semibold">{t("templateTitle")}</h1>
        <p className="text-muted">{t("intro")}</p>
      </div>

      {teamChoices.length > 1 && (
        <Field label={t("team")} className="max-w-sm">
          <Select
            value={teamId}
            onChange={(e) => router.push(`/stats/template?team=${e.target.value}`)}
          >
            {teamChoices.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
          </Select>
        </Field>
      )}

      <Card className="flex flex-col gap-4">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 font-semibold">{t("fields")}</legend>
          {fields.map((f, i) => (
            <div key={f.key} className="flex flex-col gap-2 rounded-xl border border-line p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={f.label}
                  maxLength={60}
                  aria-label={t("fieldName")}
                  onChange={(e) =>
                    setFields((list) =>
                      list.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)),
                    )
                  }
                  className="min-w-40 flex-1"
                />
                <Select
                  value={f.type}
                  aria-label={t("fieldType")}
                  onChange={(e) =>
                    setFields((list) =>
                      list.map((x, j) =>
                        j === i ? { ...x, type: e.target.value as StatsFieldType } : x,
                      ),
                    )
                  }
                  className="w-auto"
                >
                  {STATS_FIELD_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {t(`types.${type}`)}
                    </option>
                  ))}
                </Select>
                <Select
                  value={f.aggregation}
                  aria-label={t("aggregation")}
                  onChange={(e) =>
                    setFields((list) =>
                      list.map((x, j) =>
                        j === i ? { ...x, aggregation: e.target.value as StatsAggregation } : x,
                      ),
                    )
                  }
                  className="w-auto"
                >
                  {STATS_AGGREGATIONS.map((a) => (
                    <option key={a} value={a}>
                      {t(`aggregations.${a}`)}
                    </option>
                  ))}
                </Select>
                <span className="flex">
                  <Button
                    size="icon"
                    variant="ghost"
                    disabled={i === 0}
                    onClick={() => moveField(i, -1)}
                    aria-label={t("moveUp")}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    disabled={i === fields.length - 1}
                    onClick={() => moveField(i, 1)}
                    aria-label={t("moveDown")}
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-red"
                    disabled={fields.length <= 1}
                    onClick={() => setFields((list) => list.filter((_, j) => j !== i))}
                    aria-label={t("removeField", { name: f.label })}
                  >
                    <X />
                  </Button>
                </span>
              </div>
              {f.type === "choice" && (
                <Textarea
                  rows={3}
                  value={f.options}
                  aria-label={t("choices")}
                  placeholder={t("choicesHint")}
                  onChange={(e) =>
                    setFields((list) =>
                      list.map((x, j) => (j === i ? { ...x, options: e.target.value } : x)),
                    )
                  }
                />
              )}
              <div className="flex flex-wrap gap-4">
                <Checkbox
                  label={t("required")}
                  checked={f.required}
                  onChange={(e) =>
                    setFields((list) =>
                      list.map((x, j) => (j === i ? { ...x, required: e.target.checked } : x)),
                    )
                  }
                />
                <Checkbox
                  label={t("showOnHome")}
                  checked={f.showOnHome}
                  onChange={(e) =>
                    setFields((list) =>
                      list.map((x, j) => (j === i ? { ...x, showOnHome: e.target.checked } : x)),
                    )
                  }
                />
                <Checkbox
                  label={t("showOnChatSummary")}
                  checked={f.showOnChatSummary}
                  onChange={(e) =>
                    setFields((list) =>
                      list.map((x, j) =>
                        j === i ? { ...x, showOnChatSummary: e.target.checked } : x,
                      ),
                    )
                  }
                />
              </div>
            </div>
          ))}
          <div>
            <Button
              size="sm"
              variant="secondary"
              disabled={fields.length >= 40}
              onClick={() =>
                setFields((list) => [
                  ...list,
                  {
                    key: statsKeyFromLabel(
                      t("newField"),
                      list.map((x) => x.key),
                    ),
                    label: t("newField"),
                    type: "number",
                    required: false,
                    options: "",
                    aggregation: "sum",
                    showOnHome: true,
                    showOnChatSummary: true,
                  },
                ])
              }
            >
              <Plus /> {t("addField")}
            </Button>
          </div>
        </fieldset>

        <Field label={t("campaigns")} hint={t("campaignsHint")}>
          <Textarea rows={3} value={campaigns} onChange={(e) => setCampaigns(e.target.value)} />
        </Field>

        <div className="flex flex-wrap gap-4">
          <Field label={t("frequency")} className="w-auto min-w-40">
            <Select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as StatsFrequency)}
            >
              {STATS_FREQUENCIES.map((f) => (
                <option key={f} value={f}>
                  {t(`frequencies.${f}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("deadline")} className="w-auto">
            <Input
              type="time"
              value={deadlineTime}
              onChange={(e) => setDeadlineTime(e.target.value)}
            />
          </Field>
        </div>

        {error && <ErrorText>{error}</ErrorText>}
        <Button size="lg" block disabled={pending} onClick={save}>
          <Save /> {t("save")}
        </Button>
      </Card>

      <Card className="flex flex-col gap-2">
        <CardTitle>{t("history")}</CardTitle>
        {history.length === 0 ? (
          <p className="text-muted">{t("noHistory")}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {history.map((v) => (
              <li key={v.version} className="flex items-center justify-between gap-2 text-sm">
                <span>
                  {t("historyEntry", {
                    version: v.version,
                    date: new Date(v.createdAt).toLocaleDateString(),
                  })}
                </span>
                <span className="text-muted">{v.createdBy ? (names[v.createdBy] ?? "") : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
