"use client";

import { ChevronLeft, ClipboardList, Eye, ImagePlus, Loader2, Send, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  loadStatsTemplateForTeamAction,
  prepareUploadAction,
  sendMessageAction,
  submitStatsAction,
} from "@/app/(app)/messages/actions";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { istDate } from "@/lib/dates";
import {
  calculatedFieldValues,
  formatCalculated,
  cleanStatsValues,
  missingRequiredField,
  statsCardSnapshotFor,
  validateStatsRules,
  type StatsTemplate,
} from "@/lib/stats";
import { shrinkImage } from "@/lib/shrink-image";
import { uploadPrepared } from "@/lib/upload";
import { cn } from "@/lib/utils";
import type { StatsCardData } from "@/server/message-queries";
import { ConversationAvatar } from "./conversation-avatar";
import { StatsMessage } from "./stats-message";

/** At most this many photos with one stats entry. */
const MAX_STATS_PHOTOS = 10;

/*
 * Moved out of chat-extras.tsx so the chat screen does not download the stats
 * validation code (zod, ~31 KB gzipped) until someone opens Submit Stats —
 * chat-view.tsx loads this file with next/dynamic.
 */

/**
 * "Submit Stats": a premium, centred, solid-white modal (not the usual bottom Sheet) —
 * wide enough for a 2-3 column numeric grid, with a fixed header/employee row and a
 * sticky Preview/Submit footer so neither ever scrolls out of reach.
 */
