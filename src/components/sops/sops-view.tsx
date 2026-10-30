"use client";

import {
  Archive,
  ArchiveRestore,
  BookOpen,
  ChevronDown,
  Download,
  ExternalLink,
  FileText,
  Pencil,
  Plus,
  Save,
  Search,
  Upload,
  ArrowRight,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  attachSopPdfAction,
  prepareSopPdfAction,
  saveSopAction,
  setSopArchivedAction,
} from "@/app/(app)/sops/actions";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { SOP_STAGES, composeSopBody, emptyFlow, parseSopBody, type SopFlow } from "@/lib/sop-flow";
import { SOP_PDF_MAX_BYTES } from "@/lib/sops";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { Sop } from "@/server/sops";

type Team = { id: string; name: string };
const COMPANY = "company";

/** SOP library: search, department filter, tap an SOP to read it; HOD / Admins edit. */
export function SopsView({
  sops,
  teams,
  editableTeamIds,
  names,
  initialQuery = "",
}: {
  /** From search (Ctrl + K): /sops?q=… */
  initialQuery?: string;
  sops: Sop[];
  teams: Team[];
  /** Departments this person may add / edit SOPs in (null = company-wide). */
  editableTeamIds: (string | null)[];
  names: Record<string, string>;
}) {
  const t = useTranslations("sops");
  const [query, setQuery] = useState(initialQuery);
  const [dept, setDept] = useState("all");
  const [showArchived, setShowArchived] = useState(false);
  const [form, setForm] = useState<null | { sop?: Sop }>(null);
  const canAdd = editableTeamIds.length > 0;
  const teamName = (id: string | null) =>
    id === null ? t("companyWide") : (teams.find((x) => x.id === id)?.name ?? "—");

  const q = query.trim().toLowerCase();
  const pool = sops.filter((s) => s.archived === showArchived);
  const visible = pool.filter(
    (s) =>
      (dept === "all" || (dept === COMPANY ? s.teamId === null : s.teamId === dept)) &&
      (!q || s.title.toLowerCase().includes(q) || s.body.toLowerCase().includes(q)),
  );
  // Company-wide first, then departments A–Z.
  const groupIds = [
    ...(pool.some((s) => s.teamId === null) ? [null] : []),
    ...teams.filter((x) => pool.some((s) => s.teamId === x.id)).map((x) => x.id),
  ];
  const archivedCount = sops.filter((s) => s.archived).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {canAdd && (
          <Button onClick={() => setForm({})}>
            <Plus /> {t("add")}
          </Button>
        )}
        {archivedCount > 0 && (
          <Button variant="secondary" onClick={() => setShowArchived((v) => !v)}>
            <Archive /> {showArchived ? t("backToSops") : t("archived", { count: archivedCount })}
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
          placeholder={t("search")}
          aria-label={t("search")}
          className="pl-9"
        />
      </label>

      {groupIds.length > 1 && (
        <nav className="flex flex-wrap gap-1.5" aria-label={t("department")}>
          {[
            { id: "all", name: t("all") },
            ...groupIds.map((id) => ({ id: id ?? COMPANY, name: teamName(id) })),
          ].map((x) => (
            <button
              key={x.id}
              type="button"
              aria-pressed={dept === x.id}
              onClick={() => setDept(x.id)}
              className={cn(
                "inline-flex min-h-9 items-center rounded-full border px-3 text-sm font-semibold",
                dept === x.id
                  ? "border-ink bg-ink text-ink-foreground"
                  : "border-line bg-surface hover:bg-sunken",
              )}
            >
              {x.name}
            </button>
          ))}
        </nav>
      )}

      {visible.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-muted">
          {sops.length === 0 ? t("empty") : t("noMatch")}
        </p>
      ) : (
        groupIds
          .filter((id) => visible.some((s) => s.teamId === id))
          .map((id) => (
            <section key={id ?? COMPANY} className="flex flex-col gap-2">
              <h2 className="border-b border-line pb-1 text-lg font-bold text-ink">
                {teamName(id)}
              </h2>
              <ul className="grid gap-2 lg:grid-cols-2 lg:items-start">
                {visible
                  .filter((s) => s.teamId === id)
                  .map((s) => (
                    <SopCard
                      key={s.id}
                      sop={s}
                      canEdit={editableTeamIds.includes(s.teamId)}
                      updatedBy={s.updatedBy ? (names[s.updatedBy] ?? "—") : "—"}
                      onEdit={() => setForm({ sop: s })}
                    />
                  ))}
              </ul>
            </section>
          ))
      )}

      {form && (
        <SopForm
          sop={form.sop}
          editableTeamIds={editableTeamIds}
          teamName={teamName}
          onClose={() => setForm(null)}
        />
      )}
    </div>
  );
}

