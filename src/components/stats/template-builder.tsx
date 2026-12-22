"use client";

import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ClipboardCheck,
  History,
  Plus,
  Save,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  saveLeadAllotmentsAction,
  saveStatsTemplateAction,
  setStatsTemplateArchivedAction,
} from "@/app/(app)/stats/actions";
import { StatsMessage } from "@/components/messages/stats-message";
import { DeleteForever } from "@/components/delete-forever";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Checkbox, ErrorText, Field, Input, Select, Textarea } from "@/components/ui/field";
import {
  DEFAULT_STATS_FIELDS,
  DEFAULT_STATS_VALIDATION_RULES,
  MAX_PRIMARY_FIELDS,
  STATS_AGGREGATIONS,
  STATS_CALC_FORMATS,
  STATS_FIELD_TYPES,
  STATS_FREQUENCIES,
  STATS_VALIDATION_KINDS,
  statsCardSnapshotFor,
  statsKeyFromLabel,
  unknownFormulaKeys,
  type StatsAggregation,
  type StatsCalcFormat,
  type StatsCalculatedField,
  type StatsFieldType,
  type StatsFrequency,
  type StatsTemplate,
  type StatsTemplateVersionSummary,
  type StatsValidationKind,
  type StatsValidationRule,
  STATS_CALC_ROLLUPS,
  isFormulaTemplate,
  type StatsCalcRollup,
} from "@/lib/stats";
import { ADS_CAMPAIGN_PRESET } from "@/lib/stats-presets";
import { FormulaMaker, formulaTokens } from "./formula-maker";
import type { StatsCardData } from "@/server/message-queries";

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

/** A validation rule drafted in the builder — `fields` is edited as one comma-
 * separated text box rather than a multi-select, to keep this screen simple. */
type RuleDraft =
  | { kind: "max"; field: string; mustNotExceed: string }
  | { kind: "sumEquals"; fields: string; total: string };