function StatsModal({
  title,
  subtitle,
  onClose,
  header,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  /** The read-only employee/department row, under the title. */
  header: ReactNode;
  children: ReactNode;
  footer: ReactNode;
}) {
  const t = useTranslations("common");
  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 animate-fade-in bg-black/40" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-[720px] -translate-x-1/2 -translate-y-1/2 flex-col rounded-[14px] border border-line bg-surface shadow-[0_20px_60px_rgba(15,23,42,0.18)]">
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-6 pt-5 pb-4">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#e8eef8] text-ink">
                <ClipboardList className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
                {subtitle && (
                  <Dialog.Description className="text-sm text-muted">{subtitle}</Dialog.Description>
                )}
                {!subtitle && <Dialog.Description className="sr-only">{title}</Dialog.Description>}
              </div>
            </div>
            <Dialog.Close
              className="-mr-1 flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken"
              aria-label={t("close")}
            >
              <X className="size-6" />
            </Dialog.Close>
          </div>
          <div className="shrink-0 px-6 pt-4">{header}</div>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">{children}</div>
          <div className="shrink-0 border-t border-line bg-surface px-6 py-4">{footer}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const statsInputClass =
  "min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-base text-text placeholder:text-muted focus-visible:border-ink";

/** "Submit Stats": against a team's current reporting template, auto-identified from
 * the signed-in employee — never a Team/Department field to fill in. In a team's own
 * chat there's one fixed team (`teamChoices` empty); in any other chat (a custom group,
 * "All HODs") `teamChoices` lists the teams/templates I may submit for — shown as a
 * "Reporting template" picker only when more than one applies, auto-picked otherwise. */
export function SubmitStatsSheet({
  conversationId,
  templates: fixedTemplates,
  teamName: fixedTeamName = "",
  teamChoices = [],
  employeeName,
  onClose,
}: {
  conversationId: string;
  /** The chat's own team's active templates (a team may have several, owner
   * 2026-12-12) — the person picks which one they're sending. */
  templates: StatsTemplate[];
  teamName?: string;
  teamChoices?: { id: string; name: string }[];
  employeeName: string;
  onClose: () => void;
}) {
  const t = useTranslations("stats");
  const [teamId, setTeamId] = useState(teamChoices[0]?.id ?? "");
  // What we've loaded a template for so far, and what it was — `loaded.teamId !==
  // teamId` is "still loading" for the currently-picked team, with no extra setState
  // of its own needed at the top of the effect below.
  const [loaded, setLoaded] = useState<{ teamId: string; templates: StatsTemplate[] } | null>(null);
  const loadingTemplate = teamChoices.length > 0 && loaded?.teamId !== teamId;
  const templates =
    teamChoices.length > 0 ? (loadingTemplate ? [] : (loaded?.templates ?? [])) : fixedTemplates;
  const [templateId, setTemplateId] = useState(fixedTemplates[0]?.id ?? "");
  const template = templates.find((x) => x.id === templateId) ?? templates[0] ?? null;
  const teamName =
    teamChoices.length > 0 ? (teamChoices.find((x) => x.id === teamId)?.name ?? "") : fixedTeamName;
  const [pickedDate, setReportingDate] = useState(istDate());
  // An event (owner, 2026-12-12) is sent only for one of its own days.
  const todayDate = istDate();
  const dateMax = template?.endDate && template.endDate < todayDate ? template.endDate : todayDate;
  const dateMin = template?.startDate ?? undefined;
  const reportingDate =
    pickedDate > dateMax ? dateMax : dateMin && pickedDate < dateMin ? dateMin : pickedDate;
  const [campaign, setCampaign] = useState(fixedTemplates[0]?.campaigns[0] ?? "");
  const [raw, setRaw] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (teamChoices.length === 0 || !teamId) return;
    let cancelled = false;
    loadStatsTemplateForTeamAction(teamId).then((list) => {
      if (cancelled) return;
      setLoaded({ teamId, templates: list });
      setTemplateId(list[0]?.id ?? "");
      setCampaign(list[0]?.campaigns[0] ?? "");
      setRaw({});
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId]);

  const cleaned = template ? cleanStatsValues(template.fields, raw) : null;
  const missing =
    template && cleaned?.ok ? missingRequiredField(template.fields, cleaned.values) : null;
  const broken =
    template && cleaned?.ok ? validateStatsRules(template.validationRules, cleaned.values) : null;
  const canSend = Boolean(template) && cleaned?.ok && !missing && !broken;
  const errorFields = new Set(
    [cleaned && !cleaned.ok ? cleaned.field : null, broken?.field, broken?.otherField].filter(
      (x): x is string => x !== null && x !== undefined,
    ),
  );
  const calculated =
    template && cleaned?.ok ? calculatedFieldValues(template.calculatedFields, cleaned.values) : {};
  const previewCard: StatsCardData | null =
    template && cleaned?.ok
      ? {
          reportingDate,
          campaign,
          isCorrection: false,
          teamName,
          templateName: template.name,
          values: statsCardSnapshotFor(template.fields, template.calculatedFields, cleaned.values),
        }
      : null;

  const labelFor = (key: string) => template?.fields.find((f) => f.key === key)?.label ?? key;

  // Photos sent with the stats (owner, 2026-12-18, Ads: screenshots of the ads, one or
  // many, from the gallery). They go into the chat as photo replies to the stats card,
  // so the chat shows them under it and Home → Team Stats → Entries finds them there.
  const [photos, setPhotos] = useState<{ id: string; file: File; url: string }[]>([]);
  const [photoProgress, setPhotoProgress] = useState<{ done: number; total: number } | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const photoUrls = useRef<string[]>([]);
  useEffect(() => () => photoUrls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  function addPhotos(list: FileList | null) {
    const picked = [...(list ?? [])].filter((f) => f.type.startsWith("image/"));
    if (picked.length === 0) return;
    const room = MAX_STATS_PHOTOS - photos.length;
    if (picked.length > room) toast.error(t("tooManyPhotos", { max: MAX_STATS_PHOTOS }));
    const added = picked.slice(0, Math.max(0, room)).map((file) => {
      const url = URL.createObjectURL(file);
      photoUrls.current.push(url);
      return { id: `${file.name}-${file.size}-${file.lastModified}-${Math.random()}`, file, url };
    });
    setPhotos((list) => [...list, ...added]);
  }

  /** Sends each photo as a reply to the stats card; returns how many failed. */
  async function sendPhotos(cardMessageId: string): Promise<number> {
    let failed = 0;
    for (const [i, p] of photos.entries()) {
      setPhotoProgress({ done: i, total: photos.length });
      try {
        const { blob, name } = await shrinkImage(p.file);
        const mime = blob.type || p.file.type || "image/jpeg";
        const prepared = await prepareUploadAction(conversationId, {
          name,
          mime,
          size: blob.size,
        });
        if (!prepared.ok) throw new Error(prepared.error);
        const { error: uploadError } = await uploadPrepared(prepared, blob, mime);
        if (uploadError) throw uploadError;
        const sent = await sendMessageAction(conversationId, "", {
          replyTo: cardMessageId,
          file: { path: prepared.path, name, mime, size: blob.size },
        });
        if (!sent.ok) throw new Error(sent.error);
      } catch {
        failed += 1;
      }
    }
    setPhotoProgress(null);
    return failed;
  }

  function send() {
    if (!template) return;
    setError(null);
    startTransition(async () => {
      const result = await submitStatsAction(conversationId, {
        reportingDate,
        campaign,
        values: raw,
        teamId: teamChoices.length > 0 ? teamId : null,
        templateId: template.id,
      });
      if (result.ok) {
        if (photos.length > 0 && result.id) {
          const failed = await sendPhotos(result.id);
          if (failed > 0) toast.error(t("photosFailed", { count: failed }));
        }
        onClose();
        return;
      }
      setError(
        result.error === "valueInvalid" ||
          result.error === "requiredMissing" ||
          result.error === "ruleViolation"
          ? t(`errors.${result.error}Field`, { field: labelFor(result.field ?? "") })
          : t(`errors.${result.error}`),
      );
    });
  }

  const header = (
    <div className="flex items-center gap-3 rounded-xl bg-sunken/60 px-3 py-2.5">
      <ConversationAvatar kind="dm" photoUrl={null} size={36} />
      <div className="min-w-0">
        <p className="truncate font-semibold">{employeeName}</p>
        {teamName && <p className="truncate text-xs text-muted">{teamName}</p>}
      </div>
    </div>
  );

  const footer = (
    <div className="flex flex-col gap-2">
      {error && (
        <p role="alert" className="text-sm text-red">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        {previewing ? (
          <Button variant="secondary" className="flex-1" onClick={() => setPreviewing(false)}>
            <ChevronLeft /> {t("backToEdit")}
          </Button>
        ) : (
          <Button
            variant="secondary"
            className="flex-1"
            disabled={!template || !cleaned?.ok}
            onClick={() => setPreviewing(true)}
          >
            <Eye /> {t("preview")}
          </Button>
        )}
        <Button className="flex-1" disabled={!canSend || pending} onClick={send}>
          {pending ? <Loader2 className="animate-spin" /> : <Send />}{" "}
          {photoProgress
            ? t("sendingPhotos", { done: photoProgress.done + 1, total: photoProgress.total })
            : t("submitStats")}
        </Button>
      </div>
    </div>
  );

  return (
    <StatsModal
      title={t("submitStats")}
      subtitle={template?.name}
      header={header}
      footer={footer}
      onClose={onClose}
    >
      <div className="flex flex-col gap-3">
        {teamChoices.length > 1 && (
          <label className="flex flex-col gap-1.5">
            <span className="font-medium">{t("sendingFor")}</span>
            <Select value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              {teamChoices.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </Select>
          </label>
        )}
        {templates.length > 1 && (
          <label className="flex flex-col gap-1.5">
            <span className="font-medium">{t("whichTemplate")}</span>
            <Select
              value={template?.id ?? ""}
              onChange={(e) => {
                const next = templates.find((x) => x.id === e.target.value);
                setTemplateId(e.target.value);
                // Different stats, different fields: start this one's form afresh.
                setCampaign(next?.campaigns[0] ?? "");
                setRaw({});
                setPreviewing(false);
              }}
            >
              {templates.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </Select>
          </label>
        )}
        {template?.note && !previewing && (
          <p className="border-focus/30 bg-focus/5 rounded-xl border px-3 py-2 text-sm whitespace-pre-wrap">
            <span className="font-semibold">{t("noteLabel")}: </span>
            {template.note}
          </p>
        )}
        {loadingTemplate ? null : !template ? (
          <p className="text-muted">{t("noneForTeam")}</p>
        ) : previewing && previewCard ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-muted">{t("sendPreviewHint")}</p>
            <div
              className="rounded-2xl border border-line p-3"
              style={{
                background:
                  "radial-gradient(rgb(87 127 156 / 0.16) 1.2px, transparent 1.6px) 0 0 / 18px 18px, #faf5ec",
              }}
            >
              <StatsMessage stats={previewCard} defaultExpanded />
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {template.campaigns.length > 0 && (
                <label className="flex flex-col gap-1.5">
                  <span className="font-medium">{t("campaign")}</span>
                  <Select value={campaign} onChange={(e) => setCampaign(e.target.value)}>
                    {template.campaigns.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </Select>
                </label>
              )}
              <label className="flex flex-col gap-1.5">
                <span className="font-medium">{t("reportingDate")}</span>
                <Input
                  type="date"
                  value={reportingDate}
                  min={dateMin}
                  max={dateMax}
                  onChange={(e) => setReportingDate(e.target.value)}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {template.fields.map((f) => (
                <label
                  key={f.key}
                  className={cn(
                    "flex flex-col gap-1.5",
                    f.type === "text" && "sm:col-span-2 lg:col-span-3",
                  )}
                >
                  <span className="font-medium">
                    {f.label}
                    {f.required && " *"}
                  </span>
                  {f.type === "choice" ? (
                    <Select
                      value={raw[f.key] ?? ""}
                      onChange={(e) => setRaw((r) => ({ ...r, [f.key]: e.target.value }))}
                      className={cn(statsInputClass, errorFields.has(f.key) && "border-red")}
                    >
                      <option value=""></option>
                      {(f.options ?? []).map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </Select>
                  ) : f.type === "text" ? (
                    <Input
                      type="text"
                      value={raw[f.key] ?? ""}
                      onChange={(e) => setRaw((r) => ({ ...r, [f.key]: e.target.value }))}
                      className={cn(statsInputClass, errorFields.has(f.key) && "border-red")}
                    />
                  ) : (
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      value={raw[f.key] ?? ""}
                      onChange={(e) => setRaw((r) => ({ ...r, [f.key]: e.target.value }))}
                      className={cn(statsInputClass, errorFields.has(f.key) && "border-red")}
                    />
                  )}
                </label>
              ))}
              {template.calculatedFields.map((c) => (
                <div key={c.key} className="flex flex-col gap-1.5">
                  <span className="font-medium text-muted">{c.label}</span>
                  <div
                    className={cn(
                      statsInputClass,
                      "flex items-center border-line bg-sunken/60 font-semibold tabular-nums",
                    )}
                  >
                    {calculated[c.key] === null || calculated[c.key] === undefined
                      ? t("unavailable")
                      : formatCalculated(calculated[c.key], c.format)}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-2 rounded-xl border border-dashed border-line p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={photos.length >= MAX_STATS_PHOTOS || pending}
                  onClick={() => photoInput.current?.click()}
                >
                  <ImagePlus /> {t("addPhotos")}
                </Button>
                {photos.length > 0 && (
                  <span className="text-sm text-muted">
                    {t("photoCount", { count: photos.length })}
                  </span>
                )}
                <input
                  ref={photoInput}
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  onChange={(e) => {
                    addPhotos(e.target.files);
                    e.target.value = "";
                  }}
                />
              </div>
              <p className="text-xs text-muted">{t("addPhotosHint")}</p>
              {photos.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {photos.map((p) => (
                    <li key={p.id} className="relative size-20 sm:size-24">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={p.url}
                        alt={p.file.name}
                        className="size-full rounded-xl border border-line object-cover"
                      />
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => setPhotos((list) => list.filter((x) => x.id !== p.id))}
                        aria-label={t("removePhoto", { name: p.file.name })}
                        className="absolute -top-2 -right-2 flex size-7 items-center justify-center rounded-full border border-line bg-surface text-muted shadow-sm hover:text-red"
                      >
                        <X className="size-4" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {broken && (
              <p
                role="alert"
                className="rounded-xl border border-red/40 bg-red/10 px-3 py-2 text-red"
              >
                {t("errors.ruleViolationField", { field: labelFor(broken.field) })}
              </p>
            )}
          </>
        )}
      </div>
    </StatsModal>
  );
}
