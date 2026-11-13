"use client";

import { CalendarPlus, Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { createMeetingAction } from "@/app/actions/planner";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Textarea } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { addDays, istDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { isoToIst } from "@/lib/when";

const LENGTHS = [15, 30, 60, 90] as const;
const REPEATS = ["none", "weekly", "monthly"] as const;

/** Next half hour in India, e.g. 10:12 → 10:30. */
function nextHalfHour() {
  const d = new Date(Date.now() + 30 * 60_000);
  d.setUTCMinutes(d.getUTCMinutes() < 30 ? 30 : 60, 0, 0);
  return isoToIst(d.toISOString());
}

/**
 * New meeting: what, when, how long, who, where / link. kind="training" (Super Admin):
 * a training for whole departments — at least one department must be picked.
 */
export function MeetingSheet({
  onClose,
  kind = "meeting",
}: {
  onClose: () => void;
  kind?: "meeting" | "training";
}) {
  const training = kind === "training";
  const t = useTranslations("meetings");
  const te = useTranslations("errors");
  const router = useRouter();
  const { contacts, names } = useTaskSheet();
  const first = nextHalfHour();
  const today = istDate();

  const [title, setTitle] = useState("");
  const [date, setDate] = useState(first.date);
  const [start, setStart] = useState(first.time);
  const [minutes, setMinutes] = useState<number>(30);
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [attendeeIds, setAttendeeIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [place, setPlace] = useState("");
  const [link, setLink] = useState("");
  const [agenda, setAgenda] = useState("");
  const [repeat, setRepeat] = useState<(typeof REPEATS)[number]>("none");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const teams = useMemo(
    () => Object.entries(names.teams).map(([id, name]) => ({ id, name })),
    [names.teams],
  );
  const found = contacts
    .filter((c) => !attendeeIds.includes(c.id))
    .filter((c) => search.trim() && c.name.toLowerCase().includes(search.trim().toLowerCase()))
    .slice(0, 6);

  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await createMeetingAction({
        title,
        date,
        start,
        minutes,
        place,
        link,
        agenda,
        attendeeIds,
        teamIds,
        repeat,
        kind,
      });
      if (result.ok) {
        toast.success(t("created"));
        onClose();
        if (result.id) router.push(`/meetings/${result.id}`);
      } else {
        setError(te(`meeting.${result.error}`));
      }
    });
  }

  const chip = (active: boolean) =>
    cn(
      "min-h-11 rounded-xl border px-3 font-semibold",
      active
        ? "border-ink bg-ink/10 text-ink"
        : "border-line bg-surface text-muted hover:bg-sunken",
    );

  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={training ? t("newTraining") : t("new")}
    >
      <form onSubmit={submit} className="flex flex-col gap-5">
        <Field label={t("what")}>
          <Input
            required
            autoFocus
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t("whatPlaceholder")}
          />
        </Field>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 font-medium">{t("when")}</legend>
          <div className="grid grid-cols-2 gap-2">
            {[
              { key: "today", value: today },
              { key: "tomorrow", value: addDays(today, 1) },
            ].map((c) => (
              <button
                key={c.key}
                type="button"
                aria-pressed={date === c.value}
                onClick={() => setDate(c.value)}
                className={chip(date === c.value)}
              >
                {t(c.key)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-sm text-muted">
              {t("date")}
              <Input
                type="date"
                required
                min={today}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm text-muted">
              {t("start")}
              <Input
                type="time"
                required
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
          </div>
          <div className="grid grid-cols-4 gap-2" role="group" aria-label={t("length")}>
            {LENGTHS.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={minutes === m}
                onClick={() => setMinutes(m)}
                className={chip(minutes === m)}
              >
                {t("minutes", { count: m })}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 font-medium">{training ? t("departments") : t("who")}</legend>
          <p className="text-sm text-muted">{training ? t("departmentsHint") : t("wholeTeam")}</p>
          <div className="flex flex-wrap gap-2">
            {teams.map((team) => (
              <button
                key={team.id}
                type="button"
                aria-pressed={teamIds.includes(team.id)}
                onClick={() => setTeamIds(toggle(teamIds, team.id))}
                className={chip(teamIds.includes(team.id))}
              >
                {teamIds.includes(team.id) && <Check className="mr-1 inline size-4" aria-hidden />}
                {team.name}
              </button>
            ))}
          </div>
          <label className="mt-2 flex flex-col gap-1 text-sm text-muted">
            {t("addPeople")}
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("searchPeople")}
            />
          </label>
          {found.length > 0 && (
            <ul className="overflow-hidden rounded-xl border border-line">
              {found.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setAttendeeIds([...attendeeIds, p.id]);
                      setSearch("");
                    }}
                    className="flex min-h-11 w-full items-center px-3 text-left hover:bg-sunken"
                  >
                    + {p.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {attendeeIds.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {attendeeIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setAttendeeIds(attendeeIds.filter((x) => x !== id))}
                  className="inline-flex min-h-10 items-center gap-1 rounded-full border border-ink bg-ink/10 px-3 text-sm font-semibold text-ink pointer-coarse:min-h-11"
                  aria-label={t("removePerson", { name: names.people[id] ?? "" })}
                >
                  {names.people[id] ?? "—"} ✕
                </button>
              ))}
            </div>
          )}
        </fieldset>

        <Field label={t("link")}>
          <Input
            type="url"
            inputMode="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://meet.google.com/…"
          />
        </Field>
        <Field label={t("place")}>
          <Input
            value={place}
            maxLength={200}
            onChange={(e) => setPlace(e.target.value)}
            placeholder={t("placePlaceholder")}
          />
        </Field>
        <Field label={t("agenda")}>
          <Textarea value={agenda} maxLength={5000} onChange={(e) => setAgenda(e.target.value)} />
        </Field>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 font-medium">{t("repeat")}</legend>
          <div className="grid grid-cols-3 gap-2">
            {REPEATS.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={repeat === r}
                onClick={() => setRepeat(r)}
                className={chip(repeat === r)}
              >
                {t(`repeats.${r}`)}
              </button>
            ))}
          </div>
        </fieldset>

        {error && <ErrorText>{error}</ErrorText>}
        <Button
          type="submit"
          size="lg"
          block
          disabled={
            pending ||
            !title.trim() ||
            (training ? teamIds.length === 0 : teamIds.length === 0 && attendeeIds.length === 0)
          }
        >
          <CalendarPlus />
          {training ? t("scheduleTraining") : t("invite")}
        </Button>
      </form>
    </Sheet>
  );
}
