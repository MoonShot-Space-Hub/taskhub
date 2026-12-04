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
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  attachSopPdfAction,
  prepareSopDocImageAction,
  prepareSopPdfAction,
  saveSopAction,
  setSopArchivedAction,
} from "@/app/(app)/sops/actions";
import { DeleteForever } from "@/components/delete-forever";
import { AttachmentsControl } from "@/components/editor/attachments-control";
import { DocumentModal } from "@/components/editor/document-modal";
import { RichDocBody } from "@/components/editor/rich-doc-body";
import { RichTextEditor } from "@/components/editor/rich-text-editor";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Select } from "@/components/ui/field";
import { findTempImageIds, resolveDocImages, sopGroupsToHtml } from "@/lib/rich-doc";
import { SOP_PDF_MAX_BYTES, SOP_VISIBILITY_FLOORS, type SopVisibilityFloor } from "@/lib/sops";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { Sop } from "@/server/sops";

type Team = { id: string; name: string };
const COMPANY = "company";

/**
 * SOP library: search, department filter, tap an SOP to read it. Each SOP is a free
 * list of headed sections the AI & Automation team defines itself — no fixed template,
 * since the structure changes often (owner, 2026-11-28).
 */
export function SopsView({
  sops,
  teams,
  editableTeamIds,
  canPurge,
  names,
  initialQuery = "",
}: {
  /** From search: /sops?q=… */
  initialQuery?: string;
  sops: Sop[];
  teams: Team[];
  /** Departments this person may add / edit SOPs in (null = company-wide). */
  editableTeamIds: (string | null)[];
  /** May permanently delete an archived SOP (AI & Automation team + Super Admin). */
  canPurge: boolean;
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
      (!q ||
        s.title.toLowerCase().includes(q) ||
        s.sections
          .flat()
          .some(
            (box) => box.heading.toLowerCase().includes(q) || box.text.toLowerCase().includes(q),
          )),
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
              <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2 lg:items-start">
                {visible
                  .filter((s) => s.teamId === id)
                  .map((s) => (
                    <SopCard
                      key={s.id}
                      sop={s}
                      canEdit={editableTeamIds.includes(s.teamId)}
                      canPurge={canPurge}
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
  canPurge,
  updatedBy,
  onEdit,
}: {
  sop: Sop;
  canEdit: boolean;
  canPurge: boolean;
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
    <li className="glass overflow-hidden rounded-2xl border border-line">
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
          {canEdit && sop.visibilityFloor && (
            <span className="mt-1 inline-block rounded-full bg-haldi/15 px-2 py-0.5 text-xs font-semibold text-haldi">
              {t(`visibleTo${sop.visibilityFloor}`)}
            </span>
          )}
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
          {sop.docHtml ? (
            <RichDocBody html={sop.docHtml} />
          ) : sop.sections.length === 0 ? (
            <p className="text-sm text-muted">{t("noText")}</p>
          ) : (
            sop.sections.map((group, gi) => (
              <div
                key={gi}
                className={cn(
                  "flex flex-col gap-3",
                  gi > 0 && "border-t border-dashed border-line pt-3",
                )}
              >
                {group.map((box, bi) => (
                  <div key={bi}>
                    {box.heading && (
                      <h3 className="mb-1 text-sm font-bold text-ink">{box.heading}</h3>
                    )}
                    <p className="text-sm leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">
                      {box.text}
                    </p>
                  </div>
                ))}
              </div>
            ))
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
              <span className="ml-auto flex flex-wrap gap-1">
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
                {sop.archived && canPurge && (
                  <DeleteForever kind="sop" id={sop.id} name={sop.title} />
                )}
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
  const te = useTranslations("richEditor");
  const router = useRouter();
  const [teamId, setTeamId] = useState<string>(
    sop ? (sop.teamId ?? COMPANY) : (editableTeamIds[0] ?? COMPANY),
  );
  const [title, setTitle] = useState(sop?.title ?? "");
  const [docHtml, setDocHtml] = useState<string>(() =>
    sop ? sop.docHtml || sopGroupsToHtml(sop.sections) : "",
  );
  const [link, setLink] = useState(sop?.link ?? "");
  const [visibilityFloor, setVisibilityFloor] = useState<SopVisibilityFloor | "">(
    sop?.visibilityFloor ?? "",
  );
  const [pdf, setPdf] = useState<File | null>(null);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const pendingImages = useRef(new Map<string, File>()).current;
  const dirty = useRef(false);
  const choices = editableTeamIds.map((id) => ({ id: id ?? COMPANY, name: teamName(id) }));

  async function upload(path: string, token: string, file: File) {
    const { error: e } = await createBrowserSupabase()
      .storage.from("chat-files")
      .uploadToSignedUrl(path, token, file, { contentType: file.type });
    return !e;
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (pdf && pdf.size > SOP_PDF_MAX_BYTES) return setError(t("errors.fileTooBig"));
    startTransition(async () => {
      const saved = await saveSopAction({
        id: sop?.id ?? null,
        teamId: teamId === COMPANY ? null : teamId,
        title,
        sections: [],
        docHtml,
        link,
        visibilityFloor: visibilityFloor || null,
      });
      if (!saved.ok || !saved.id)
        return setError(t(`errors.${saved.ok ? "generic" : saved.error}`));
      const id = saved.id;

      if (findTempImageIds(docHtml).length > 0) {
        const resolved = await resolveDocImages(
          docHtml,
          pendingImages,
          (file) => prepareSopDocImageAction(id, file),
          upload,
          (name) => `/api/sops/${id}/doc-images/${name}`,
        );
        if (!resolved.ok) return setError(t(`errors.${resolved.error}`));
        const resaved = await saveSopAction({
          id,
          teamId: teamId === COMPANY ? null : teamId,
          title,
          sections: [],
          docHtml: resolved.html,
          link,
          visibilityFloor: visibilityFloor || null,
        });
        if (!resaved.ok) return setError(t(`errors.${resaved.ok ? "generic" : resaved.error}`));
      }

      if (pdf) {
        const prepared = await prepareSopPdfAction(id, {
          name: pdf.name,
          size: pdf.size,
          mime: pdf.type || "application/pdf",
        });
        if (!prepared.ok) return setError(t(`errors.${prepared.error}`));
        if (!(await upload(prepared.path, prepared.token, pdf)))
          return setError(t("errors.generic"));
        const attached = await attachSopPdfAction(id, { path: prepared.path, name: pdf.name });
        if (!attached.ok) return setError(t(`errors.${attached.error}`));
      }
      toast.success(t("saved"));
      router.refresh();
      onClose();
    });
  }

  return (
    <DocumentModal
      open
      onOpenChange={(o) => !o && onClose()}
      onAttemptClose={() => !dirty.current || window.confirm(te("confirmDiscard"))}
      title={sop ? t("editTitle") : t("add")}
      footer={
        preview ? (
          <div className="flex justify-end">
            <Button type="button" variant="secondary" onClick={() => setPreview(false)}>
              {te("backToEdit")}
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setPreview(true)}>
              {te("preview")}
            </Button>
            <Button type="submit" form="sop-doc-form" size="lg" disabled={pending || !title.trim()}>
              <Save /> {t("save")}
            </Button>
          </div>
        )
      }
    >
      {preview ? (
        <div className="mx-auto flex max-w-[720px] flex-col gap-3">
          <h2 className="text-2xl font-bold [overflow-wrap:anywhere] text-[#0f172a] dark:text-[#f1f5f9]">
            {title || t("sopTitle")}
          </h2>
          <p className="text-sm text-muted">{teamName(teamId === COMPANY ? null : teamId)}</p>
          <RichDocBody html={docHtml} />
          {(pdf || sop?.hasPdf) && (
            <p className="text-sm font-semibold text-muted">
              <FileText className="mr-1 inline size-4 align-text-bottom" aria-hidden />
              {pdf ? pdf.name : t("pdf")}
            </p>
          )}
          {link && (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="text-focus text-sm font-semibold underline"
            >
              {link}
            </a>
          )}
        </div>
      ) : (
        <form
          id="sop-doc-form"
          onSubmit={submit}
          className="mx-auto flex max-w-[720px] flex-col gap-4"
        >
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="sm:flex-1">
              <Field label={t("department")}>
                <Select
                  value={teamId}
                  onChange={(e) => {
                    setTeamId(e.target.value);
                    dirty.current = true;
                  }}
                >
                  {choices.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="sm:flex-1">
              <Field label={t("visibleTo")} hint={t("visibleToHint")}>
                <Select
                  value={visibilityFloor}
                  onChange={(e) => {
                    setVisibilityFloor(e.target.value as SopVisibilityFloor | "");
                    dirty.current = true;
                  }}
                >
                  <option value="">{t("visibleToEmployee")}</option>
                  {SOP_VISIBILITY_FLOORS.map((floor) => (
                    <option key={floor} value={floor}>
                      {t(`visibleTo${floor}`)}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </div>
          <Field label={t("sopTitle")}>
            <Input
              required
              autoFocus
              maxLength={200}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                dirty.current = true;
              }}
              placeholder={t("titlePlaceholder")}
            />
          </Field>
          <Field label={t("content")}>
            <RichTextEditor
              content={docHtml}
              onChange={(html) => {
                setDocHtml(html);
                dirty.current = true;
              }}
              onImageAdded={(id, file) => {
                pendingImages.set(id, file);
                dirty.current = true;
              }}
              placeholder={t("contentPlaceholder")}
            />
          </Field>
          <AttachmentsControl
            pdf={pdf}
            onPdfChange={(f) => {
              setPdf(f);
              dirty.current = true;
            }}
            hasExistingPdf={Boolean(sop?.hasPdf)}
            link={link}
            onLinkChange={(v) => {
              setLink(v);
              dirty.current = true;
            }}
          />
          {sop && (
            <p className="text-sm text-muted">{t("versionHint", { version: sop.version + 1 })}</p>
          )}
          {error && <ErrorText>{error}</ErrorText>}
        </form>
      )}
    </DocumentModal>
  );
}
