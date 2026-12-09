"use client";

import {
  Archive,
  ArchiveRestore,
  BookOpen,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Pencil,
  Plus,
  Save,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  addSopLinkAction,
  attachSopFileAction,
  clearSopPdfAction,
  prepareSopAttachmentAction,
  prepareSopDocImageAction,
  removeSopAttachmentAction,
  reorderSopAttachmentsAction,
  saveSopAction,
  setSopArchivedAction,
} from "@/app/(app)/sops/actions";
import { DeleteForever } from "@/components/delete-forever";
import { AttachmentsControl, AttachmentsReadList } from "@/components/editor/attachments-control";
import { DocumentModal } from "@/components/editor/document-modal";
import { RichDocBody } from "@/components/editor/rich-doc-body";
import { RichTextEditor } from "@/components/editor/rich-text-editor";
import {
  createLibraryViewPreference,
  DeptBadge,
  LibraryDetail,
  LibraryGrid,
  LibraryHeader,
  LibraryItem,
  LibraryMenu,
  LibraryToolbar,
  type LibraryMenuItem,
  type LibrarySort,
} from "@/components/library/library-ui";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Select } from "@/components/ui/field";
import {
  findTempImageIds,
  htmlToPlainText,
  resolveDocImages,
  sopGroupsToHtml,
} from "@/lib/rich-doc";
import { SOP_VISIBILITY_FLOORS, type SopVisibilityFloor } from "@/lib/sops";
import { createBrowserSupabase } from "@/lib/supabase/client";
import type { Sop } from "@/server/sops";

type Team = { id: string; name: string };
const COMPANY = "company";

const useSopsLibraryView = createLibraryViewPreference("sops-library-view");

/** A short, two-line description for the card — the document's own first words, or
 * (for a record still on the old boxes shape) the first box with text. */
function shortDescription(s: Sop): string | null {
  const fromDoc = s.docHtml ? htmlToPlainText(s.docHtml) : "";
  if (fromDoc) return fromDoc.slice(0, 220);
  const firstText = s.sections.flat().find((box) => box.text.trim())?.text;
  return firstText ? firstText.slice(0, 220) : null;
}

