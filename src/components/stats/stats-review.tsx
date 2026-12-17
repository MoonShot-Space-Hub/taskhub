"use client";

import { CheckCircle2, LockOpen, Save, Settings2, UserX, UserCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  reviewerSaveStatsAction,
  setStatsDayApprovedAction,
  setStatsLeaveAction,
} from "@/app/(app)/stats/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { STATS_APPROVAL_FROM, statsDayLabel } from "@/lib/stats-dates";
import type { StatsField } from "@/lib/stats";
import { cn } from "@/lib/utils";
import type { StatsDayReview, StatsDayReviewRow } from "@/server/stats";

type Draft = Record<string, string>;

function toDraft(fields: StatsField[], values: StatsDayReviewRow["values"]): Draft {
  return Object.fromEntries(
    fields.map((f) => [f.key, values?.[f.key] === undefined ? "" : String(values[f.key])]),
  );
}

/**
 * The HOD's daily check of a team's stats (owner, 2026-12-12): every person on the team
 * gets a row — what they sent (editable), "Not reported", or "On leave" — then one
 * "Approve this day" shares it with Management. An approved day is locked until the HOD
 * reopens it. Mirrors Sagar's own call report ("NOT REPORTED" / "ON LEAVE").
 */
export function StatsReview({
  teamId,
  teamChoices,
  today,
  date,
  review,
  names,
}: {
  teamId: string;
  teamChoices: { id: string; name: string }[];
  today: string;
  date: string;
  review: StatsDayReview | null;
  names: Record<string, string>;
}) {
  const t = useTranslations("stats");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const fields = review?.template.fields ?? [];
  // The day shown: an event's review stays inside its own dates.
  const day = review?.date ?? date;
  const event = review?.template;
  const dayMax = event?.endDate && event.endDate < today ? event.endDate : today;
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries((review?.rows ?? []).map((r) => [r.employeeId, toDraft(fields, r.values)])),
  );
  const [savedDrafts, setSavedDrafts] = useState(drafts);

  function go(next: { team?: string; template?: string; date?: string; campaign?: string }) {
    const params = new URLSearchParams();
    params.set("team", next.team ?? teamId);
    const template = next.team ? undefined : (next.template ?? review?.template.id);
    if (template) params.set("template", template);
    params.set("date", next.date ?? day);
    const campaign = next.template || next.team ? undefined : (next.campaign ?? review?.campaign);
    if (campaign) params.set("campaign", campaign);
    router.push(`/stats/review?${params.toString()}`);
  }

  const labelOf = (key: string) => fields.find((f) => f.key === key)?.label ?? key;
  const errorText = (error: string, field?: string) =>
    field ? t(`errors.${error}Field`, { field: labelOf(field) }) : t(`errors.${error}`);

  function saveRow(employeeId: string) {
    if (!review) return;
    startTransition(async () => {
      const result = await reviewerSaveStatsAction({
        templateId: review.template.id,
        employeeId,
        reportingDate: day,
        campaign: review.campaign,
        values: drafts[employeeId] ?? {},
      });
      if (!result.ok) {
        toast.error(errorText(result.error, result.field));
        return;
      }
      setSavedDrafts((s) => ({ ...s, [employeeId]: drafts[employeeId]! }));
      toast.success(t("rowSaved", { name: names[employeeId] ?? "" }));
      router.refresh();
    });
  }

  function setLeave(employeeId: string, onLeave: boolean) {
    startTransition(async () => {
      const result = await setStatsLeaveAction(teamId, employeeId, day, onLeave);
      if (!result.ok) {
        toast.error(errorText(result.error));
        return;
      }
      router.refresh();
    });
  }

  function setApproved(approve: boolean) {
    if (!review) return;
    const unsaved = review.rows.some(
      (r) => JSON.stringify(drafts[r.employeeId]) !== JSON.stringify(savedDrafts[r.employeeId]),
    );
    if (approve && unsaved) {
      toast.error(t("saveFirst"));
      return;
    }
    startTransition(async () => {
      const result = await setStatsDayApprovedAction(review.template.id, day, approve);
      if (!result.ok) {
        toast.error(errorText(result.error));
        return;
      }
      toast.success(t(approve ? "approvedDone" : "reopenedDone"));
      router.refresh();
    });
  }

  const locked = review?.locked ?? false;
  const reported = review?.rows.filter((r) => r.values).length ?? 0;
  const onLeave = review?.rows.filter((r) => r.onLeave).length ?? 0;
  const showLeads = review?.rows.some((r) => r.leads !== null) ?? false;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{t("reviewTitle")}</h1>
          <p className="text-muted">{t("reviewIntro")}</p>
          {event && (event.startDate || event.endDate) && (
            <p className="mt-1 text-sm font-semibold">
              {t("eventRange", {
                name: event.name,
                from: event.startDate ? statsDayLabel(event.startDate) : "…",
                to: event.endDate ? statsDayLabel(event.endDate) : "…",
              })}
            </p>
          )}
        </div>
        <Button variant="secondary" asChild>
          <Link
            href={`/stats/template?team=${teamId}${review ? `&template=${review.template.id}` : ""}`}
          >
            <Settings2 /> {t("templateTitle")}
          </Link>
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        {teamChoices.length > 1 && (
          <Field label={t("team")} className="w-auto min-w-40">
            <Select value={teamId} onChange={(e) => go({ team: e.target.value })}>
              {teamChoices.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {review && review.templates.length > 1 && (
          <Field label={t("statsFor")} className="w-auto min-w-40">
            <Select value={review.template.id} onChange={(e) => go({ template: e.target.value })}>
              {review.templates.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                  {x.archived ? ` (${t("archived")})` : ""}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label={t("reviewDate")} className="w-auto">
          <Input
            type="date"
            value={day}
            min={event?.startDate ?? undefined}
            max={dayMax}
            onChange={(e) => e.target.value && go({ date: e.target.value })}
          />
        </Field>
        {review && review.template.campaigns.length > 0 && (
          <Field label={t("campaign")} className="w-auto min-w-40">
            <Select value={review.campaign} onChange={(e) => go({ campaign: e.target.value })}>
              {review.template.campaigns.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>

      {!review ? (
        <Card>
          <p className="text-muted">{t("noTemplateForTeam")}</p>
        </Card>
      ) : (
        <>
          <Card
            className={cn(
              "flex flex-wrap items-center justify-between gap-3 border-l-4",
              locked || review.preApproval ? "border-l-green" : "border-l-haldi",
            )}
          >
            <div>
              <p className="font-semibold">
                {review.preApproval
                  ? t("preApprovalNote", {
                      date: statsDayLabel(STATS_APPROVAL_FROM),
                    })
                  : review.approval
                    ? t("approvedBy", {
                        name: names[review.approval.approvedBy] ?? "",
                        time: new Date(review.approval.approvedAt).toLocaleString("en-IN", {
                          timeZone: "Asia/Kolkata",
                          day: "numeric",
                          month: "short",
                          hour: "numeric",
                          minute: "2-digit",
                        }),
                      })
                    : t("notApprovedYet")}
              </p>
              <p className="text-sm text-muted">
                {t("reviewCounts", {
                  reported,
                  leave: onLeave,
                  missing: review.rows.filter((r) => !r.values && !r.onLeave).length,
                })}
              </p>
            </div>
            {!review.preApproval &&
              (locked ? (
                <Button variant="secondary" disabled={pending} onClick={() => setApproved(false)}>
                  <LockOpen /> {t("reopenDay")}
                </Button>
              ) : (
                <Button disabled={pending} onClick={() => setApproved(true)}>
                  <CheckCircle2 /> {t("approveDay")}
                </Button>
              ))}
          </Card>

          <Card className="overflow-x-auto p-0">
            <table className="w-full min-w-[720px] text-left">
              <thead className="text-sm text-muted">
                <tr className="border-b border-line">
                  <th className="px-3 py-2 font-medium">{t("employee")}</th>
                  <th className="px-3 py-2 font-medium">{t("status")}</th>
                  {showLeads && <th className="px-3 py-2 text-right font-medium">{t("leads")}</th>}
                  {fields.map((f) => (
                    <th key={f.key} className="px-2 py-2 font-medium">
                      {f.label}
                      {f.required && <span aria-hidden> *</span>}
                    </th>
                  ))}
                  <th className="px-3 py-2">
                    <span className="sr-only">{t("actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {review.rows.map((row) => {
                  const draft = drafts[row.employeeId] ?? {};
                  const dirty =
                    JSON.stringify(draft) !== JSON.stringify(savedDrafts[row.employeeId]);
                  const name = names[row.employeeId] ?? "—";
                  return (
                    <tr key={row.employeeId} className={cn(row.onLeave && "bg-sunken")}>
                      <td className="px-3 py-2 font-semibold whitespace-nowrap">{name}</td>
                      <td className="px-3 py-2 text-sm whitespace-nowrap">
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 font-semibold",
                            row.onLeave
                              ? "bg-line text-text"
                              : row.values
                                ? "bg-green/10 text-green"
                                : "bg-haldi/10 text-haldi",
                          )}
                        >
                          {row.onLeave ? t("onLeave") : row.values ? t("sent") : t("notReported")}
                        </span>
                      </td>
                      {showLeads && (
                        <td className="px-3 py-2 text-right tabular-nums">{row.leads ?? "—"}</td>
                      )}
                      {fields.map((f) => (
                        <td key={f.key} className="px-1 py-1.5">
                          {f.type === "choice" ? (
                            <Select
                              aria-label={`${f.label} · ${name}`}
                              value={draft[f.key] ?? ""}
                              disabled={locked}
                              onChange={(e) =>
                                setDrafts((d) => ({
                                  ...d,
                                  [row.employeeId]: { ...draft, [f.key]: e.target.value },
                                }))
                              }
                              className="min-w-28"
                            >
                              <option value="">—</option>
                              {(f.options ?? []).map((o) => (
                                <option key={o} value={o}>
                                  {o}
                                </option>
                              ))}
                            </Select>
                          ) : (
                            <Input
                              aria-label={`${f.label} · ${name}`}
                              type={f.type === "text" ? "text" : "number"}
                              inputMode={f.type === "text" ? undefined : "decimal"}
                              min={f.type === "text" ? undefined : 0}
                              value={draft[f.key] ?? ""}
                              disabled={locked}
                              onChange={(e) =>
                                setDrafts((d) => ({
                                  ...d,
                                  [row.employeeId]: { ...draft, [f.key]: e.target.value },
                                }))
                              }
                              className={cn(f.type === "text" ? "min-w-36" : "w-24 text-right")}
                            />
                          )}
                        </td>
                      ))}
                      <td className="px-3 py-1.5">
                        <div className="flex items-center justify-end gap-1.5">
                          {!locked && (
                            <Button
                              size="sm"
                              variant={dirty ? "primary" : "secondary"}
                              disabled={pending || !dirty}
                              onClick={() => saveRow(row.employeeId)}
                            >
                              <Save /> {t("saveRow")}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={pending}
                            onClick={() => setLeave(row.employeeId, !row.onLeave)}
                          >
                            {row.onLeave ? <UserCheck /> : <UserX />}
                            {row.onLeave ? t("notOnLeave") : t("markLeave")}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </div>
  );
}
