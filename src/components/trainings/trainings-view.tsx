"use client";

import {
  Archive,
  ArchiveRestore,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  GraduationCap,
  Pencil,
  Plus,
  Save,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  addTrainingLinkAction,
  archivePeopleGroupAction,
  assignTrainingAction,
  attachTrainingFileAction,
  clearTrainingPdfAction,
  completeTrainingAction,
  createPeopleGroupAction,
  prepareDocImageAction,
  prepareTrainingAttachmentAction,
  removeTrainingAssignmentAction,
  removeTrainingAttachmentAction,
  renamePeopleGroupAction,
  reorderTrainingAttachmentsAction,
  saveTrainingAction,
  setPeopleGroupMembersAction,
  setTrainingArchivedAction,
} from "@/app/(app)/trainings/actions";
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
import { ErrorText, Field, Input } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { istDate } from "@/lib/dates";
import { LEVEL_DISPLAY_ORDER, type EffectiveLevel } from "@/lib/permissions";
import {
  findTempImageIds,
  htmlToPlainText,
  resolveDocImages,
  trainingSectionsToHtml,
} from "@/lib/rich-doc";
import { createBrowserSupabase } from "@/lib/supabase/client";
import {
  inTrainingAudience,
  myTrainingState,
  type Assignment,
  type MyTrainingState,
  type TeamProgress,
} from "@/lib/trainings";
import { cn } from "@/lib/utils";
import type { PeopleGroup } from "@/server/people-groups";
import type { Training, TrainingsPage } from "@/server/trainings";

type Team = { id: string; name: string };
type PersonChoice = {
  id: string;
  name: string;
  mainTeamId: string;
  extraTeamIds: string[];
  level: EffectiveLevel;
};
const EVERYONE = "everyone";

const useTrainingsLibraryView = createLibraryViewPreference("trainings-library-view");

/** `people`, grouped by role in the owner's own order, dropping empty groups. */
function groupByLevel(people: PersonChoice[]): { level: EffectiveLevel; people: PersonChoice[] }[] {
  return LEVEL_DISPLAY_ORDER.map((level) => ({
    level,
    people: people.filter((p) => p.level === level),
  })).filter((g) => g.people.length > 0);
}

/** A short, two-line description for the card — the document's own first words, or
 * (for a record still on the old boxes shape) the first box with text. Never changes
 * the stored title or content, only what a card shows of it. */
function shortDescription(x: Training): string | null {
  const fromDoc = x.docHtml ? htmlToPlainText(x.docHtml) : "";
  if (fromDoc) return fromDoc.slice(0, 220);
  const firstText = x.steps.flat().find((s) => s.text.trim())?.text;
  return firstText ? firstText.slice(0, 220) : null;
}

/**
 * Trainings (owner, 2026-11-23; free sections from 2026-11-28; premium library
 * redesign 2026-12-09): documents, not meetings. A free list of headed cards (with
 * pictures, tick as you go) the AI & Automation team defines itself — no fixed
 * template — plus a PDF / link. "Given to me" on top with the finish-by date; "I've
 * completed it" when done. The AI Automation team writes, assigns and sees progress;
 * leaders and HODs see progress too.
 */