/**
 * SOP library (premium library redesign, 2026-12-09): search, department filter,
 * sort, Grid/List view, tap an SOP to open its dedicated document view. Each SOP is a
 * free list of headed sections the AI & Automation team defines itself — no fixed
 * template, since the structure changes often (owner, 2026-11-28).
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
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [dept, setDept] = useState("all");
  const [sort, setSort] = useState<LibrarySort>("default");
  const [view, setView] = useSopsLibraryView();
  const [showArchived, setShowArchived] = useState(false);
  const [form, setForm] = useState<null | { sop?: Sop }>(null);
  const [reading, setReading] = useState<Sop | null>(null);
  const scrollY = useRef(0);
  const canAdd = editableTeamIds.length > 0;
  const teamName = (id: string | null) =>
    id === null ? t("companyWide") : (teams.find((x) => x.id === id)?.name ?? "—");

  const [, startArchiveTransition] = useTransition();
  function openDetail(s: Sop) {
    scrollY.current = window.scrollY;
    setReading(s);
  }
  function closeDetail() {
    setReading(null);
    requestAnimationFrame(() => window.scrollTo(0, scrollY.current));
  }
  function toggleArchive(s: Sop) {
    startArchiveTransition(async () => {
      const r = await setSopArchivedAction(s.id, !s.archived);
      if (r.ok) {
        toast.success(s.archived ? t("restored") : t("archivedToast"));
        router.refresh();
      } else toast.error(t("errors.generic"));
    });
  }

  const q = query.trim().toLowerCase();
  const pool = sops.filter((s) => s.archived === showArchived);
  const matches = (s: Sop) =>
    !q ||
    s.title.toLowerCase().includes(q) ||
    htmlToPlainText(s.docHtml).toLowerCase().includes(q) ||
    s.sections
      .flat()
      .some((box) => box.heading.toLowerCase().includes(q) || box.text.toLowerCase().includes(q));
  const visible = pool.filter(
    (s) =>
      (dept === "all" || (dept === COMPANY ? s.teamId === null : s.teamId === dept)) && matches(s),
  );
  const sorted = [...visible].sort((a, b) =>
    sort === "za"
      ? b.title.localeCompare(a.title)
      : sort === "az"
        ? a.title.localeCompare(b.title)
        : 0,
  );
  const archivedCount = sops.filter((s) => s.archived).length;
  const deptOptions = [
    { value: "all", label: t("all") },
    { value: COMPANY, label: t("companyWide") },
    ...teams.map((x) => ({ value: x.id, label: x.name })),
  ];

  function menuFor(s: Sop): LibraryMenuItem[] {
    const canEdit = editableTeamIds.includes(s.teamId);
    return [
      { key: "open", label: t("openSop"), icon: Eye, onSelect: () => openDetail(s) },
      ...(canEdit && !s.archived
        ? [{ key: "edit", label: t("edit"), icon: Pencil, onSelect: () => setForm({ sop: s }) }]
        : []),
      ...(canEdit
        ? [
            {
              key: "archive",
              label: s.archived ? t("restore") : t("archive"),
              icon: s.archived ? ArchiveRestore : Archive,
              onSelect: () => toggleArchive(s),
            },
          ]
        : []),
    ];
  }

  if (reading) {
    return (
      <>
        <SopDetail
          sop={reading}
          canEdit={editableTeamIds.includes(reading.teamId)}
          canPurge={canPurge}
          updatedBy={reading.updatedBy ? (names[reading.updatedBy] ?? "—") : "—"}
          teamName={teamName}
          onBack={closeDetail}
          onEdit={() => setForm({ sop: reading })}
          onPurged={closeDetail}
        />
        {form && (
          <SopForm
            sop={form.sop}
            editableTeamIds={editableTeamIds}
            teamName={teamName}
            onClose={() => setForm(null)}
          />
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <LibraryHeader title={t("title")} subtitle={t("subtitle")}>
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
      </LibraryHeader>

      <LibraryToolbar
        query={query}
        onQuery={setQuery}
        searchLabel={t("search")}
        dept={dept}
        onDept={setDept}
        deptOptions={deptOptions}
        deptLabel={t("department")}
        sort={sort}
        onSort={setSort}
        sortLabels={{ default: t("sortDefault"), az: t("sortAz"), za: t("sortZa") }}
        view={view}
        onView={setView}
        gridLabel={t("viewGrid")}
        listLabel={t("viewList")}
        resultLabel={t("resultCount", { count: sorted.length })}
      />

      {sorted.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-muted">
          {sops.length === 0 ? t("empty") : t("noMatch")}
        </p>
      ) : (
        <LibraryGrid mode={view}>
          {sorted.map((s) => (
            <LibraryItem
              key={s.id}
              mode={view}
              icon={BookOpen}
              title={s.title}
              description={shortDescription(s)}
              dim={s.archived}
              badges={
                s.teamId === null ? (
                  <DeptBadge muted>{t("companyWide")}</DeptBadge>
                ) : (
                  <DeptBadge>{teamName(s.teamId)}</DeptBadge>
                )
              }
              menu={<LibraryMenu items={menuFor(s)} label={t("cardActions")} />}
              onOpen={() => openDetail(s)}
            />
          ))}
        </LibraryGrid>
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

function SopDetail({
  sop,
  canEdit,
  canPurge,
  updatedBy,
  teamName,
  onBack,
  onEdit,
  onPurged,
}: {
  sop: Sop;
  canEdit: boolean;
  canPurge: boolean;
  updatedBy: string;
  teamName: (id: string | null) => string;
  onBack: () => void;
  onEdit: () => void;
  onPurged: () => void;
}) {
  const t = useTranslations("sops");
  const te = useTranslations("errors");
  const format = useFormatter();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const updated = format.dateTime(new Date(sop.updatedAt), {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  return (
    <LibraryDetail
      icon={BookOpen}
      title={sop.title}
      meta={
        <p className="mt-0.5 text-sm text-muted">
          {t("versionLine", { version: sop.version, date: updated, name: updatedBy })}
        </p>
      }
      badges={
        <>
          <DeptBadge muted={sop.teamId === null}>{teamName(sop.teamId)}</DeptBadge>
          {canEdit && sop.visibilityFloor && (
            <span className="inline-flex rounded-full bg-haldi/15 px-2 py-0.5 text-xs font-semibold text-haldi">
              {t(`visibleTo${sop.visibilityFloor}`)}
            </span>
          )}
        </>
      }
      backLabel={t("back")}
      onBack={onBack}
      actions={
        canEdit && (
          <div className="flex flex-wrap items-center gap-1 rounded-2xl border border-line bg-surface p-4">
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
                  if (r.ok) {
                    toast.success(sop.archived ? t("restored") : t("archivedToast"));
                    router.refresh();
                  } else toast.error(te("generic"));
                })
              }
            >
              {sop.archived ? <ArchiveRestore /> : <Archive />}
              {sop.archived ? t("restore") : t("archive")}
            </Button>
            {sop.archived && canPurge && (
              <DeleteForever
                kind="sop"
                id={sop.id}
                name={sop.title}
                onDone={() => {
                  router.refresh();
                  onPurged();
                }}
              />
            )}
          </div>
        )
      }
    >
      {sop.docHtml ? (
        <RichDocBody html={sop.docHtml} />
      ) : sop.sections.length === 0 ? (
        <p className="text-sm text-muted">{t("noText")}</p>
      ) : (
        sop.sections.map((group, gi) => (
          <div
            key={gi}
            className={
              gi > 0
                ? "flex flex-col gap-3 border-t border-dashed border-line pt-3"
                : "flex flex-col gap-3"
            }
          >
            {group.map((box, bi) => (
              <div key={bi}>
                {box.heading && <h3 className="mb-1 text-sm font-bold text-ink">{box.heading}</h3>}
                <p className="text-sm leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">
                  {box.text}
                </p>
              </div>
            ))}
          </div>
        ))
      )}

      <AttachmentsReadList
        attachments={sop.attachments}
        fileUrl={(attachmentId, download) =>
          `/api/sops/${sop.id}/files/${attachmentId}${download ? "?download=1" : ""}`
        }
      />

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
      </div>
    </LibraryDetail>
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
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const pendingImages = useRef(new Map<string, File>()).current;
  const dirty = useRef(false);
  const choices = editableTeamIds.map((id) => ({ id: id ?? COMPANY, name: teamName(id) }));

  // The new multi-file/multi-link attachments (migration 7600) can upload the
  // moment they're picked — even before this SOP is saved the first time, which
  // quietly saves a draft here (same title requirement as the real Save) to get
  // an id, exactly like the old single-PDF flow already did at submit time.
  const [draftId, setDraftId] = useState<string | null>(sop?.id ?? null);
  const [attachments, setAttachments] = useState(sop?.attachments ?? []);
  const [attachBusy, setAttachBusy] = useState(false);
  const [hasPdf, setHasPdf] = useState(Boolean(sop?.hasPdf));
  const [pdfName, setPdfName] = useState(sop?.pdfName ?? null);

  async function upload(path: string, token: string, file: File) {
    const { error: e } = await createBrowserSupabase()
      .storage.from("chat-files")
      .uploadToSignedUrl(path, token, file, { contentType: file.type });
    return !e;
  }

  async function ensureId(): Promise<string | null> {
    if (draftId) return draftId;
    if (!title.trim()) {
      setError(t("errors.titleRequired"));
      return null;
    }
    const saved = await saveSopAction({
      id: null,
      teamId: teamId === COMPANY ? null : teamId,
      title,
      sections: [],
      docHtml,
      link,
      visibilityFloor: visibilityFloor || null,
    });
    if (!saved.ok || !saved.id) {
      setError(t(`errors.${saved.ok ? "generic" : saved.error}`));
      return null;
    }
    setDraftId(saved.id);
    return saved.id;
  }

  async function clearPdf() {
    const id = await ensureId();
    if (!id) return;
    const result = await clearSopPdfAction(id);
    if (result.ok) {
      setHasPdf(false);
      setPdfName(null);
      dirty.current = true;
    } else {
      setError(t(`errors.${result.error}`));
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const saved = await saveSopAction({
        id: draftId,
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
      setDraftId(id);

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
            <Button
              type="submit"
              form="sop-doc-form"
              size="lg"
              disabled={pending || attachBusy || !title.trim()}
            >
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
          {hasPdf && (
            <p className="text-sm font-semibold text-muted">
              <FileText className="mr-1 inline size-4 align-text-bottom" aria-hidden />
              {pdfName ?? t("pdf")}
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
          {attachments.length > 0 && (
            <ul className="flex flex-col gap-1">
              {attachments.map((a) => (
                <li key={a.id} className="text-sm font-semibold text-muted">
                  {a.kind === "file" ? a.name : a.linkLabel}
                </li>
              ))}
            </ul>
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
            attachments={attachments}
            ensureId={ensureId}
            prepareUpload={(id, file) => prepareSopAttachmentAction(id, file)}
            attachFile={async (id, file) => {
              const r = await attachSopFileAction(id, file);
              if (r.ok && r.attachments) setAttachments(r.attachments);
              return r;
            }}
            addLink={async (id, l) => {
              const r = await addSopLinkAction(id, l);
              if (r.ok && r.attachments) setAttachments(r.attachments);
              return r;
            }}
            removeAttachment={async (id, attachmentId) => {
              const r = await removeSopAttachmentAction(id, attachmentId);
              if (r.ok && r.attachments) setAttachments(r.attachments);
              return r;
            }}
            reorder={async (id, orderedIds) => {
              const r = await reorderSopAttachmentsAction(id, orderedIds);
              if (r.ok && r.attachments) setAttachments(r.attachments);
              return r;
            }}
            fileUrl={(attachmentId, download) =>
              `/api/sops/${draftId ?? ""}/files/${attachmentId}${download ? "?download=1" : ""}`
            }
            onBusyChange={setAttachBusy}
            onChanged={() => {
              dirty.current = true;
            }}
            legacyPdfName={pdfName}
            hasLegacyPdf={hasPdf}
            onClearLegacyPdf={clearPdf}
            legacyPdfUrl={`/api/sops/${draftId ?? ""}/pdf`}
            legacyLink={link}
            onLegacyLinkChange={(v) => {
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