function SopCard({
  sop,
  canEdit,
  updatedBy,
  onEdit,
}: {
  sop: Sop;
  canEdit: boolean;
  updatedBy: string;
  onEdit: () => void;
}) {
  const t = useTranslations("sops");
  const te = useTranslations("errors");
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const updated = format.dateTime(new Date(sop.updatedAt), {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return (
    <li className="overflow-hidden rounded-2xl border border-line bg-surface">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-start gap-3 p-4 text-left hover:bg-sunken/60"
      >
        <BookOpen className="mt-0.5 size-5 shrink-0 text-ink" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block leading-snug font-bold [overflow-wrap:anywhere]">{sop.title}</span>
          <span className="mt-0.5 block text-xs text-muted">
            {t("versionLine", { version: sop.version, date: updated, name: updatedBy })}
          </span>
        </span>
        <ChevronDown
          className={cn(
            "mt-0.5 size-5 shrink-0 text-muted transition-transform",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </button>
      {open && (
        <div className="flex flex-col gap-3 border-t border-line px-4 py-3">
          {sop.body ? (
            <SopBody body={sop.body} />
          ) : (
            <p className="text-sm text-muted">{t("noText")}</p>
          )}
          <div className="flex flex-wrap gap-2">
            {sop.link && (
              <Button size="sm" variant="secondary" asChild>
                <a href={sop.link} target="_blank" rel="noopener noreferrer">
                  <ExternalLink /> {t("openLink")}
                </a>
              </Button>
            )}
            {sop.hasPdf && (
              <>
                <Button size="sm" variant="secondary" asChild>
                  <a href={`/api/sops/${sop.id}/pdf`} target="_blank" rel="noopener noreferrer">
                    <FileText /> {t("openPdf")}
                  </a>
                </Button>
                <Button size="sm" variant="ghost" asChild>
                  <a href={`/api/sops/${sop.id}/pdf?download=1`}>
                    <Download /> {t("download")}
                  </a>
                </Button>
              </>
            )}
            {canEdit && (
              <span className="ml-auto flex gap-1">
                {!sop.archived && (
                  <Button size="sm" variant="ghost" onClick={onEdit}>
                    <Pencil /> {t("edit")}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const r = await setSopArchivedAction(sop.id, !sop.archived);
                      if (r.ok) toast.success(sop.archived ? t("restored") : t("archivedToast"));
                      else toast.error(te("generic"));
                    })
                  }
                >
                  {sop.archived ? <ArchiveRestore /> : <Archive />}
                  {sop.archived ? t("restore") : t("archive")}
                </Button>
              </span>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

function SopForm({
  sop,
  editableTeamIds,
  teamName,
  onClose,
}: {
  sop?: Sop;
  editableTeamIds: (string | null)[];
  teamName: (id: string | null) => string;
  onClose: () => void;
}) {
  const t = useTranslations("sops");
  const router = useRouter();
  const [teamId, setTeamId] = useState<string>(
    sop ? (sop.teamId ?? COMPANY) : (editableTeamIds[0] ?? COMPANY),
  );
  const [title, setTitle] = useState(sop?.title ?? "");
  // New SOPs and SOPs already in stages: one box per stage. Older plain SOPs keep their
  // text in "Notes" so nothing is lost.
  const [flow, setFlow] = useState<SopFlow>(() => {
    const parsed = parseSopBody(sop?.body ?? "");
    if (parsed) return parsed;
    return { ...emptyFlow(), notes: sop?.body ?? "" };
  });
  const [link, setLink] = useState(sop?.link ?? "");
  const [pdf, setPdf] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const choices = editableTeamIds.map((id) => ({ id: id ?? COMPANY, name: teamName(id) }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (pdf && pdf.size > SOP_PDF_MAX_BYTES) return setError(t("errors.fileTooBig"));
    startTransition(async () => {
      const saved = await saveSopAction({
        id: sop?.id ?? null,
        teamId: teamId === COMPANY ? null : teamId,
        title,
        body: composeSopBody(flow),
        link,
      });
      if (!saved.ok || !saved.id)
        return setError(t(`errors.${saved.ok ? "generic" : saved.error}`));
      if (pdf) {
        const prepared = await prepareSopPdfAction(saved.id, {
          name: pdf.name,
          size: pdf.size,
          mime: pdf.type || "application/pdf",
        });
        if (!prepared.ok) return setError(t(`errors.${prepared.error}`));
        const { error: upload } = await createBrowserSupabase()
          .storage.from("chat-files")
          .uploadToSignedUrl(prepared.path, prepared.token, pdf, {
            contentType: "application/pdf",
          });
        if (upload) return setError(t("errors.generic"));
        const attached = await attachSopPdfAction(saved.id, {
          path: prepared.path,
          name: pdf.name,
        });
        if (!attached.ok) return setError(t(`errors.${attached.error}`));
      }
      toast.success(t("saved"));
      router.refresh();
      onClose();
    });
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={sop ? t("editTitle") : t("add")}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label={t("department")}>
          <Select value={teamId} onChange={(e) => setTeamId(e.target.value)}>
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("sopTitle")}>
          <Input
            required
            autoFocus
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 font-semibold">{t("flowTitle")}</legend>
          {SOP_STAGES.map((stage, i) => (
            <Field key={stage} label={`${i + 1}. ${t(`stages.${stage}`)}`}>
              <Textarea
                rows={3}
                maxLength={3000}
                value={flow.stages[stage]}
                onChange={(e) =>
                  setFlow((f) => ({ ...f, stages: { ...f.stages, [stage]: e.target.value } }))
                }
                placeholder={t(`stageHints.${stage}`)}
              />
            </Field>
          ))}
        </fieldset>
        <Field label={t("notes")}>
          <Textarea
            rows={flow.notes ? 6 : 2}
            maxLength={2000}
            value={flow.notes}
            onChange={(e) => setFlow((f) => ({ ...f, notes: e.target.value }))}
            placeholder={t("notesPlaceholder")}
          />
        </Field>
        <Field label={t("link")}>
          <Input
            inputMode="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://docs.google.com/…"
          />
        </Field>
        <label className="flex flex-col gap-1.5 font-medium">
          {t("pdf")}
          <span className="flex flex-wrap items-center gap-2">
            <span className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-line px-4 font-semibold focus-within:ring-2 focus-within:ring-ink hover:bg-sunken">
              <Upload className="size-5" aria-hidden /> {pdf ? pdf.name : t("choosePdf")}
              <input
                type="file"
                accept="application/pdf"
                className="sr-only"
                onChange={(e) => setPdf(e.target.files?.[0] ?? null)}
              />
            </span>
            {sop?.hasPdf && !pdf && <span className="text-sm text-muted">{t("pdfKept")}</span>}
          </span>
        </label>
        {sop && (
          <p className="text-sm text-muted">{t("versionHint", { version: sop.version + 1 })}</p>
        )}
        {error && <ErrorText>{error}</ErrorText>}
        <Button type="submit" size="lg" block disabled={pending || !title.trim()}>
          <Save /> {t("save")}
        </Button>
      </form>
    </Sheet>
  );
}

/** "Our way of working": the six stages every SOP follows. */
export function SopFlowStrip() {
  const t = useTranslations("sops");
  return (
    <section
      aria-labelledby="sop-flow"
      className="mb-4 rounded-2xl border border-ink/30 bg-ink/5 p-4"
    >
      <h2 id="sop-flow" className="mb-2 font-bold text-ink">
        {t("flowTitle")}
      </h2>
      <ol className="flex flex-wrap items-center gap-x-1 gap-y-2 text-sm font-semibold">
        {SOP_STAGES.map((stage, i) => (
          <li key={stage} className="flex items-center gap-1">
            <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-ink/30 bg-surface px-3">
              <span className="flex size-5 items-center justify-center rounded-full bg-ink text-xs text-ink-foreground">
                {i + 1}
              </span>
              {t(`stages.${stage}`)}
            </span>
            {i < SOP_STAGES.length - 1 && <ArrowRight className="size-4 text-muted" aria-hidden />}
          </li>
        ))}
      </ol>
      <p className="mt-2 text-sm text-muted">{t("flowIntro")}</p>
    </section>
  );
}

/** An SOP's text: the six stages as numbered steps, or older plain text as it is. */
function SopBody({ body }: { body: string }) {
  const t = useTranslations("sops");
  const flow = parseSopBody(body);
  if (!flow) return <div className="text-sm leading-relaxed whitespace-pre-wrap">{body}</div>;
  return (
    <div className="flex flex-col gap-3">
      {flow.notes && <p className="text-sm whitespace-pre-wrap text-muted">{flow.notes}</p>}
      <ol className="flex flex-col gap-2">
        {SOP_STAGES.map((stage, i) => (
          <li key={stage} className="flex gap-3">
            <span
              className="flex size-7 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-bold text-ink-foreground"
              aria-hidden
            >
              {i + 1}
            </span>
            <div className="min-w-0 flex-1 border-b border-line pb-2">
              <p className="font-semibold">{t(`stages.${stage}`)}</p>
              {flow.stages[stage] ? (
                <p className="text-sm leading-relaxed whitespace-pre-wrap">{flow.stages[stage]}</p>
              ) : (
                <p className="text-sm text-muted">{t("stageEmpty")}</p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
