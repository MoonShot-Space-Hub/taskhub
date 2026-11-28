"use client";

import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  ImagePlus,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  assignTrainingAction,
  attachStepImagesAction,
  attachTrainingPdfAction,
  completeTrainingAction,
  prepareStepImageAction,
  prepareTrainingPdfAction,
  removeTrainingAssignmentAction,
  saveTrainingAction,
  setTrainingArchivedAction,
} from "@/app/(app)/trainings/actions";
import { DeleteForever } from "@/components/delete-forever";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { istDate } from "@/lib/dates";
import { shrinkImage } from "@/lib/shrink-image";
import { createBrowserSupabase } from "@/lib/supabase/client";
import {
  TRAINING_IMAGE_MAX_BYTES,
  TRAINING_MAX_SECTIONS,
  TRAINING_MAX_STEPS,
  TRAINING_PDF_MAX_BYTES,
  myTrainingState,
  type Assignment,
  type MyTrainingState,
  type TeamProgress,
} from "@/lib/trainings";
import { cn } from "@/lib/utils";
import type { Training, TrainingsPage } from "@/server/trainings";

type Team = { id: string; name: string };
type PersonChoice = { id: string; name: string; mainTeamId: string; extraTeamIds: string[] };
const EVERYONE = "everyone";

/**
 * Trainings (owner, 2026-11-23; free sections from 2026-11-28): documents, not
 * meetings. A free list of headed cards (with pictures, tick as you go) the AI &
 * Automation team defines itself — no fixed template — plus a PDF / link. "Given to
 * me" on top with the finish-by date; "I've completed it" when done. The AI Automation
 * team writes, assigns and sees progress; leaders and HODs see progress too.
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
  const { trainings, canEdit, canAssign } = page;
  const [query, setQuery] = useState("");
  const [dept, setDept] = useState("all");
  const [showArchived, setShowArchived] = useState(false);
  const [form, setForm] = useState<null | { training?: Training }>(null);
  const [assignFor, setAssignFor] = useState<Training | null>(null);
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

  const q = query.trim().toLowerCase();
  const pool = trainings.filter((x) => x.archived === showArchived);
  const matches = (x: Training) =>
    !q ||
    [x.title, ...x.steps.flat().flatMap((s) => [s.heading, s.text])].some((s) =>
      s.toLowerCase().includes(q),
    );
  const visible = pool.filter(
    (x) =>
      (dept === "all" || (dept === EVERYONE ? x.teamId === null : x.teamId === dept)) && matches(x),
  );
  const groupIds = [
    ...(pool.some((x) => x.teamId === null) ? [null] : []),
    ...teams.filter((x) => pool.some((tr) => tr.teamId === x.id)).map((x) => x.id),
  ];
  const archivedCount = trainings.filter((x) => x.archived).length;

  const card = (x: Training) => (
    <TrainingCard
      key={x.id}
      training={x}
      canEdit={canEdit}
      canAssign={canAssign}
      canPurge={canPurge}
      myState={stateOf(x.id)}
      dueDate={page.mine[x.id] ?? null}
      completedAt={page.completed[x.id] ?? null}
      progress={page.progress?.[x.id] ?? null}
      assignments={page.assignments.filter((a) => a.trainingId === x.id)}
      teamName={teamName}
      names={names}
      startOpen={openId === x.id}
      onEdit={() => setForm({ training: x })}
      onAssign={() => setAssignFor(x)}
    />
  );

  return (
    <div className="flex flex-col gap-5">
      {mine.length > 0 && !showArchived && (
        <section aria-labelledby="mine" className="flex flex-col gap-2">
          <h2 id="mine" className="text-lg font-bold text-ink">
            {t("givenToMe")}{" "}
            <span className="text-sm font-semibold text-muted">
              {left > 0 ? t("leftToDo", { count: left }) : t("allDone")}
            </span>
          </h2>
          <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2 lg:items-start">{mine.map(card)}</ul>
        </section>
      )}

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
          {/* "No match" only when a search / department hides trainings that exist. */}
          {pool.length === 0 ? (canEdit ? t("emptyEditor") : t("empty")) : t("noMatch")}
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
                {visible.filter((x) => x.teamId === id).map(card)}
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
// One training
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
    <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-bold", tone)}>
      {state === "done" && <CheckCircle2 className="mr-1 size-3.5" aria-hidden />}
      {text}
    </span>
  );
}