export function TrainingsView({
  page,
  teams,
  people,
  canPurge,
  names,
  openId,
}: {
  page: TrainingsPage;
  teams: Team[];
  people: PersonChoice[];
  /** May permanently delete an archived training (AI & Automation team + Super Admin). */
  canPurge: boolean;
  names: Record<string, string>;
  /** From an alert link: /trainings?open=<id> */
  openId: string | null;
}) {
  const t = useTranslations("trainings");
  const router = useRouter();
  const { trainings, canEdit, canAssign, canSeeTracker } = page;
  const [query, setQuery] = useState("");
  const [dept, setDept] = useState("all");
  const [sort, setSort] = useState<LibrarySort>("default");
  const [view, setView] = useTrainingsLibraryView();
  const [showArchived, setShowArchived] = useState(false);
  const [form, setForm] = useState<null | { training?: Training }>(null);
  const [assignFor, setAssignFor] = useState<Training | null>(null);
  // Opened from an alert link (/trainings?open=<id>): start right in its detail view.
  const [reading, setReading] = useState<Training | null>(() =>
    openId ? (trainings.find((x) => x.id === openId) ?? null) : null,
  );
  const scrollY = useRef(0);
  const today = istDate();
  const teamName = (id: string | null) =>
    id === null ? t("everyone") : (teams.find((x) => x.id === id)?.name ?? "—");

  const live = trainings.filter((x) => !x.archived);
  const mineIds = Object.keys(page.mine).filter((id) => live.some((x) => x.id === id));
  const stateOf = (id: string): MyTrainingState | null =>
    id in page.mine ? myTrainingState(page.mine[id] ?? null, id in page.completed, today) : null;
  // To do first (late, due today, then by date), finished last.
  const order: Record<MyTrainingState, number> = { late: 0, dueToday: 1, todo: 2, done: 3 };
  const mine = mineIds
    .map((id) => live.find((x) => x.id === id)!)
    .sort(
      (a, b) =>
        order[stateOf(a.id)!] - order[stateOf(b.id)!] ||
        (page.mine[a.id] ?? "9999").localeCompare(page.mine[b.id] ?? "9999"),
    );
  const left = mine.filter((x) => stateOf(x.id) !== "done").length;

  const [, startArchiveTransition] = useTransition();
  function openDetail(x: Training) {
    scrollY.current = window.scrollY;
    setReading(x);
  }
  function closeDetail() {
    setReading(null);
    requestAnimationFrame(() => window.scrollTo(0, scrollY.current));
  }
  function toggleArchive(x: Training) {
    startArchiveTransition(async () => {
      const r = await setTrainingArchivedAction(x.id, !x.archived);
      if (r.ok) {
        toast.success(x.archived ? t("restored") : t("archivedToast"));
        router.refresh();
      } else toast.error(t("errors.generic"));
    });
  }

  const q = query.trim().toLowerCase();
  const pool = trainings.filter((x) => x.archived === showArchived);
  const matches = (x: Training) =>
    !q ||
    [
      x.title,
      htmlToPlainText(x.docHtml),
      ...x.steps.flat().flatMap((s) => [s.heading, s.text]),
    ].some((s) => s.toLowerCase().includes(q));
  const visible = pool.filter(
    (x) =>
      (dept === "all" || (dept === EVERYONE ? x.teamIds.length === 0 : x.teamIds.includes(dept))) &&
      matches(x),
  );
  const sorted = [...visible].sort((a, b) =>
    sort === "za"
      ? b.title.localeCompare(a.title)
      : sort === "az"
        ? a.title.localeCompare(b.title)
        : 0,
  );
  const archivedCount = trainings.filter((x) => x.archived).length;
  const deptOptions = [
    { value: "all", label: t("all") },
    { value: EVERYONE, label: t("everyone") },
    ...teams.map((x) => ({ value: x.id, label: x.name })),
  ];

  function menuFor(x: Training): LibraryMenuItem[] {
    return [
      { key: "open", label: t("openTraining"), icon: Eye, onSelect: () => openDetail(x) },
      ...(canAssign && !x.archived
        ? [{ key: "assign", label: t("assign"), icon: UserPlus, onSelect: () => setAssignFor(x) }]
        : []),
      ...(canEdit && !x.archived
        ? [
            {
              key: "edit",
              label: t("edit"),
              icon: Pencil,
              onSelect: () => setForm({ training: x }),
            },
          ]
        : []),
      ...(canEdit
        ? [
            {
              key: "archive",
              label: x.archived ? t("restore") : t("archive"),
              icon: x.archived ? ArchiveRestore : Archive,
              onSelect: () => toggleArchive(x),
            },
          ]
        : []),
    ];
  }

  const item = (x: Training) => (
    <LibraryItem
      key={x.id}
      mode={view}
      icon={GraduationCap}
      title={x.title}
      description={shortDescription(x)}
      dim={x.archived}
      extra={
        stateOf(x.id) && <StateChip state={stateOf(x.id)!} dueDate={page.mine[x.id] ?? null} />
      }
      badges={
        x.teamIds.length === 0 ? (
          <DeptBadge muted>{t("everyone")}</DeptBadge>
        ) : (
          x.teamIds.map((id) => <DeptBadge key={id}>{teamName(id)}</DeptBadge>)
        )
      }
      menu={<LibraryMenu items={menuFor(x)} label={t("cardActions")} />}
      onOpen={() => openDetail(x)}
    />
  );

  if (reading) {
    return (
      <>
        <TrainingDetail
          training={reading}
          canEdit={canEdit}
          canAssign={canAssign}
          canPurge={canPurge}
          myState={stateOf(reading.id)}
          dueDate={page.mine[reading.id] ?? null}
          completedAt={page.completed[reading.id] ?? null}
          progress={page.progress?.[reading.id] ?? null}
          assignments={page.assignments.filter((a) => a.trainingId === reading.id)}
          teamName={teamName}
          names={names}
          onBack={closeDetail}
          onEdit={() => setForm({ training: reading })}
          onAssign={() => setAssignFor(reading)}
          onPurged={closeDetail}
        />
        {form && (
          <TrainingForm
            training={form.training}
            teams={teams}
            people={people}
            peopleGroups={page.peopleGroups}
            teamName={teamName}
            onClose={() => setForm(null)}
          />
        )}
        {assignFor && (
          <AssignSheet
            training={assignFor}
            assignments={page.assignments.filter((a) => a.trainingId === assignFor.id)}
            teams={teams}
            people={people}
            names={names}
            teamName={teamName}
            onClose={() => setAssignFor(null)}
          />
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <LibraryHeader page="trainings" title={t("title")} subtitle={t("subtitle")}>
        {canEdit && (
          <Button onClick={() => setForm({})}>
            <Plus /> {t("add")}
          </Button>
        )}
        {canSeeTracker && (
          <Button asChild variant="secondary">
            <Link href="/trainings/tracker">
              <GraduationCap /> {t("trackerLink")}
            </Link>
          </Button>
        )}
        {canEdit && archivedCount > 0 && (
          <Button variant="secondary" onClick={() => setShowArchived((v) => !v)}>
            <Archive />{" "}
            {showArchived ? t("backToTrainings") : t("archived", { count: archivedCount })}
          </Button>
        )}
      </LibraryHeader>

      {mine.length > 0 && !showArchived && (
        <section aria-labelledby="mine" className="flex flex-col gap-2">
          <h2 id="mine" className="text-lg font-bold text-ink">
            {t("givenToMe")}{" "}
            <span className="text-sm font-semibold text-muted">
              {left > 0 ? t("leftToDo", { count: left }) : t("allDone")}
            </span>
          </h2>
          <LibraryGrid mode={view}>{mine.map(item)}</LibraryGrid>
        </section>
      )}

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
          {pool.length === 0 ? (canEdit ? t("emptyEditor") : t("empty")) : t("noMatch")}
        </p>
      ) : (
        <LibraryGrid mode={view}>{sorted.map(item)}</LibraryGrid>
      )}

      {form && (
        <TrainingForm
          training={form.training}
          teams={teams}
          people={people}
          peopleGroups={page.peopleGroups}
          teamName={teamName}
          onClose={() => setForm(null)}
        />
      )}
      {assignFor && (
        <AssignSheet
          training={assignFor}
          assignments={page.assignments.filter((a) => a.trainingId === assignFor.id)}
          teams={teams}
          people={people}
          names={names}
          teamName={teamName}
          onClose={() => setAssignFor(null)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// One training — the dedicated document view
// ---------------------------------------------------------------------------

const ticksKey = (t: Training) => `training-ticks:${t.id}:${t.version}`;
function readTicks(t: Training): number[] {
  try {
    const raw = JSON.parse(localStorage.getItem(ticksKey(t)) ?? "[]");
    return Array.isArray(raw) ? raw.filter((n) => Number.isInteger(n)) : [];
  } catch {
    return [];
  }
}
function saveTicks(t: Training, ticks: number[]) {
  try {
    localStorage.setItem(ticksKey(t), JSON.stringify(ticks));
  } catch {
    // Private window / storage off: ticks just aren't remembered.
  }
}

function StateChip({ state, dueDate }: { state: MyTrainingState; dueDate: string | null }) {
  const t = useTranslations("trainings");
  const format = useFormatter();
  const date = dueDate
    ? format.dateTime(new Date(`${dueDate}T00:00:00+05:30`), { day: "numeric", month: "short" })
    : "";
  const [text, tone] =
    state === "done"
      ? [t("state.done"), "bg-green/10 text-green"]
      : state === "late"
        ? [t("state.late", { date }), "bg-red/10 text-red"]
        : state === "dueToday"
          ? [t("state.dueToday"), "bg-haldi/10 text-haldi"]
          : [dueDate ? t("state.by", { date }) : t("state.todo"), "bg-ink/10 text-ink"];
  return (
    <span className={cn("inline-flex w-fit rounded-full px-2 py-0.5 text-xs font-bold", tone)}>
      {state === "done" && <CheckCircle2 className="mr-1 size-3.5" aria-hidden />}
      {text}
    </span>
  );
}

function TrainingDetail({
  training,
  canEdit,
  canAssign,
  canPurge,
  myState,
  dueDate,
  completedAt,
  progress,
  assignments,
  teamName,
  names,
  onBack,
  onEdit,
  onAssign,
  onPurged,
}: {
  training: Training;
  canEdit: boolean;
  canAssign: boolean;
  canPurge: boolean;
  myState: MyTrainingState | null;
  dueDate: string | null;
  completedAt: string | null;
  progress: TeamProgress[] | null;
  assignments: Assignment[];
  teamName: (id: string | null) => string;
  names: Record<string, string>;
  onBack: () => void;
  onEdit: () => void;
  onAssign: () => void;
  onPurged: () => void;
}) {
  const t = useTranslations("trainings");
  const te = useTranslations("errors");
  const format = useFormatter();
  const router = useRouter();
  const [ticks, setTicks] = useState<number[]>(() => readTicks(training));
  const [pending, startTransition] = useTransition();
  const updated = format.dateTime(new Date(training.updatedAt), {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const sections = training.steps;
  const totalBoxes = sections.reduce((n, g) => n + g.length, 0);
  const hasDoc = Boolean(training.docHtml);

  const tick = (i: number) => {
    const next = ticks.includes(i) ? ticks.filter((x) => x !== i) : [...ticks, i];
    setTicks(next);
    saveTicks(training, next);
  };
  const audience =
    training.teamIds.length === 0 && training.peopleIds.length === 0
      ? t("everyone")
      : [
          ...training.teamIds.map((id) => teamName(id)),
          ...training.peopleIds.map((id) => names[id] ?? "—"),
        ].join(", ");

  return (
    <LibraryDetail
      icon={GraduationCap}
      title={training.title}
      meta={<p className="mt-0.5 text-sm [overflow-wrap:anywhere] text-muted">{audience}</p>}
      badges={myState && <StateChip state={myState} dueDate={dueDate} />}
      backLabel={t("back")}
      onBack={onBack}
      actions={
        (canEdit || canAssign) && (
          <div className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
            {assignments.length > 0 && (
              <p className="text-sm text-muted">
                <Users className="mr-1 inline size-4 align-text-bottom" aria-hidden />
                {t("givenTo", {
                  who: assignments
                    .map((a) => (a.teamId ? teamName(a.teamId) : (names[a.employeeId!] ?? "—")))
                    .join(", "),
                })}
              </p>
            )}
            <div className="flex flex-wrap gap-1">
              {!training.archived && canAssign && (
                <Button size="sm" variant="secondary" onClick={onAssign}>
                  <UserPlus /> {t("assign")}
                </Button>
              )}
              {!training.archived && canEdit && (
                <Button size="sm" variant="ghost" onClick={onEdit}>
                  <Pencil /> {t("edit")}
                </Button>
              )}
              {canEdit && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const r = await setTrainingArchivedAction(training.id, !training.archived);
                      if (r.ok) {
                        toast.success(training.archived ? t("restored") : t("archivedToast"));
                        router.refresh();
                      } else toast.error(te("generic"));
                    })
                  }
                >
                  {training.archived ? <ArchiveRestore /> : <Archive />}
                  {training.archived ? t("restore") : t("archive")}
                </Button>
              )}
              {training.archived && canPurge && (
                <DeleteForever
                  kind="training"
                  id={training.id}
                  name={training.title}
                  onDone={() => {
                    router.refresh();
                    onPurged();
                  }}
                />
              )}
            </div>
            {canEdit && (
              <p className="text-xs text-muted">
                {t("versionLine", {
                  version: training.version,
                  date: updated,
                  name: training.updatedBy ? (names[training.updatedBy] ?? "—") : "—",
                })}
              </p>
            )}
          </div>
        )
      }
    >
      <div>
        {hasDoc ? (
          <RichDocBody html={training.docHtml} />
        ) : (
          <h3 className="mb-2 text-sm font-bold text-ink">{t("steps")}</h3>
        )}
        {hasDoc ? null : totalBoxes === 0 ? (
          <p className="text-sm text-muted">{training.hasPdf ? t("stepsInPdf") : t("noText")}</p>
        ) : (
          (() => {
            let flat = -1;
            return (
              <ol className="flex flex-col gap-3">
                {sections.map((group, si) => (
                  <li
                    key={si}
                    className={cn(
                      "flex flex-col gap-2",
                      si > 0 && "border-t border-dashed border-line pt-3",
                    )}
                  >
                    <ol className="flex flex-col gap-2">
                      {group.map((s, bi) => {
                        flat += 1;
                        const i = flat;
                        const checked = ticks.includes(i);
                        return (
                          <li
                            key={bi}
                            className={cn(
                              "rounded-xl border p-3",
                              checked ? "border-green/40 bg-green/5" : "border-line bg-paper",
                            )}
                          >
                            <label className="flex cursor-pointer items-start gap-3">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => tick(i)}
                                className="mt-0.5 size-5 shrink-0 accent-[var(--color-green,#047857)]"
                                aria-label={t("tickStep", { n: i + 1 })}
                              />
                              <span className="min-w-0 flex-1">
                                <span className="mb-0.5 block text-xs font-bold text-muted uppercase">
                                  {s.heading || t("boxN", { n: bi + 1 })}
                                </span>
                                <span
                                  className={cn(
                                    "block text-sm leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap",
                                    checked && "text-muted line-through",
                                  )}
                                >
                                  {s.text}
                                </span>
                              </span>
                            </label>
                            {s.image && (
                              <a
                                href={`/api/trainings/${training.id}/steps/${si}/${bi}?v=${training.version}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-2 block"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={`/api/trainings/${training.id}/steps/${si}/${bi}?v=${training.version}`}
                                  alt={t("stepPicture", { n: i + 1 })}
                                  loading="lazy"
                                  className="max-h-80 w-full rounded-lg border border-line bg-surface object-contain"
                                />
                              </a>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  </li>
                ))}
              </ol>
            );
          })()
        )}
        {!hasDoc && totalBoxes > 0 && (
          <p className="mt-1 text-xs text-muted">
            {t("ticked", { done: ticks.length, total: totalBoxes })}
          </p>
        )}
      </div>

      <AttachmentsReadList
        attachments={training.attachments}
        fileUrl={(attachmentId, download) =>
          `/api/trainings/${training.id}/files/${attachmentId}${download ? "?download=1" : ""}`
        }
      />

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
      </div>

      {!training.archived &&
        (completedAt ? (
          <p className="flex items-center gap-2 rounded-xl bg-green/10 px-3 py-2 font-semibold text-green">
            <CheckCircle2 className="size-5" aria-hidden />
            {t("completedOn", {
              date: format.dateTime(new Date(completedAt), { day: "numeric", month: "short" }),
            })}
          </p>
        ) : (
          <Button
            size="lg"
            block
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const r = await completeTrainingAction(training.id);
                if (r.ok) {
                  toast.success(t("completedToast"));
                  router.refresh();
                } else toast.error(te("generic"));
              })
            }
          >
            <CheckCircle2 /> {t("complete")}
          </Button>
        ))}

      {progress && progress.length > 0 && (
        <Progress rows={progress} teamName={teamName} names={names} />
      )}
    </LibraryDetail>
  );
}

function Progress({
  rows,
  teamName,
  names,
}: {
  rows: TeamProgress[];
  teamName: (id: string | null) => string;
  names: Record<string, string>;
}) {
  const t = useTranslations("trainings");
  const sorted = [...rows].sort((a, b) => teamName(a.teamId).localeCompare(teamName(b.teamId)));
  return (
    <div className="rounded-xl border border-line p-3">
      <h3 className="mb-2 text-sm font-bold text-ink">{t("progress")}</h3>
      <ul className="flex flex-col gap-2">
        {sorted.map((r) => (
          <li key={r.teamId}>
            <details>
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3">
                <span className="w-28 shrink-0 truncate text-sm font-semibold">
                  {teamName(r.teamId)}
                </span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-sunken" aria-hidden>
                  <span
                    className="block h-full rounded-full bg-green"
                    style={{ width: `${r.total ? (r.done / r.total) * 100 : 0}%` }}
                  />
                </span>
                <span className="shrink-0 text-sm tabular-nums">
                  {t("doneCount", { done: r.done, total: r.total })}
                </span>
              </summary>
              {r.pending.length > 0 ? (
                <p className="mt-1 pl-1 text-sm text-muted">
                  {t("pendingNames", {
                    names: r.pending
                      .map((id) => names[id] ?? "—")
                      .sort((a, b) => a.localeCompare(b))
                      .join(", "),
                  })}
                </p>
              ) : (
                <p className="mt-1 pl-1 text-sm text-green">{t("teamAllDone")}</p>
              )}
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Saved people-groups: pick one to fill "For who?" at once, or save the
// current pick as a new one — same checkbox list the "+ Add person" picker
// uses, grouped by role.
// ---------------------------------------------------------------------------

function PeopleGroupsPicker({
  people,
  initialGroups,
  onUse,
}: {
  people: PersonChoice[];
  initialGroups: PeopleGroup[];
  onUse: (memberIds: string[]) => void;
}) {
  const t = useTranslations("trainings");
  const tl = useTranslations("levels");
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState(initialGroups);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftMemberIds, setDraftMemberIds] = useState<string[]>([]);
  const [find, setFind] = useState("");
  const [saving, setSaving] = useState(false);

  function startNew() {
    setEditing("new");
    setDraftName("");
    setDraftMemberIds([]);
    setFind("");
  }
  function startEdit(g: PeopleGroup) {
    setEditing(g.id);
    setDraftName(g.name);
    setDraftMemberIds(g.memberIds);
    setFind("");
  }

  async function saveDraft() {
    if (!draftName.trim() || draftMemberIds.length === 0) return;
    setSaving(true);
    const result =
      editing === "new"
        ? await createPeopleGroupAction(draftName, draftMemberIds)
        : await renamePeopleGroupAction(editing as string, draftName).then((r) =>
            r.ok ? setPeopleGroupMembersAction(editing as string, draftMemberIds) : r,
          );
    setSaving(false);
    if (!result.ok) {
      toast.error(
        result.error === "nameTaken"
          ? t("errors.nameTaken")
          : result.error === "pickSomeone"
            ? t("errors.pickGroupMembers")
            : t("errors.generic"),
      );
      return;
    }
    if (editing === "new") onUse(draftMemberIds);
    const wasNew = editing === "new";
    setGroups((l) =>
      wasNew && result.id
        ? [...l, { id: result.id, name: draftName.trim(), memberIds: draftMemberIds }]
        : l.map((g) =>
            g.id === editing ? { ...g, name: draftName.trim(), memberIds: draftMemberIds } : g,
          ),
    );
    setEditing(null);
  }

  async function archive(g: PeopleGroup) {
    const result = await archivePeopleGroupAction(g.id);
    if (!result.ok) {
      toast.error(t("errors.generic"));
      return;
    }
    setGroups((l) => l.filter((x) => x.id !== g.id));
    if (editing === g.id) setEditing(null);
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-11 items-center gap-1 rounded-full border border-dashed border-line px-3 text-sm font-semibold hover:bg-sunken"
      >
        <Users className="size-4" aria-hidden /> {t("groups")}
      </button>
      {open && (
        <div className="absolute z-10 mt-1 flex w-80 max-w-[90vw] flex-col gap-2 rounded-xl border border-line bg-surface p-2 shadow-lg">
          {editing === null ? (
            <>
              {groups.length === 0 ? (
                <p className="px-1 py-1 text-sm text-muted">{t("noGroupsYet")}</p>
              ) : (
                <ul className="flex max-h-48 flex-col gap-0.5 overflow-y-auto">
                  {groups.map((g) => (
                    <li key={g.id} className="flex items-center gap-1 rounded-lg hover:bg-sunken">
                      <button
                        type="button"
                        onClick={() => onUse(g.memberIds)}
                        className="flex min-h-11 flex-1 items-center gap-2 px-2 text-left"
                      >
                        <span className="min-w-0 flex-1 truncate font-semibold">{g.name}</span>
                        <span className="shrink-0 text-xs text-muted">
                          {t("groupMemberCount", { count: g.memberIds.length })}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(g)}
                        aria-label={t("editGroup", { name: g.name })}
                        className="flex size-9 shrink-0 items-center justify-center rounded-full hover:bg-ink/10"
                      >
                        <Pencil className="size-4" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                onClick={startNew}
                className="inline-flex min-h-11 items-center gap-1 self-start rounded-full border border-dashed border-line px-3 text-sm font-semibold hover:bg-sunken"
              >
                <Plus className="size-4" aria-hidden /> {t("newGroup")}
              </button>
            </>
          ) : (
            <>
              <Input
                autoFocus
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder={t("groupNamePlaceholder")}
                maxLength={100}
              />
              <Input
                type="search"
                value={find}
                onChange={(e) => setFind(e.target.value)}
                placeholder={t("findPerson")}
                aria-label={t("findPerson")}
              />
              <ul className="max-h-48 overflow-y-auto rounded-lg border border-line">
                {groupByLevel(
                  people.filter(
                    (p) => !find.trim() || p.name.toLowerCase().includes(find.trim().toLowerCase()),
                  ),
                ).map((group) => (
                  <li key={group.level}>
                    <p className="sticky top-0 bg-surface px-3 py-1 text-xs font-semibold text-muted">
                      {tl(group.level)}
                    </p>
                    <ul>
                      {group.people.map((p) => (
                        <li key={p.id}>
                          <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 hover:bg-sunken">
                            <input
                              type="checkbox"
                              className="size-5"
                              checked={draftMemberIds.includes(p.id)}
                              onChange={() =>
                                setDraftMemberIds((l) =>
                                  l.includes(p.id) ? l.filter((x) => x !== p.id) : [...l, p.id],
                                )
                              }
                            />
                            <span className="min-w-0 flex-1 truncate">{p.name}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  onClick={saveDraft}
                  disabled={saving || !draftName.trim() || draftMemberIds.length === 0}
                >
                  {t("saveGroup")}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
                  {t("cancel")}
                </Button>
                {editing !== "new" && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => archive(groups.find((g) => g.id === editing) as PeopleGroup)}
                    className="ml-auto text-red"
                  >
                    {t("archiveGroup")}
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Write / edit (AI Automation team)
// ---------------------------------------------------------------------------

function TrainingForm({
  training,
  teams,
  people,
  peopleGroups,
  teamName,
  onClose,
}: {
  training?: Training;
  teams: Team[];
  people: PersonChoice[];
  peopleGroups: PeopleGroup[];
  teamName: (id: string | null) => string;
  onClose: () => void;
}) {
  const t = useTranslations("trainings");
  const tl = useTranslations("levels");
  const te = useTranslations("richEditor");
  const router = useRouter();
  const [teamIds, setTeamIds] = useState<string[]>(training?.teamIds ?? []);
  const [peopleIds, setPeopleIds] = useState<string[]>(training?.peopleIds ?? []);
  const [personPickerOpen, setPersonPickerOpen] = useState(false);
  const [personFind, setPersonFind] = useState("");
  const [title, setTitle] = useState(training?.title ?? "");
  const [docHtml, setDocHtml] = useState<string>(() =>
    training
      ? training.docHtml ||
        trainingSectionsToHtml(
          training.steps,
          (si, bi) => `/api/trainings/${training.id}/steps/${si}/${bi}?v=${training.version}`,
        )
      : "",
  );
  const [link, setLink] = useState(training?.link ?? "");
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const pendingImages = useRef(new Map<string, File>()).current;
  const dirty = useRef(false);

  // The new multi-file/multi-link attachments (migration 7600) can upload the
  // moment they're picked — even before this training is saved the first time,
  // which quietly saves a draft here (same title requirement as the real Save) to
  // get an id, exactly like the old single-PDF flow already did at submit time.
  const [draftId, setDraftId] = useState<string | null>(training?.id ?? null);
  const [attachments, setAttachments] = useState(training?.attachments ?? []);
  const [attachBusy, setAttachBusy] = useState(false);
  const [hasPdf, setHasPdf] = useState(Boolean(training?.hasPdf));
  const [pdfName, setPdfName] = useState(training?.pdfName ?? null);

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
    const saved = await saveTrainingAction({
      id: null,
      teamIds,
      peopleIds,
      title,
      steps: [],
      docHtml,
      link,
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
    const result = await clearTrainingPdfAction(id);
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
      const saved = await saveTrainingAction({
        id: draftId,
        teamIds,
        peopleIds,
        title,
        steps: [],
        docHtml,
        link,
      });
      if (!saved.ok || !saved.id)
        return setError(t(`errors.${saved.ok ? "generic" : saved.error}`));
      const id = saved.id;
      setDraftId(id);

      if (findTempImageIds(docHtml).length > 0) {
        const resolved = await resolveDocImages(
          docHtml,
          pendingImages,
          (file) => prepareDocImageAction(id, file),
          upload,
          (name) => `/api/trainings/${id}/doc-images/${name}`,
        );
        if (!resolved.ok) return setError(t(`errors.${resolved.error}`));
        const resaved = await saveTrainingAction({
          id,
          teamIds,
          peopleIds,
          title,
          steps: [],
          docHtml: resolved.html,
          link,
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
      title={training ? t("editTitle") : t("add")}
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
              form="training-doc-form"
              size="lg"
              disabled={pending || attachBusy || !title.trim()}
            >
              <Save /> {pending ? t("saving") : t("save")}
            </Button>
          </div>
        )
      }
    >
      {preview ? (
        <div className="mx-auto flex max-w-[720px] flex-col gap-3">
          <h2 className="text-2xl font-bold [overflow-wrap:anywhere] text-[#0f172a] dark:text-[#f1f5f9]">
            {title || t("trainingTitle")}
          </h2>
          <p className="text-sm text-muted">
            {(() => {
              const parts = [
                ...teamIds.map((id) => teamName(id)),
                ...peopleIds.map((id) => people.find((p) => p.id === id)?.name ?? "—"),
              ];
              return parts.length ? parts.join(", ") : teamName(null);
            })()}
          </p>
          <RichDocBody html={docHtml} />
          {hasPdf && (
            <p className="text-sm font-semibold text-muted">
              <FileText className="mr-1 inline size-4 align-text-bottom" aria-hidden />
              {pdfName ?? t("hasPdf")}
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
          id="training-doc-form"
          onSubmit={submit}
          className="mx-auto flex max-w-[720px] flex-col gap-4"
        >
          <Field label={t("trainingTitle")}>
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
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 font-medium">{t("forWho")}</legend>
            <p className="mb-1 text-sm text-muted">{t("forWhoHint")}</p>
            <div className="flex flex-wrap gap-1.5">
              {teams.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={teamIds.includes(x.id)}
                  onClick={() => {
                    setTeamIds((l) =>
                      l.includes(x.id) ? l.filter((id) => id !== x.id) : [...l, x.id],
                    );
                    dirty.current = true;
                  }}
                  className={cn(
                    "inline-flex min-h-11 items-center rounded-full border px-3 text-sm font-semibold",
                    teamIds.includes(x.id)
                      ? "border-ink bg-ink text-ink-foreground"
                      : "border-line bg-surface hover:bg-sunken",
                  )}
                >
                  {x.name}
                </button>
              ))}
            </div>
            {peopleIds.length > 0 && (
              <div className="mt-1.5 flex flex-col gap-1.5">
                {groupByLevel(peopleIds.flatMap((id) => people.filter((p) => p.id === id))).map(
                  (group) => (
                    <div key={group.level} className="flex flex-wrap items-center gap-1.5">
                      <span className="min-h-11 content-center text-xs font-semibold text-muted">
                        {tl(group.level)}
                      </span>
                      {group.people.map((person) => (
                        <span
                          key={person.id}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-ink bg-ink pr-2 pl-3 text-sm font-semibold text-ink-foreground"
                        >
                          {person.name}
                          <button
                            type="button"
                            onClick={() => {
                              setPeopleIds((l) => l.filter((x) => x !== person.id));
                              dirty.current = true;
                            }}
                            aria-label={t("removePerson", { name: person.name })}
                            className="flex size-6 items-center justify-center rounded-full hover:bg-ink-foreground/20"
                          >
                            <X className="size-3.5" aria-hidden />
                          </button>
                        </span>
                      ))}
                    </div>
                  ),
                )}
              </div>
            )}
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <button
                type="button"
                aria-expanded={personPickerOpen}
                onClick={() => setPersonPickerOpen((v) => !v)}
                className="inline-flex min-h-11 items-center gap-1 rounded-full border border-dashed border-line px-3 text-sm font-semibold hover:bg-sunken"
              >
                <Plus className="size-4" aria-hidden /> {t("addPerson")}
              </button>
              <PeopleGroupsPicker
                people={people}
                initialGroups={peopleGroups}
                onUse={(memberIds) => {
                  setPeopleIds((l) => [...new Set([...l, ...memberIds])]);
                  dirty.current = true;
                }}
              />
            </div>
            {personPickerOpen && (
              <div className="mt-1 flex flex-col gap-2 rounded-xl border border-line p-2">
                <Input
                  type="search"
                  value={personFind}
                  onChange={(e) => setPersonFind(e.target.value)}
                  placeholder={t("findPerson")}
                  aria-label={t("findPerson")}
                />
                <ul className="max-h-48 overflow-y-auto rounded-lg border border-line">
                  {groupByLevel(
                    people.filter(
                      (p) =>
                        !personFind.trim() ||
                        p.name.toLowerCase().includes(personFind.trim().toLowerCase()),
                    ),
                  ).map((group) => (
                    <li key={group.level}>
                      <p className="sticky top-0 bg-surface px-3 py-1 text-xs font-semibold text-muted">
                        {tl(group.level)}
                      </p>
                      <ul>
                        {group.people.map((p) => (
                          <li key={p.id}>
                            <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 hover:bg-sunken">
                              <input
                                type="checkbox"
                                className="size-5"
                                checked={peopleIds.includes(p.id)}
                                onChange={() => {
                                  setPeopleIds((l) =>
                                    l.includes(p.id) ? l.filter((x) => x !== p.id) : [...l, p.id],
                                  );
                                  dirty.current = true;
                                }}
                              />
                              <span className="min-w-0 flex-1 truncate">{p.name}</span>
                              <span className="shrink-0 text-xs text-muted">
                                {teamName(p.mainTeamId)}
                              </span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </fieldset>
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
            prepareUpload={(id, file) => prepareTrainingAttachmentAction(id, file)}
            attachFile={async (id, file) => {
              const r = await attachTrainingFileAction(id, file);
              if (r.ok && r.attachments) setAttachments(r.attachments);
              return r;
            }}
            addLink={async (id, l) => {
              const r = await addTrainingLinkAction(id, l);
              if (r.ok && r.attachments) setAttachments(r.attachments);
              return r;
            }}
            removeAttachment={async (id, attachmentId) => {
              const r = await removeTrainingAttachmentAction(id, attachmentId);
              if (r.ok && r.attachments) setAttachments(r.attachments);
              return r;
            }}
            reorder={async (id, orderedIds) => {
              const r = await reorderTrainingAttachmentsAction(id, orderedIds);
              if (r.ok && r.attachments) setAttachments(r.attachments);
              return r;
            }}
            fileUrl={(attachmentId, download) =>
              `/api/trainings/${draftId ?? ""}/files/${attachmentId}${download ? "?download=1" : ""}`
            }
            onBusyChange={setAttachBusy}
            onChanged={() => {
              dirty.current = true;
            }}
            legacyPdfName={pdfName}
            hasLegacyPdf={hasPdf}
            onClearLegacyPdf={clearPdf}
            legacyPdfUrl={`/api/trainings/${draftId ?? ""}/pdf`}
            legacyLink={link}
            onLegacyLinkChange={(v) => {
              setLink(v);
              dirty.current = true;
            }}
          />
          {training && (
            <p className="text-sm text-muted">
              {t("versionHint", { version: training.version + 1 })}
            </p>
          )}
          {error && <ErrorText>{error}</ErrorText>}
        </form>
      )}
    </DocumentModal>
  );
}

// ---------------------------------------------------------------------------
// Give it to departments / people (AI Automation team)
// ---------------------------------------------------------------------------

function AssignSheet({
  training,
  assignments,
  teams,
  people,
  names,
  teamName,
  onClose,
}: {
  training: Training;
  assignments: Assignment[];
  teams: Team[];
  people: PersonChoice[];
  names: Record<string, string>;
  teamName: (id: string | null) => string;
  onClose: () => void;
}) {
  const t = useTranslations("trainings");
  const format = useFormatter();
  const router = useRouter();
  const today = istDate();
  // A department's training can only go to its own department(s).
  const teamChoices = training.teamIds.length
    ? teams.filter((x) => training.teamIds.includes(x.id))
    : teams;
  // Anyone in the training's own audience — a department, or added by name.
  const peopleChoices =
    training.teamIds.length || training.peopleIds.length
      ? people.filter((p) =>
          inTrainingAudience(
            p.id,
            people.map((x) => ({ ...x, active: true, isHidden: false })),
            training.teamIds,
            training.peopleIds,
          ),
        )
      : people;
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [personIds, setPersonIds] = useState<string[]>([]);
  const [find, setFind] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const flip = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  const f = find.trim().toLowerCase();
  const shownPeople = peopleChoices.filter((p) => !f || p.name.toLowerCase().includes(f));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const r = await assignTrainingAction({
        trainingId: training.id,
        teamIds,
        employeeIds: personIds,
        dueDate: dueDate || null,
      });
      if (!r.ok) return setError(t(`errors.${r.error}`));
      toast.success(t("assigned"));
      router.refresh();
      onClose();
    });
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={t("assignTitle")}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <p className="font-semibold [overflow-wrap:anywhere]">{training.title}</p>

        {assignments.length > 0 && (
          <div className="flex flex-col gap-1">
            <h3 className="text-sm font-bold text-ink">{t("alreadyGiven")}</h3>
            <ul className="flex flex-col gap-1">
              {assignments.map((a) => (
                <li key={a.id} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">
                    {a.teamId ? teamName(a.teamId) : (names[a.employeeId!] ?? "—")}
                    {a.dueDate &&
                      ` · ${t("state.by", {
                        date: format.dateTime(new Date(`${a.dueDate}T00:00:00+05:30`), {
                          day: "numeric",
                          month: "short",
                        }),
                      })}`}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() =>
                      startTransition(async () => {
                        const r = await removeTrainingAssignmentAction(a.id);
                        if (r.ok) {
                          toast.success(t("takenBack"));
                          router.refresh();
                        } else setError(t("errors.generic"));
                      })
                    }
                  >
                    <X /> {t("takeBack")}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 font-medium">{t("departments")}</legend>
          <div className="flex flex-wrap gap-1.5">
            {teamChoices.map((x) => (
              <button
                key={x.id}
                type="button"
                aria-pressed={teamIds.includes(x.id)}
                onClick={() => setTeamIds((l) => flip(l, x.id))}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-full border px-3 text-sm font-semibold",
                  teamIds.includes(x.id)
                    ? "border-ink bg-ink text-ink-foreground"
                    : "border-line bg-surface hover:bg-sunken",
                )}
              >
                {x.name}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 font-medium">
            {t("people")} {personIds.length > 0 && `(${personIds.length})`}
          </legend>
          <Input
            type="search"
            value={find}
            onChange={(e) => setFind(e.target.value)}
            placeholder={t("findPerson")}
            aria-label={t("findPerson")}
          />
          <ul className="max-h-56 overflow-y-auto rounded-xl border border-line">
            {shownPeople.map((p) => (
              <li key={p.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 hover:bg-sunken">
                  <input
                    type="checkbox"
                    className="size-5"
                    checked={personIds.includes(p.id)}
                    onChange={() => setPersonIds((l) => flip(l, p.id))}
                  />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <span className="shrink-0 text-xs text-muted">{teamName(p.mainTeamId)}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>

        <Field label={t("finishBy")} hint={t("finishByHint")}>
          <Input
            type="date"
            min={today}
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </Field>

        {error && <ErrorText>{error}</ErrorText>}
        <Button
          type="submit"
          size="lg"
          block
          disabled={pending || teamIds.length + personIds.length === 0}
        >
          <UserPlus /> {t("give")}
        </Button>
      </form>
    </Sheet>
  );
}
