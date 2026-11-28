"use client";

import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  BookOpen,
  ChevronDown,
  Download,
  ExternalLink,
  FileText,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  attachSopPdfAction,
  prepareSopPdfAction,
  saveSopAction,
  setSopArchivedAction,
} from "@/app/(app)/sops/actions";
import { DeleteForever } from "@/components/delete-forever";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import {
  MAX_SOP_GROUPS,
  MAX_SOP_SECTIONS,
  SOP_PDF_MAX_BYTES,
  SOP_VISIBILITY_FLOORS,
  type SopVisibilityFloor,
} from "@/lib/sops";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { Sop } from "@/server/sops";

type Team = { id: string; name: string };
const COMPANY = "company";
type DraftBox = { key: number; heading: string; text: string };
type DraftGroup = { key: number; boxes: DraftBox[] };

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
          {sop.sections.length === 0 ? (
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
  const router = useRouter();
  const keySeq = useRef(0);
  const nextKey = () => ++keySeq.current;
  const [teamId, setTeamId] = useState<string>(
    sop ? (sop.teamId ?? COMPANY) : (editableTeamIds[0] ?? COMPANY),
  );
  const [title, setTitle] = useState(sop?.title ?? "");
  const [groups, setGroups] = useState<DraftGroup[]>(() => {
    const start = sop?.sections.length ? sop.sections : [[{ heading: "", text: "" }]];
    let key = 1000;
    return start.map((boxes) => ({
      key: key++,
      boxes: boxes.map((b) => ({ key: key++, heading: b.heading, text: b.text })),
    }));
  });
  const [link, setLink] = useState(sop?.link ?? "");
  const [visibilityFloor, setVisibilityFloor] = useState<SopVisibilityFloor | "">(
    sop?.visibilityFloor ?? "",
  );
  const [pdf, setPdf] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const choices = editableTeamIds.map((id) => ({ id: id ?? COMPANY, name: teamName(id) }));

  const changeBox = (groupKey: number, boxKey: number, patch: Partial<DraftBox>) =>
    setGroups((list) =>
      list.map((g) =>
        g.key !== groupKey
          ? g
          : { ...g, boxes: g.boxes.map((b) => (b.key === boxKey ? { ...b, ...patch } : b)) },
      ),
    );
  const moveBox = (groupKey: number, index: number, by: -1 | 1) =>
    setGroups((list) =>
      list.map((g) => {
        if (g.key !== groupKey) return g;
        const next = [...g.boxes];
        const [item] = next.splice(index, 1);
        next.splice(index + by, 0, item!);
        return { ...g, boxes: next };
      }),
    );
  const addBox = (groupKey: number) =>
    setGroups((list) =>
      list.map((g) =>
        g.key !== groupKey
          ? g
          : { ...g, boxes: [...g.boxes, { key: nextKey(), heading: "", text: "" }] },
      ),
    );
  const removeBox = (groupKey: number, boxKey: number) =>
    setGroups((list) =>
      list.map((g) =>
        g.key !== groupKey ? g : { ...g, boxes: g.boxes.filter((b) => b.key !== boxKey) },
      ),
    );
  const moveGroup = (index: number, by: -1 | 1) =>
    setGroups((list) => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      next.splice(index + by, 0, item!);
      return next;
    });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (pdf && pdf.size > SOP_PDF_MAX_BYTES) return setError(t("errors.fileTooBig"));
    const kept = groups
      .map((g) => g.boxes.filter((b) => b.heading.trim() || b.text.trim()))
      .filter((boxes) => boxes.length > 0);
    if (kept.some((boxes) => boxes.some((b) => !b.text.trim())))
      return setError(t("errors.sectionEmpty"));
    startTransition(async () => {
      const saved = await saveSopAction({
        id: sop?.id ?? null,
        teamId: teamId === COMPANY ? null : teamId,
        title,
        sections: kept.map((boxes) => boxes.map((b) => ({ heading: b.heading, text: b.text }))),
        link,
        visibilityFloor: visibilityFloor || null,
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
          <legend className="mb-1 font-medium">{t("sections")}</legend>
          <p className="text-sm text-muted">{t("sectionsHint")}</p>
          {groups.map((g, gi) => (
            <div key={g.key} className="flex flex-col gap-2 rounded-xl border-2 border-line p-3">
              <div className="flex items-center gap-1">
                <span className="mr-auto text-sm font-bold text-ink">
                  {t("sectionN", { n: gi + 1 })}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={gi === 0}
                  onClick={() => moveGroup(gi, -1)}
                  aria-label={t("moveUp")}
                >
                  <ArrowUp />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={gi === groups.length - 1}
                  onClick={() => moveGroup(gi, 1)}
                  aria-label={t("moveDown")}
                >
                  <ArrowDown />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={groups.length === 1}
                  onClick={() => setGroups((list) => list.filter((x) => x.key !== g.key))}
                  aria-label={t("removeSection")}
                >
                  <Trash2 />
                </Button>
              </div>
              {g.boxes.map((b, bi) => (
                <div key={b.key} className="flex flex-col gap-2 rounded-lg border border-line p-2">
                  <div className="flex items-center gap-1">
                    <span className="mr-auto text-xs font-semibold text-muted">
                      {t("boxN", { n: bi + 1 })}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={bi === 0}
                      onClick={() => moveBox(g.key, bi, -1)}
                      aria-label={t("moveUp")}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={bi === g.boxes.length - 1}
                      onClick={() => moveBox(g.key, bi, 1)}
                      aria-label={t("moveDown")}
                    >
                      <ArrowDown />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={g.boxes.length === 1}
                      onClick={() => removeBox(g.key, b.key)}
                      aria-label={t("removeBox")}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                  <Input
                    maxLength={200}
                    value={b.heading}
                    onChange={(e) => changeBox(g.key, b.key, { heading: e.target.value })}
                    placeholder={t("sectionHeadingPlaceholder")}
                    aria-label={t("sectionHeading")}
                  />
                  <Textarea
                    rows={4}
                    maxLength={2000}
                    value={b.text}
                    onChange={(e) => changeBox(g.key, b.key, { text: e.target.value })}
                    placeholder={t("sectionTextPlaceholder")}
                    aria-label={t("boxN", { n: bi + 1 })}
                  />
                </div>
              ))}
              {g.boxes.length < MAX_SOP_SECTIONS && (
                <Button type="button" size="sm" variant="secondary" onClick={() => addBox(g.key)}>
                  <Plus /> {t("addBox")}
                </Button>
              )}
            </div>
          ))}
          {groups.length < MAX_SOP_GROUPS && (
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                setGroups((list) => [
                  ...list,
                  { key: nextKey(), boxes: [{ key: nextKey(), heading: "", text: "" }] },
                ])
              }
            >
              <Plus /> {t("addSection")}
            </Button>
          )}
        </fieldset>
        <Field label={t("link")}>
          <Input
            inputMode="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://docs.google.com/…"
          />
        </Field>
        <Field label={t("visibleTo")} hint={t("visibleToHint")}>
          <Select
            value={visibilityFloor}
            onChange={(e) => setVisibilityFloor(e.target.value as SopVisibilityFloor | "")}
          >
            <option value="">{t("visibleToEmployee")}</option>
            {SOP_VISIBILITY_FLOORS.map((floor) => (
              <option key={floor} value={floor}>
                {t(`visibleTo${floor}`)}
              </option>
            ))}
          </Select>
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