function TrainingCard({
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
  startOpen,
  onEdit,
  onAssign,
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
  startOpen: boolean;
  onEdit: () => void;
  onAssign: () => void;
}) {
  const t = useTranslations("trainings");
  const te = useTranslations("errors");
  const format = useFormatter();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [ticks, setTicks] = useState<number[]>([]);
  const [pending, startTransition] = useTransition();
  const ref = useRef<HTMLLIElement>(null);
  const updated = format.dateTime(new Date(training.updatedAt), {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const sections = training.steps;
  const totalBoxes = sections.reduce((n, g) => n + g.length, 0);
  const firstBoxText = sections[0]?.[0]?.text;

  const toggle = (next = !open) => {
    if (next) setTicks(readTicks(training));
    setOpen(next);
  };
  // Opened from an alert: open this one and bring it into view (once).
  const opened = useRef(false);
  useEffect(() => {
    if (!startOpen || opened.current) return;
    opened.current = true;
    toggle(true);
    ref.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startOpen]);

  const tick = (i: number) => {
    const next = ticks.includes(i) ? ticks.filter((x) => x !== i) : [...ticks, i];
    setTicks(next);
    saveTicks(training, next);
  };
  const total = progress?.reduce((n, r) => n + r.total, 0) ?? 0;
  const done = progress?.reduce((n, r) => n + r.done, 0) ?? 0;

  return (
    <li
      ref={ref}
      className={cn(
        "glass overflow-hidden rounded-2xl border",
        myState === "late" ? "border-red/40" : "border-line",
      )}
    >
      <button
        type="button"
        onClick={() => toggle()}
        aria-expanded={open}
        className="flex min-h-11 w-full items-start gap-3 p-4 text-left hover:bg-sunken/60"
      >
        <GraduationCap className="mt-0.5 size-5 shrink-0 text-ink" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block leading-snug font-bold [overflow-wrap:anywhere]">
            {training.title}
          </span>
          {firstBoxText && !open && (
            <span className="mt-0.5 line-clamp-2 block text-sm [overflow-wrap:anywhere] text-muted">
              {firstBoxText}
            </span>
          )}
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            {myState && <StateChip state={myState} dueDate={dueDate} />}
            {totalBoxes > 0 && <span>{t("stepCount", { count: totalBoxes })}</span>}
            {training.hasPdf && <span>· {t("hasPdf")}</span>}
            {progress && total > 0 && <span>· {t("doneCount", { done, total })}</span>}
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
        <div className="flex flex-col gap-4 border-t border-line px-4 py-4">
          <div>
            <h3 className="mb-2 text-sm font-bold text-ink">{t("steps")}</h3>
            {totalBoxes === 0 ? (
              <p className="text-sm text-muted">
                {training.hasPdf ? t("stepsInPdf") : t("noText")}
              </p>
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
            {totalBoxes > 0 && (
              <p className="mt-1 text-xs text-muted">
                {t("ticked", { done: ticks.length, total: totalBoxes })}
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

          {(canEdit || canAssign) && (
            <div className="flex flex-col gap-2 border-t border-line pt-3">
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
                        if (r.ok)
                          toast.success(training.archived ? t("restored") : t("archivedToast"));
                        else toast.error(te("generic"));
                      })
                    }
                  >
                    {training.archived ? <ArchiveRestore /> : <Archive />}
                    {training.archived ? t("restore") : t("archive")}
                  </Button>
                )}
                {training.archived && canPurge && (
                  <DeleteForever kind="training" id={training.id} name={training.title} />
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
          )}
        </div>
      )}
    </li>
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
// Write / edit (AI Automation team)
// ---------------------------------------------------------------------------

type DraftStep = {
  key: number;
  heading: string;
  text: string;
  image: string | null;
  file: File | null;
};
type DraftSection = { key: number; boxes: DraftStep[] };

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
  const keySeq = useRef(0);
  const nextKey = () => ++keySeq.current;
  const [teamId, setTeamId] = useState<string>(training?.teamId ?? EVERYONE);
  const [title, setTitle] = useState(training?.title ?? "");
  const [sections, setSections] = useState<DraftSection[]>(() => {
    const start = training?.steps.length
      ? training.steps
      : [[{ heading: "", text: "", image: null }]];
    let key = 1000;
    return start.map((group) => ({
      key: key++,
      boxes: group.map((s) => ({
        key: key++,
        heading: s.heading,
        text: s.text,
        image: s.image,
        file: null,
      })),
    }));
  });
  const [link, setLink] = useState(training?.link ?? "");
  const [pdf, setPdf] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const changeBox = (sectionKey: number, boxKey: number, patch: Partial<DraftStep>) =>
    setSections((list) =>
      list.map((sec) =>
        sec.key !== sectionKey
          ? sec
          : { ...sec, boxes: sec.boxes.map((b) => (b.key === boxKey ? { ...b, ...patch } : b)) },
      ),
    );
  const moveBox = (sectionKey: number, index: number, by: -1 | 1) =>
    setSections((list) =>
      list.map((sec) => {
        if (sec.key !== sectionKey) return sec;
        const next = [...sec.boxes];
        const [item] = next.splice(index, 1);
        next.splice(index + by, 0, item!);
        return { ...sec, boxes: next };
      }),
    );
  const addBox = (sectionKey: number) =>
    setSections((list) =>
      list.map((sec) =>
        sec.key !== sectionKey
          ? sec
          : {
              ...sec,
              boxes: [
                ...sec.boxes,
                { key: nextKey(), heading: "", text: "", image: null, file: null },
              ],
            },
      ),
    );
  const removeBox = (sectionKey: number, boxKey: number) =>
    setSections((list) =>
      list.map((sec) =>
        sec.key !== sectionKey ? sec : { ...sec, boxes: sec.boxes.filter((b) => b.key !== boxKey) },
      ),
    );
  const moveSection = (index: number, by: -1 | 1) =>
    setSections((list) => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      next.splice(index + by, 0, item!);
      return next;
    });

  async function upload(path: string, token: string, blob: Blob, type: string) {
    const { error: e } = await createBrowserSupabase()
      .storage.from("chat-files")
      .uploadToSignedUrl(path, token, blob, { contentType: type });
    return !e;
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (pdf && pdf.size > TRAINING_PDF_MAX_BYTES) return setError(t("errors.fileTooBig"));
    // Empty cards are left out; a picture needs words with it.
    const kept = sections
      .map((sec) => sec.boxes.filter((s) => s.text.trim() || s.file || s.image))
      .filter((boxes) => boxes.length > 0);
    if (kept.some((boxes) => boxes.some((s) => !s.text.trim())))
      return setError(t("errors.stepEmpty"));
    startTransition(async () => {
      const saved = await saveTrainingAction({
        id: training?.id ?? null,
        teamId: teamId === EVERYONE ? null : teamId,
        title,
        steps: kept.map((boxes) =>
          boxes.map((s) => ({
            heading: s.heading,
            text: s.text,
            image: s.file ? null : s.image,
          })),
        ),
        link,
      });
      if (!saved.ok || !saved.id)
        return setError(t(`errors.${saved.ok ? "generic" : saved.error}`));
      const id = saved.id;

      const images: { sectionIndex: number; index: number; path: string }[] = [];
      for (const [sectionIndex, boxes] of kept.entries()) {
        for (const [index, s] of boxes.entries()) {
          if (!s.file) continue;
          const small = await shrinkImage(s.file);
          const type = small.blob.type || s.file.type;
          if (small.blob.size > TRAINING_IMAGE_MAX_BYTES) return setError(t("errors.imageTooBig"));
          const prepared = await prepareStepImageAction(id, {
            name: small.name,
            size: small.blob.size,
            mime: type,
          });
          if (!prepared.ok) return setError(t(`errors.${prepared.error}`));
          if (!(await upload(prepared.path, prepared.token, small.blob, type)))
            return setError(t("errors.generic"));
          images.push({ sectionIndex, index, path: prepared.path });
        }
      }
      if (images.length) {
        const attached = await attachStepImagesAction(id, images);
        if (!attached.ok) return setError(t(`errors.${attached.error}`));
      }

      if (pdf) {
        const prepared = await prepareTrainingPdfAction(id, {
          name: pdf.name,
          size: pdf.size,
          mime: pdf.type || "application/pdf",
        });
        if (!prepared.ok) return setError(t(`errors.${prepared.error}`));
        if (!(await upload(prepared.path, prepared.token, pdf, "application/pdf")))
          return setError(t("errors.generic"));
        const attached = await attachTrainingPdfAction(id, { path: prepared.path, name: pdf.name });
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
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 font-medium">{t("steps")}</legend>
          <p className="text-sm text-muted">{t("stepsHint")}</p>
          {sections.map((sec, si) => (
            <div key={sec.key} className="flex flex-col gap-2 rounded-xl border-2 border-line p-3">
              <div className="flex items-center gap-1">
                <span className="mr-auto text-sm font-bold text-ink">
                  {t("stepN", { n: si + 1 })}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={si === 0}
                  onClick={() => moveSection(si, -1)}
                  aria-label={t("moveUp")}
                >
                  <ArrowUp />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={si === sections.length - 1}
                  onClick={() => moveSection(si, 1)}
                  aria-label={t("moveDown")}
                >
                  <ArrowDown />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={sections.length === 1}
                  onClick={() => setSections((list) => list.filter((x) => x.key !== sec.key))}
                  aria-label={t("removeStep")}
                >
                  <Trash2 />
                </Button>
              </div>
              {sec.boxes.map((s, bi) => (
                <div key={s.key} className="flex flex-col gap-2 rounded-lg border border-line p-2">
                  <div className="flex items-center gap-1">
                    <span className="mr-auto text-xs font-semibold text-muted">
                      {t("boxN", { n: bi + 1 })}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={bi === 0}
                      onClick={() => moveBox(sec.key, bi, -1)}
                      aria-label={t("moveUp")}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={bi === sec.boxes.length - 1}
                      onClick={() => moveBox(sec.key, bi, 1)}
                      aria-label={t("moveDown")}
                    >
                      <ArrowDown />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={sec.boxes.length === 1}
                      onClick={() => removeBox(sec.key, s.key)}
                      aria-label={t("removeBox")}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                  <Input
                    maxLength={200}
                    value={s.heading}
                    onChange={(e) => changeBox(sec.key, s.key, { heading: e.target.value })}
                    placeholder={t("stepHeadingPlaceholder")}
                    aria-label={t("stepHeading")}
                  />
                  <Textarea
                    rows={2}
                    maxLength={1000}
                    value={s.text}
                    onChange={(e) => changeBox(sec.key, s.key, { text: e.target.value })}
                    placeholder={t("stepPlaceholder")}
                    aria-label={t("boxN", { n: bi + 1 })}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-line px-3 text-sm font-semibold focus-within:ring-2 focus-within:ring-ink hover:bg-sunken">
                      <ImagePlus className="size-4" aria-hidden />
                      {s.file ? s.file.name : s.image ? t("changePicture") : t("addPicture")}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        onChange={(e) =>
                          changeBox(sec.key, s.key, { file: e.target.files?.[0] ?? null })
                        }
                      />
                    </label>
                    {(s.file || s.image) && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => changeBox(sec.key, s.key, { file: null, image: null })}
                      >
                        <X /> {t("removePicture")}
                      </Button>
                    )}
                  </div>
                </div>
              ))}
              {sec.boxes.length < TRAINING_MAX_STEPS && (
                <Button type="button" size="sm" variant="secondary" onClick={() => addBox(sec.key)}>
                  <Plus /> {t("addBox")}
                </Button>
              )}
            </div>
          ))}
          {sections.length < TRAINING_MAX_SECTIONS && (
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                setSections((list) => [
                  ...list,
                  {
                    key: nextKey(),
                    boxes: [{ key: nextKey(), heading: "", text: "", image: null, file: null }],
                  },
                ])
              }
            >
              <Plus /> {t("addStep")}
            </Button>
          )}
        </fieldset>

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
  // A department's training can only go to that department.
  const teamChoices = training.teamId ? teams.filter((x) => x.id === training.teamId) : teams;
  const peopleChoices = training.teamId
    ? people.filter(
        (p) => p.mainTeamId === training.teamId || p.extraTeamIds.includes(training.teamId!),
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