function toRuleDraft(r: StatsValidationRule): RuleDraft {
  return r.kind === "max" ? r : { kind: "sumEquals", fields: r.fields.join(", "), total: r.total };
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
  templates,
  template,
  history,
  names,
  roster,
  allotments,
  canReview,
  deleteForever = null,
}: {
  teamId: string;
  teamChoices: { id: string; name: string }[];
  /** Every template this team has (archived ones too), oldest first. */
  templates: { id: string; name: string; archived: boolean }[];
  /** The one being edited — `null` makes a new template. */
  template: StatsTemplate | null;
  history: StatsTemplateVersionSummary[];
  names: Record<string, string>;
  /** The team's active people, for "Leads per caller". */
  roster: { id: string; name: string }[];
  /** Leads already given to each caller for this template. */
  allotments: Record<string, number>;
  /** The team's HOD / Super Admin: sets leads and reviews / approves days. */
  canReview: boolean;
  /** Super Admin on an archived template: "yes" = may delete it forever; "hasStats" =
   * stats were sent against it, so it can only stay archived. */
  deleteForever?: "yes" | "hasStats" | null;
}) {
  const t = useTranslations("stats");
  const router = useRouter();
  // A team's very first template keeps the old default name; any later new one starts
  // empty, so it gets its own name ("Events") rather than a second "Daily Stats".
  const [name, setName] = useState(template?.name ?? (templates.length === 0 ? "Daily Stats" : ""));
  const [fields, setFields] = useState<FieldDraft[]>(
    (template?.fields ?? DEFAULT_STATS_FIELDS).map(toDraft),
  );
  const [campaigns, setCampaigns] = useState((template?.campaigns ?? []).join("\n"));
  const [frequency, setFrequency] = useState<StatsFrequency>(template?.frequency ?? "daily");
  const [deadlineTime, setDeadlineTime] = useState(template?.deadlineTime ?? "");
  const [askTime, setAskTime] = useState(template?.askTime ?? "");
  const [autoApproveTime, setAutoApproveTime] = useState(template?.autoApproveTime ?? "");
  const [rules, setRules] = useState<RuleDraft[]>(
    (template?.validationRules ?? DEFAULT_STATS_VALIDATION_RULES).map(toRuleDraft),
  );
  // Old "A ÷ B" columns open as the same formula ("connected / calls_done", as a %).
  const [calculatedFields, setCalculatedFields] = useState<StatsCalculatedField[]>(() =>
    (template?.calculatedFields ?? []).map((c) =>
      c.formula ? c : { ...c, formula: `${c.numerator} / ${c.denominator}` },
    ),
  );
  const hasKey = (k: string) => fields.some((f) => f.key === k);
  const [leadCalls, setLeadCalls] = useState(
    template?.leadFields.callsField ??
      ((template?.fields ?? DEFAULT_STATS_FIELDS).some((f) => f.key === "calls_done")
        ? "calls_done"
        : ""),
  );
  const [leadConverted, setLeadConverted] = useState(
    template?.leadFields.convertedField ??
      ((template?.fields ?? DEFAULT_STATS_FIELDS).some((f) => f.key === "paid") ? "paid" : ""),
  );
  // An event (owner, 2026-12-12): its own days and the people picked to call for it.
  const [startDate, setStartDate] = useState(template?.startDate ?? "");
  const [endDate, setEndDate] = useState(template?.endDate ?? "");
  const [startTime, setStartTime] = useState(template?.startTime ?? "");
  const [endTime, setEndTime] = useState(template?.endTime ?? "");
  const [callerIds, setCallerIds] = useState<string[]>(template?.callerIds ?? []);
  const [note, setNote] = useState(template?.note ?? "");
  const toggleCaller = (id: string, on: boolean) =>
    setCallerIds((list) => (on ? [...list, id] : list.filter((x) => x !== id)));
  // Leads typed right next to each picked caller (owner, 2026-12-12: "after clicking
  // that person, enter the leads there only") — saved together with the template.
  const [leads, setLeads] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(allotments).map(([id, n]) => [id, n ? String(n) : ""])),
  );
  const leadsOf = (id: string) => {
    const n = Number(leads[id]);
    return callerIds.includes(id) && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  };
  const totalLeads = callerIds.reduce((sum, id) => sum + leadsOf(id), 0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const primaryCount = fields.filter((f) => f.showOnChatSummary).length;
  // A template with formulas (Ads) picks freely what its chat summary shows; the
  // 3-field limit is only for the short calling card (owner, 2026-12-22).
  const freeSummary = isFormulaTemplate(
    calculatedFields.map((c) => ({ ...c, formula: (c.formula ?? "").trim() || undefined })),
  );

  // The Ads team's campaign sheet as a starting point (only fills the form; Save saves).
  const isAdsTeam = /^ads$/i.test((teamChoices.find((x) => x.id === teamId)?.name ?? "").trim());
  function useAdsPreset() {
    // On a template that already has entries, a column with the same name keeps its
    // own key, so numbers already sent still line up (the live Ads template's "Amount
    // Spent" is stored as calls_done).
    const rename: Record<string, string> = {};
    for (const p of ADS_CAMPAIGN_PRESET.fields) {
      const same = fields.find((f) => f.label.trim().toLowerCase() === p.label.toLowerCase());
      if (same) rename[p.key] = same.key;
    }
    const keyOf = (k: string) => rename[k] ?? k;
    const reword = (formula: string) =>
      formulaTokens(formula)
        .map((tok) => keyOf(tok))
        .join(" ");
    if (template) setName((n) => n.trim() || ADS_CAMPAIGN_PRESET.name);
    else setName(ADS_CAMPAIGN_PRESET.name);
    setFields(ADS_CAMPAIGN_PRESET.fields.map((f) => toDraft({ ...f, key: keyOf(f.key) })));
    setCampaigns((c) => (template && c.trim() ? c : ADS_CAMPAIGN_PRESET.campaigns.join("\n")));
    setCalculatedFields(
      ADS_CAMPAIGN_PRESET.calculatedFields.map((c) => ({
        ...c,
        formula: reword(c.formula ?? ""),
      })),
    );
    setRules([]);
    setLeadCalls("");
    setLeadConverted("");
    setError(null);
  }

  // A representative, made-up-but-labelled preview of the chat card this template would
  // produce — never real data, just illustrating the shape so the HOD can see collapsed
  // vs. expanded (via StatsMessage's own "Show more") before saving.
  const draftFields = fields.map((f) => ({
    key: f.key,
    label: f.label,
    type: f.type,
    required: f.required,
    options:
      f.type === "choice"
        ? f.options
            .split(/\n|,/)
            .map((o) => o.trim())
            .filter(Boolean)
        : undefined,
    aggregation: f.aggregation,
    showOnHome: f.showOnHome,
    showOnChatSummary: f.showOnChatSummary,
  }));
  const sampleValues: Record<string, string | number> = {};
  // Believable example numbers (owner, 2026-12-18: "10" everywhere made the worked-out
  // ones look like nonsense), guessed from each field's name.
  for (const [i, f] of draftFields.entries()) {
    const name = f.label.toLowerCase();
    if (f.type === "choice") sampleValues[f.key] = f.options?.[0] ?? "";
    else if (f.type === "text") sampleValues[f.key] = "Example note";
    else if (f.type === "money" || /spent|amount|cost|budget/.test(name))
      sampleValues[f.key] = 25000;
    else if (/lead|call|reach|click|view/.test(name)) sampleValues[f.key] = 120;
    else if (/paid|sale|convert|join|interest/.test(name)) sampleValues[f.key] = 3 + (i % 3);
    else sampleValues[f.key] = 12;
  }
  const previewCard: StatsCardData = {
    reportingDate: new Date().toISOString().slice(0, 10),
    campaign:
      campaigns
        .split("\n")
        .map((c) => c.trim())
        .filter(Boolean)[0] ?? "",
    isCorrection: false,
    teamName: teamChoices.find((x) => x.id === teamId)?.name ?? "",
    templateName: name,
    values: statsCardSnapshotFor(draftFields, calculatedFields, sampleValues),
  };

  const moveField = (i: number, by: number) =>
    setFields((list) => {
      const next = [...list];
      const [f] = next.splice(i, 1);
      next.splice(i + by, 0, f!);
      return next;
    });

  function save() {
    setError(null);
    if (!freeSummary && primaryCount > MAX_PRIMARY_FIELDS) return setError(t("tooManyPrimary"));
    if (!name.trim()) return setError(t("nameRequired"));
    const fieldKeys = fields.map((f) => f.key);
    const badCalc = calculatedFields.find(
      (c, i) =>
        !(c.formula ?? "").trim() ||
        unknownFormulaKeys(
          c,
          fieldKeys,
          calculatedFields.slice(0, i).map((x) => x.key),
        )?.length !== 0,
    );
    if (badCalc) return setError(t("calcFix", { name: badCalc.label }));
    if (startDate && endDate && endDate < startDate) return setError(t("eventDatesInvalid"));
    if (startDate && endDate === startDate && startTime && endTime && endTime <= startTime) {
      return setError(t("eventTimesInvalid"));
    }
    startTransition(async () => {
      const result = await saveStatsTemplateAction(teamId, template?.id ?? null, {
        name,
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
        askTime: askTime || null,
        autoApproveTime: autoApproveTime || null,
        validationRules: rules.map((r): StatsValidationRule =>
          r.kind === "max"
            ? r
            : {
                kind: "sumEquals",
                fields: r.fields
                  .split(",")
                  .map((k) => k.trim())
                  .filter(Boolean),
                total: r.total,
              },
        ),
        calculatedFields: calculatedFields.map((c) => ({
          key: c.key,
          label: c.label.trim() || c.key,
          format: c.format,
          formula: (c.formula ?? "").trim(),
          ...(c.rollup === "average" ? { rollup: "average" as const } : {}),
          ...(c.showOnChatSummary === false ? { showOnChatSummary: false } : {}),
          ...(c.hiddenInChat ? { hiddenInChat: true } : {}),
        })),
        startDate: startDate || null,
        endDate: endDate || null,
        startTime: (startDate && startTime) || null,
        endTime: (endDate && endTime) || null,
        callerIds,
        note: note.trim() || null,
        leadFields: {
          callsField: leadCalls && hasKey(leadCalls) ? leadCalls : null,
          convertedField: leadConverted && hasKey(leadConverted) ? leadConverted : null,
        },
      });
      if (!result.ok) return setError(t(`errors.${result.error}`));
      const savedId = template?.id ?? result.id;
      const leadsChanged = roster.some((p) => leadsOf(p.id) !== (allotments[p.id] ?? 0));
      if (canReview && savedId && leadsChanged) {
        const saved = await saveLeadAllotmentsAction(
          savedId,
          roster.map((p) => ({ employeeId: p.id, leads: leadsOf(p.id) })),
        );
        if (!saved.ok) toast.error(t("leadsNotSaved"));
      }
      toast.success(t("saved"));
      // A brand-new template: open it, so the next save is a new version of it.
      if (!template && result.id) router.push(`${base}&template=${result.id}`);
      else router.refresh();
    });
  }

  const base = `/stats/template?team=${teamId}`;

  function setArchived(archived: boolean) {
    if (!template) return;
    startTransition(async () => {
      const result = await setStatsTemplateArchivedAction(template.id, archived);
      if (!result.ok) {
        toast.error(t(`errors.${result.error}`));
        return;
      }
      toast.success(t(archived ? "archivedDone" : "restoredDone"));
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{t("templateTitle")}</h1>
          <p className="text-muted">{t("intro")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" asChild>
            <Link href={`/stats/template?team=${teamId}&view=history`}>
              <History /> {t("templateHistory")}
            </Link>
          </Button>
          {canReview && (
            <Button variant="secondary" asChild>
              <Link
                href={`/stats/review?team=${teamId}${template ? `&template=${template.id}` : ""}`}
              >
                <ClipboardCheck /> {t("review")}
              </Link>
            </Button>
          )}
        </div>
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

      {/* The team's templates (owner, 2026-12-12: several per team), plus a new one. */}
      <nav aria-label={t("templates")} className="flex flex-wrap items-center gap-2">
        {templates.map((x) => {
          const current = x.id === template?.id;
          return (
            <Link
              key={x.id}
              href={`${base}&template=${x.id}`}
              aria-current={current ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-1.5 rounded-xl border px-4 text-sm font-semibold transition-colors",
                current
                  ? "border-ink bg-ink text-ink-foreground"
                  : "border-line bg-surface text-text hover:border-ink",
                x.archived && !current && "text-muted line-through",
              )}
            >
              {x.name}
              {x.archived && <span className="sr-only"> ({t("archived")})</span>}
            </Link>
          );
        })}
        <Link
          href={`${base}&template=new`}
          aria-current={template ? undefined : "page"}
          className={cn(
            "flex min-h-11 items-center gap-1.5 rounded-xl border border-dashed px-4 text-sm font-semibold transition-colors",
            template
              ? "border-line text-ink hover:border-ink"
              : "border-ink bg-ink text-ink-foreground",
          )}
        >
          <Plus className="size-4" aria-hidden /> {t("newTemplate")}
        </Link>
      </nav>

      {template?.archived && (
        <p className="rounded-xl border border-line bg-sunken px-4 py-3 text-sm text-muted">
          {t("archivedNote")}
        </p>
      )}

      <Card className="flex flex-col gap-4">
        {isAdsTeam && (
          <div className="border-focus/30 bg-focus/5 flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3">
            <p className="min-w-48 flex-1 text-sm">
              {t(template ? "adsPresetHintExisting" : "adsPresetHint")}
            </p>
            <Button type="button" size="sm" variant="secondary" onClick={useAdsPreset}>
              {t("adsPreset")}
            </Button>
          </div>
        )}
        <Field
          label={t(isAdsTeam ? "campaignName" : "name")}
          hint={t(isAdsTeam ? "campaignNameHint" : "nameHint")}
          className="max-w-lg"
        >
          <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        </Field>

        <fieldset className="flex flex-col gap-3 rounded-xl border border-line p-3">
          <legend className="px-1 font-semibold">
            {t(isAdsTeam ? "campaignDates" : "eventTitle")}
          </legend>
          <p className="-mt-1 text-sm text-muted">
            {t(isAdsTeam ? "campaignDatesHint" : "eventHint")}
          </p>
          <div className="flex flex-wrap gap-4">
            <Field label={t("startDate")} className="w-auto">
              <Input
                type="date"
                value={startDate}
                max={endDate || undefined}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </Field>
            <Field label={t("startTime")} className="w-auto">
              <Input
                type="time"
                value={startTime}
                disabled={!startDate}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </Field>
            <Field label={t("endDate")} className="w-auto">
              <Input
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </Field>
            <Field label={t("endTime")} className="w-auto">
              <Input
                type="time"
                value={endTime}
                disabled={!endDate}
                onChange={(e) => setEndTime(e.target.value)}
              />
            </Field>
          </div>
          <p className="text-sm text-muted">{t("eventTimesHint")}</p>
          {isAdsTeam && (
            <Field label={t("campaignNote")} hint={t("campaignNoteHint")}>
              <Textarea
                rows={3}
                maxLength={1000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </Field>
          )}
          {/* Ads campaigns: everyone in the team sends them, no callers or leads. */}
          <div className={cn("flex flex-col gap-1", isAdsTeam && "hidden")}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium">
                {t("callers")}{" "}
                <span className="font-normal text-muted">
                  {callerIds.length === 0
                    ? t("callersEveryone")
                    : t("callersCount", { count: callerIds.length })}
                </span>
              </p>
              <span className="flex gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setCallerIds(roster.map((p) => p.id))}
                >
                  {t("selectAll")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setCallerIds([])}>
                  {t("clearAll")}
                </Button>
              </span>
            </div>
            <p className="text-sm text-muted">{t("callersHint")}</p>
            <div className="flex flex-col divide-y divide-line">
              {roster.map((p) => {
                const picked = callerIds.includes(p.id);
                return (
                  <div key={p.id} className="flex min-h-12 items-center justify-between gap-2">
                    <Checkbox
                      label={p.name}
                      checked={picked}
                      onChange={(e) => toggleCaller(p.id, e.target.checked)}
                      className="min-w-0 flex-1"
                    />
                    {picked &&
                      (canReview ? (
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          placeholder={t("leads")}
                          aria-label={t("leadsFor", { name: p.name })}
                          value={leads[p.id] ?? ""}
                          onChange={(e) => setLeads((d) => ({ ...d, [p.id]: e.target.value }))}
                          className="w-28 text-right"
                        />
                      ) : (
                        <span className="text-sm text-muted tabular-nums">
                          {t("leadsCount", { count: allotments[p.id] ?? 0 })}
                        </span>
                      ))}
                  </div>
                );
              })}
            </div>
            {callerIds.length > 0 && (
              <p className="flex items-center justify-between rounded-xl bg-sunken px-3 py-2 font-semibold">
                <span>{t("totalLeads")}</span>
                <span className="tabular-nums">
                  {canReview
                    ? totalLeads
                    : callerIds.reduce((sum, id) => sum + (allotments[id] ?? 0), 0)}
                </span>
              </p>
            )}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 font-semibold">
            {t(isAdsTeam ? "adsFieldsTitle" : "fields")}
          </legend>
          <p className="-mt-1 text-sm text-muted">
            {t(
              isAdsTeam
                ? freeSummary
                  ? "adsFieldsHintFree"
                  : "adsFieldsHint"
                : "showOnChatSummaryHint",
            )}
          </p>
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
                  className={cn("w-auto", isAdsTeam && "hidden")}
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
                  onChange={(e) => {
                    if (!freeSummary && e.target.checked && primaryCount >= MAX_PRIMARY_FIELDS) {
                      toast.error(t("tooManyPrimary"));
                      return;
                    }
                    setFields((list) =>
                      list.map((x, j) =>
                        j === i ? { ...x, showOnChatSummary: e.target.checked } : x,
                      ),
                    );
                  }}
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
                    // Ticked only while there's room: a 4th ticked field used to make
                    // Save fail with "Pick at most 3" (Ads team, 2026-12-22).
                    showOnChatSummary:
                      freeSummary ||
                      list.filter((x) => x.showOnChatSummary).length < MAX_PRIMARY_FIELDS,
                  },
                ])
              }
            >
              <Plus /> {t("addField")}
            </Button>
          </div>
        </fieldset>

        <fieldset className={cn("flex flex-col gap-2", isAdsTeam && "hidden")}>
          <legend className="mb-1 font-semibold">{t("validationRules")}</legend>
          <p className="-mt-1 text-sm text-muted">{t("validationRulesHint")}</p>
          {rules.map((r, i) => (
            <div key={i} className="flex flex-col gap-2 rounded-xl border border-line p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={r.kind}
                  aria-label={t("ruleField")}
                  className="w-auto"
                  onChange={(e) => {
                    const kind = e.target.value as StatsValidationKind;
                    setRules((list) =>
                      list.map((x, j) =>
                        j === i
                          ? kind === "max"
                            ? {
                                kind: "max" as const,
                                field: fields[0]?.key ?? "",
                                mustNotExceed: fields[1]?.key ?? fields[0]?.key ?? "",
                              }
                            : {
                                kind: "sumEquals" as const,
                                fields: "",
                                total: fields[0]?.key ?? "",
                              }
                          : x,
                      ),
                    );
                  }}
                >
                  {STATS_VALIDATION_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {t(`ruleKinds.${k}`)}
                    </option>
                  ))}
                </Select>
                <Button
                  size="icon"
                  variant="ghost"
                  className="text-red"
                  onClick={() => setRules((list) => list.filter((_, j) => j !== i))}
                  aria-label={t("removeRule")}
                >
                  <X />
                </Button>
              </div>
              {r.kind === "max" ? (
                <div className="flex flex-wrap gap-2">
                  <Field label={t("ruleField")} className="w-auto min-w-40">
                    <Select
                      value={r.field}
                      onChange={(e) =>
                        setRules((list) =>
                          list.map((x, j) =>
                            j === i && x.kind === "max" ? { ...x, field: e.target.value } : x,
                          ),
                        )
                      }
                    >
                      {fields.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={t("ruleMustNotExceed")} className="w-auto min-w-40">
                    <Select
                      value={r.mustNotExceed}
                      onChange={(e) =>
                        setRules((list) =>
                          list.map((x, j) =>
                            j === i && x.kind === "max"
                              ? { ...x, mustNotExceed: e.target.value }
                              : x,
                          ),
                        )
                      }
                    >
                      {fields.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Field label={t("ruleFields")} className="min-w-52 flex-1">
                    <Input
                      value={r.fields}
                      placeholder="connected, not_connected"
                      onChange={(e) =>
                        setRules((list) =>
                          list.map((x, j) =>
                            j === i && x.kind === "sumEquals"
                              ? { ...x, fields: e.target.value }
                              : x,
                          ),
                        )
                      }
                    />
                  </Field>
                  <Field label={t("ruleTotal")} className="w-auto min-w-40">
                    <Select
                      value={r.total}
                      onChange={(e) =>
                        setRules((list) =>
                          list.map((x, j) =>
                            j === i && x.kind === "sumEquals" ? { ...x, total: e.target.value } : x,
                          ),
                        )
                      }
                    >
                      {fields.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
              )}
            </div>
          ))}
          <div>
            <Button
              size="sm"
              variant="secondary"
              disabled={rules.length >= 20}
              onClick={() =>
                setRules((list) => [
                  ...list,
                  {
                    kind: "max",
                    field: fields[0]?.key ?? "",
                    mustNotExceed: fields[1]?.key ?? fields[0]?.key ?? "",
                  },
                ])
              }
            >
              <Plus /> {t("addRule")}
            </Button>
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 font-semibold">
            {t(isAdsTeam ? "adsFormulas" : "calculatedFields")}
          </legend>
          <p className="-mt-1 text-sm text-muted">
            {t(isAdsTeam ? "adsFormulasHint" : "calculatedFieldsHint")}
          </p>
          {calculatedFields.map((c, i) => {
            const unknown = unknownFormulaKeys(
              c,
              fields.map((f) => f.key),
              calculatedFields.slice(0, i).map((x) => x.key),
            );
            const usable = [
              ...fields.map((f) => ({ key: f.key, label: f.label })),
              ...calculatedFields.slice(0, i).map((x) => ({ key: x.key, label: x.label })),
            ];
            const update = (patch: Partial<StatsCalculatedField>) =>
              setCalculatedFields((list) => list.map((x, j) => (j === i ? { ...x, ...patch } : x)));
            const readable = formulaTokens(c.formula ?? "")
              .map(
                (tok) =>
                  usable.find((u) => u.key === tok)?.label ??
                  ({ "*": "×", "/": "÷", "-": "−" } as Record<string, string>)[tok] ??
                  tok,
              )
              .join(" ");
            const body = (
              <>
                <div className="flex flex-wrap items-end gap-2">
                  <Field
                    label={t(isAdsTeam ? "adsFormulaName" : "calcLabel")}
                    className="min-w-40 flex-1"
                  >
                    <Input
                      value={c.label}
                      maxLength={60}
                      onChange={(e) => update({ label: e.target.value })}
                    />
                  </Field>
                  <Field
                    label={t(isAdsTeam ? "adsFormulaShowAs" : "calcFormat")}
                    className="w-auto min-w-44"
                  >
                    <Select
                      value={c.format}
                      onChange={(e) => update({ format: e.target.value as StatsCalcFormat })}
                    >
                      {STATS_CALC_FORMATS.map((f) => (
                        <option key={f} value={f}>
                          {t(`calcFormats.${f}`)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-red"
                    onClick={() => setCalculatedFields((list) => list.filter((_, j) => j !== i))}
                    aria-label={t("removeCalculated")}
                  >
                    <X />
                  </Button>
                </div>
                {isAdsTeam ? (
                  <FormulaMaker
                    formula={c.formula ?? ""}
                    usable={usable}
                    formulaKeys={calculatedFields.slice(0, i).map((x) => x.key)}
                    problem={
                      unknown === null
                        ? t("calcFormulaBroken")
                        : unknown.length > 0
                          ? t("calcFormulaUnknown", { names: unknown.join(", ") })
                          : null
                    }
                    onChange={(formula) => update({ formula })}
                  />
                ) : (
                  <>
                    <Field label={t("calcFormula")}>
                      <Input
                        value={c.formula ?? ""}
                        maxLength={300}
                        spellCheck={false}
                        placeholder="amount_spent / leads"
                        className={cn("font-mono", unknown?.length !== 0 && "border-red")}
                        onChange={(e) => update({ formula: e.target.value })}
                      />
                    </Field>
                    <p
                      className={cn(
                        "text-xs",
                        unknown === null || unknown.length > 0 ? "text-red" : "text-muted",
                      )}
                    >
                      {unknown === null
                        ? t("calcFormulaBroken")
                        : unknown.length > 0
                          ? t("calcFormulaUnknown", { names: unknown.join(", ") })
                          : `${c.key} = ${c.formula}`}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-muted">{t("calcInsert")}</span>
                      {usable.map((u) => (
                        <button
                          key={u.key}
                          type="button"
                          title={u.label}
                          onClick={() =>
                            update({
                              formula: `${(c.formula ?? "").trimEnd()} ${u.key}`.trimStart(),
                            })
                          }
                          className="min-h-8 rounded-full border border-line bg-sunken px-2.5 font-mono text-xs hover:bg-surface"
                        >
                          {u.key}
                        </button>
                      ))}
                      {["+", "−", "×", "÷", "(", ")"].map((op) => (
                        <button
                          key={op}
                          type="button"
                          onClick={() =>
                            update({
                              formula: `${(c.formula ?? "").trimEnd()} ${
                                { "−": "-", "×": "*", "÷": "/" }[op] ?? op
                              }`.trimStart(),
                            })
                          }
                          className="min-h-8 min-w-8 rounded-full border border-line bg-surface px-2 text-sm font-semibold hover:bg-sunken"
                        >
                          {op}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {isAdsTeam && (
                  <div className="flex flex-wrap items-end gap-4">
                    <Field label={t("calcRollup")} className="w-auto min-w-56">
                      <Select
                        value={c.rollup ?? "totals"}
                        onChange={(e) =>
                          update({
                            rollup:
                              e.target.value === "average"
                                ? "average"
                                : (undefined as StatsCalcRollup | undefined),
                          })
                        }
                      >
                        {STATS_CALC_ROLLUPS.map((r) => (
                          <option key={r} value={r}>
                            {t(`calcRollups.${r}`)}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label={t("calcInChat")} className="w-auto min-w-56">
                      <Select
                        value={
                          c.hiddenInChat ? "hide" : c.showOnChatSummary === false ? "more" : "show"
                        }
                        onChange={(e) =>
                          update(
                            e.target.value === "hide"
                              ? { hiddenInChat: true, showOnChatSummary: false }
                              : e.target.value === "more"
                                ? { hiddenInChat: undefined, showOnChatSummary: false }
                                : { hiddenInChat: undefined, showOnChatSummary: undefined },
                          )
                        }
                      >
                        {(["show", "more", "hide"] as const).map((v) => (
                          <option key={v} value={v}>
                            {t(`calcInChatChoices.${v}`)}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>
                )}
              </>
            );
            // Ads: each formula folds to one line ("CPL = Amount Spent ÷ Leads"), so the
            // page isn't one long scroll (owner, 2026-12-22). A new, empty one opens.
            return isAdsTeam ? (
              <details
                key={i}
                open={!(c.formula ?? "").trim() || undefined}
                className="group rounded-xl border border-line"
              >
                <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 py-2 [&::-webkit-details-marker]:hidden">
                  <ChevronDown
                    className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180"
                    aria-hidden
                  />
                  <span className="font-semibold">{c.label}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-muted">
                    {readable ? `= ${readable}` : t("formulaEmpty")}
                  </span>
                  {c.rollup === "average" && (
                    <span className="shrink-0 rounded-full bg-sunken px-2 text-xs text-muted">
                      {t("calcRollupAverageTag")}
                    </span>
                  )}
                  {(c.hiddenInChat || c.showOnChatSummary === false) && (
                    <span className="shrink-0 rounded-full bg-sunken px-2 text-xs text-muted">
                      {t(c.hiddenInChat ? "calcHiddenTag" : "calcMoreTag")}
                    </span>
                  )}
                </summary>
                <div className="flex flex-col gap-2 border-t border-line p-3">{body}</div>
              </details>
            ) : (
              <div key={i} className="flex flex-col gap-2 rounded-xl border border-line p-3">
                {body}
              </div>
            );
          })}
          <div>
            <Button
              size="sm"
              variant="secondary"
              disabled={calculatedFields.length >= 20}
              onClick={() =>
                setCalculatedFields((list) => [
                  ...list,
                  {
                    key: statsKeyFromLabel("calc", [
                      ...list.map((x) => x.key),
                      ...fields.map((f) => f.key),
                    ]),
                    label: t(isAdsTeam ? "adsNewFormula" : "calcLabel"),
                    format: "number",
                    formula: "",
                  },
                ])
              }
            >
              <Plus /> {t(isAdsTeam ? "adsAddFormula" : "addCalculated")}
            </Button>
          </div>
        </fieldset>

        <fieldset className={cn("flex flex-col gap-2", isAdsTeam && "hidden")}>
          <legend className="mb-1 font-semibold">{t("leads")}</legend>
          <p className="-mt-1 text-sm text-muted">{t("leadFieldsHint")}</p>
          <div className="flex flex-wrap gap-4">
            <Field label={t("leadCallsField")} className="w-auto min-w-48">
              <Select value={leadCalls} onChange={(e) => setLeadCalls(e.target.value)}>
                <option value="">{t("leadFieldNone")}</option>
                {fields.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("leadConvertedField")} className="w-auto min-w-48">
              <Select value={leadConverted} onChange={(e) => setLeadConverted(e.target.value)}>
                <option value="">{t("leadFieldNone")}</option>
                {fields.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </fieldset>

        <Field
          label={t(isAdsTeam ? "campaignParts" : "campaigns")}
          hint={t(isAdsTeam ? "campaignPartsHint" : "campaignsHint")}
        >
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
          <Field label={t("askTime")} className="w-auto">
            <Input type="time" value={askTime} onChange={(e) => setAskTime(e.target.value)} />
          </Field>
          <Field label={t("deadline")} className="w-auto">
            <Input
              type="time"
              value={deadlineTime}
              onChange={(e) => setDeadlineTime(e.target.value)}
            />
          </Field>
          <Field label={t("autoApproveTime")} className="w-auto">
            <Input
              type="time"
              value={autoApproveTime}
              onChange={(e) => setAutoApproveTime(e.target.value)}
            />
          </Field>
        </div>
        <p className="-mt-2 text-sm text-muted">
          {t(isAdsTeam ? "adsAskAutoHint" : "askAutoHint")}
        </p>

        {error && <ErrorText>{error}</ErrorText>}
        <Button size="lg" block disabled={pending} onClick={save}>
          <Save /> {t("save")}
        </Button>
        {template && (
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => setArchived(!template.archived)}
            className="self-start"
          >
            {template.archived ? <ArchiveRestore /> : <Archive />}
            {t(template.archived ? "restore" : "archive")}
          </Button>
        )}
        {template && deleteForever === "yes" && (
          <div className="flex">
            <DeleteForever
              kind="statsTemplate"
              id={template.id}
              name={template.name}
              onDone={() => router.push(base)}
            />
          </div>
        )}
        {template && deleteForever === "hasStats" && (
          <p className="text-sm text-muted">{t("cantDeleteHasStats")}</p>
        )}
      </Card>

      <Card className="flex flex-col gap-2">
        <CardTitle>{t("cardPreview")}</CardTitle>
        <p className="-mt-1 text-sm text-muted">
          {t(isAdsTeam ? "adsCardPreviewHint" : "cardPreviewHint")}
        </p>
        <div
          className="flex flex-col items-start gap-1 rounded-2xl border border-line p-3 sm:p-4"
          style={{
            background:
              "radial-gradient(rgb(87 127 156 / 0.16) 1.2px, transparent 1.6px) 0 0 / 18px 18px, #faf5ec",
          }}
        >
          <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-muted shadow-xs">
            {t("cardPreviewTag")}
          </span>
          <div className="w-full max-w-md">
            <StatsMessage stats={previewCard} defaultExpanded />
          </div>
        </div>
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
                    // One fixed format (India), so the server and the browser print the same date.
                    date: new Date(v.createdAt).toLocaleDateString("en-IN", {
                      timeZone: "Asia/Kolkata",
                    }),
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
