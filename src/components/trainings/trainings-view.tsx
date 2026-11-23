"use client";

import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  Pencil,
  Plus,
  Save,
  Search,
  Upload,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  attachTrainingPdfAction,
  prepareTrainingPdfAction,
  saveTrainingAction,
  setTrainingArchivedAction,
} from "@/app/(app)/trainings/actions";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { TRAINING_PDF_MAX_BYTES } from "@/lib/trainings";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { Training } from "@/server/trainings";

type Team = { id: string; name: string };
const EVERYONE = "everyone";

/**
 * Training library (owner, 2026-11-23): no meetings — each training is the problem it
 * solves, the steps to follow and a PDF / link. Everyone reads; the AI Automation team
 * and the Super Admin add and change them.
 */
export function TrainingsView({
  trainings,
  teams,
  canEdit,
  names,
}: {
  trainings: Training[];
  teams: Team[];
  canEdit: boolean;
  names: Record<string, string>;
}) {
  const t = useTranslations("trainings");
  const [query, setQuery] = useState("");
  const [dept, setDept] = useState("all");
  const [showArchived, setShowArchived] = useState(false);
  const [form, setForm] = useState<null | { training?: Training }>(null);
  const teamName = (id: string | null) =>
    id === null ? t("everyone") : (teams.find((x) => x.id === id)?.name ?? "—");

  const q = query.trim().toLowerCase();
  const pool = trainings.filter((x) => x.archived === showArchived);
  const visible = pool.filter(
    (x) =>
      (dept === "all" || (dept === EVERYONE ? x.teamId === null : x.teamId === dept)) &&
      (!q ||
        x.title.toLowerCase().includes(q) ||
        x.problem.toLowerCase().includes(q) ||
        x.body.toLowerCase().includes(q)),
  );
  // For everyone first, then departments A–Z.
  const groupIds = [
    ...(pool.some((x) => x.teamId === null) ? [null] : []),
    ...teams.filter((x) => pool.some((tr) => tr.teamId === x.id)).map((x) => x.id),
  ];
  const archivedCount = trainings.filter((x) => x.archived).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {canEdit && (
          <Button onClick={() => setForm({})}>
            <Plus /> {t("add")}
          </Button>
        )}
        {canEdit && archivedCount > 0 && (
          <Button variant="secondary" onClick={() => setShowArchived((v) => !v)}>
            <Archive />{" "}
            {showArchived ? t("backToTrainings") : t("archived", { count: archivedCount })}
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
            ...groupIds.map((id) => ({ id: id ?? EVERYONE, name: teamName(id) })),
          ].map((x) => (
            <button
              key={x.id}
              type="button"
              aria-pressed={dept === x.id}
              onClick={() => setDept(x.id)}
              className={cn(
                "inline-flex min-h-11 items-center rounded-full border px-3 text-sm font-semibold",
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
          {trainings.length === 0 ? (canEdit ? t("emptyEditor") : t("empty")) : t("noMatch")}
        </p>
      ) : (
        groupIds
          .filter((id) => visible.some((x) => x.teamId === id))
          .map((id) => (
            <section key={id ?? EVERYONE} className="flex flex-col gap-2">
              <h2 className="border-b border-line pb-1 text-lg font-bold text-ink">
                {teamName(id)}
              </h2>
              <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2 lg:items-start">
                {visible
                  .filter((x) => x.teamId === id)
                  .map((x) => (
                    <TrainingCard
                      key={x.id}
                      training={x}
                      canEdit={canEdit}
                      updatedBy={x.updatedBy ? (names[x.updatedBy] ?? "—") : "—"}
                      onEdit={() => setForm({ training: x })}
                    />
                  ))}
              </ul>
            </section>
          ))
      )}

      {form && (
        <TrainingForm
          training={form.training}
          teams={teams}
          teamName={teamName}
          onClose={() => setForm(null)}
        />
      )}
    </div>
  );
}

function TrainingCard({
  training,
  canEdit,
  updatedBy,
  onEdit,
}: {
  training: Training;
  canEdit: boolean;
  updatedBy: string;
  onEdit: () => void;
}) {
  const t = useTranslations("trainings");
  const te = useTranslations("errors");
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const updated = format.dateTime(new Date(training.updatedAt), {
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
        className="flex min-h-11 w-full items-start gap-3 p-4 text-left hover:bg-sunken/60"
      >
        <GraduationCap className="mt-0.5 size-5 shrink-0 text-ink" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block leading-snug font-bold [overflow-wrap:anywhere]">
            {training.title}
          </span>
          {training.problem && !open && (
            <span className="mt-0.5 line-clamp-2 block text-sm [overflow-wrap:anywhere] text-muted">
              {training.problem}
            </span>
          )}
          <span className="mt-0.5 block text-xs text-muted">
            {t("versionLine", { version: training.version, date: updated, name: updatedBy })}
            {training.hasPdf && ` · ${t("hasPdf")}`}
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
          {training.problem && (
            <div>
              <h3 className="mb-1 text-sm font-bold text-ink">{t("problem")}</h3>
              <p className="text-sm leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">
                {training.problem}
              </p>
            </div>
          )}
          <div>
            <h3 className="mb-1 text-sm font-bold text-ink">{t("steps")}</h3>
            {training.body ? (
              <div className="text-sm leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">
                {training.body}
              </div>
            ) : (
              <p className="text-sm text-muted">
                {training.hasPdf ? t("stepsInPdf") : t("noText")}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {training.hasPdf && (
              <>
                <Button size="sm" variant="secondary" asChild>
                  <a
                    href={`/api/trainings/${training.id}/pdf`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <FileText /> {t("openPdf")}
                  </a>
                </Button>
                <Button size="sm" variant="ghost" asChild>
                  <a href={`/api/trainings/${training.id}/pdf?download=1`}>
                    <Download /> {t("download")}
                  </a>
                </Button>
              </>
            )}
            {training.link && (
              <Button size="sm" variant="secondary" asChild>
                <a href={training.link} target="_blank" rel="noopener noreferrer">
                  <ExternalLink /> {t("openLink")}
                </a>
              </Button>
            )}
            {canEdit && (
              <span className="ml-auto flex gap-1">
                {!training.archived && (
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
                      const r = await setTrainingArchivedAction(training.id, !training.archived);
                      if (r.ok)
                        toast.success(training.archived ? t("restored") : t("archivedToast"));
                      else toast.error(te("generic"));
                    })
                  }
                >
                  {training.archived ? <ArchiveRestore /> : <Archive />}
                  {training.archived ? t("restore") : t("archive")}
                </Button>
              </span>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

function TrainingForm({
  training,
  teams,
  teamName,
  onClose,
}: {
  training?: Training;
  teams: Team[];
  teamName: (id: string | null) => string;
  onClose: () => void;
}) {
  const t = useTranslations("trainings");
  const router = useRouter();
  const [teamId, setTeamId] = useState<string>(training?.teamId ?? EVERYONE);
  const [title, setTitle] = useState(training?.title ?? "");
  const [problem, setProblem] = useState(training?.problem ?? "");
  const [body, setBody] = useState(training?.body ?? "");
  const [link, setLink] = useState(training?.link ?? "");
  const [pdf, setPdf] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (pdf && pdf.size > TRAINING_PDF_MAX_BYTES) return setError(t("errors.fileTooBig"));
    startTransition(async () => {
      const saved = await saveTrainingAction({
        id: training?.id ?? null,
        teamId: teamId === EVERYONE ? null : teamId,
        title,
        problem,
        body,
        link,
      });
      if (!saved.ok || !saved.id)
        return setError(t(`errors.${saved.ok ? "generic" : saved.error}`));
      if (pdf) {
        const prepared = await prepareTrainingPdfAction(saved.id, {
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
        const attached = await attachTrainingPdfAction(saved.id, {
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
    <Sheet open onOpenChange={(o) => !o && onClose()} title={training ? t("editTitle") : t("add")}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label={t("trainingTitle")}>
          <Input
            required
            autoFocus
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t("titlePlaceholder")}
          />
        </Field>
        <Field label={t("forWho")}>
          <Select value={teamId} onChange={(e) => setTeamId(e.target.value)}>
            <option value={EVERYONE}>{teamName(null)}</option>
            {teams.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("problem")}>
          <Textarea
            rows={3}
            maxLength={5000}
            value={problem}
            onChange={(e) => setProblem(e.target.value)}
            placeholder={t("problemPlaceholder")}
          />
        </Field>
        <Field label={t("steps")}>
          <Textarea
            rows={8}
            maxLength={20000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={t("stepsPlaceholder")}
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
            {training?.hasPdf && !pdf && <span className="text-sm text-muted">{t("pdfKept")}</span>}
          </span>
        </label>
        <Field label={t("link")}>
          <Input
            inputMode="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://docs.google.com/…"
          />
        </Field>
        {training && (
          <p className="text-sm text-muted">
            {t("versionHint", { version: training.version + 1 })}
          </p>
        )}
        {error && <ErrorText>{error}</ErrorText>}
        <Button type="submit" size="lg" block disabled={pending || !title.trim()}>
          <Save /> {pending ? t("saving") : t("save")}
        </Button>
      </form>
    </Sheet>
  );
}
