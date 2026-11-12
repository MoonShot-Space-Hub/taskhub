"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { addRoutineItemAction, stopRoutineItemAction } from "@/app/actions/planner";
import { assignablePeopleAction } from "@/app/(app)/tasks/actions";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Select } from "@/components/ui/field";
import { FREQUENCIES, type Frequency } from "@/lib/routine";
import { cn } from "@/lib/utils";

type For = "me" | "team" | "person";

/** Add a daily / weekly / monthly item for me, a whole team (HOD) or one person. */
export function RoutineForm({ teams }: { teams: { id: string; name: string }[] }) {
  const t = useTranslations("routine");
  const te = useTranslations("errors");
  const [title, setTitle] = useState("");
  const [frequency, setFrequency] = useState<Frequency>("daily");
  const [weekday, setWeekday] = useState(1);
  const [day, setDay] = useState(1);
  const [forWho, setForWho] = useState<For>("me");
  const [teamId, setTeamId] = useState(teams[0]?.id ?? "");
  const [personId, setPersonId] = useState("");
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let alive = true;
    assignablePeopleAction().then((list) => {
      if (!alive) return;
      setPeople(list);
      setPersonId((id) => id || (list.find((p) => p.name)?.id ?? ""));
    });
    return () => {
      alive = false;
    };
  }, []);
  const others = people.slice(1); // first is me

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await addRoutineItemAction({
        title,
        frequency,
        dueWeekday: frequency === "weekly" ? weekday : null,
        dueDay: frequency === "monthly" ? day : null,
        teamId: forWho === "team" ? teamId : null,
        employeeId: forWho === "person" ? personId : null,
      });
      if (result.ok) {
        toast.success(t("added"));
        setTitle("");
      } else {
        setError(te(`routine.${result.error}`));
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
  const whoOptions: For[] = [
    "me",
    ...(teams.length ? (["team"] as const) : []),
    ...(others.length ? (["person"] as const) : []),
  ];

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4"
    >
      <h2 className="text-lg font-semibold">{t("addTitle")}</h2>
      <Field label={t("what")}>
        <Input
          required
          maxLength={200}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t("whatPlaceholder")}
        />
      </Field>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 font-medium">{t("howOften")}</legend>
        <div className="grid grid-cols-3 gap-2">
          {FREQUENCIES.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={frequency === f}
              onClick={() => setFrequency(f)}
              className={chip(frequency === f)}
            >
              {t(`frequency.${f}`)}
            </button>
          ))}
        </div>
        {frequency === "weekly" && (
          <div className="grid grid-cols-6 gap-1.5" role="group" aria-label={t("byWhichDay")}>
            {[1, 2, 3, 4, 5, 6].map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={weekday === d}
                onClick={() => setWeekday(d)}
                className={cn(chip(weekday === d), "px-1")}
              >
                {t(`weekdays.${d}`)}
              </button>
            ))}
          </div>
        )}
        {frequency === "monthly" && (
          <label className="flex flex-col gap-1 text-sm text-muted">
            {t("byWhichDate")}
            <Select value={day} onChange={(e) => setDay(Number(e.target.value))}>
              {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
          </label>
        )}
        <p className="text-sm text-muted">{t(`hint.${frequency}`)}</p>
      </fieldset>

      {whoOptions.length > 1 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 font-medium">{t("forWho")}</legend>
          <div className="grid grid-cols-3 gap-2">
            {whoOptions.map((w) => (
              <button
                key={w}
                type="button"
                aria-pressed={forWho === w}
                onClick={() => setForWho(w)}
                className={chip(forWho === w)}
              >
                {t(`for.${w}`)}
              </button>
            ))}
          </div>
          {forWho === "team" && (
            <Select
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
              aria-label={t("for.team")}
            >
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </Select>
          )}
          {forWho === "person" && (
            <Select
              value={personId}
              onChange={(e) => setPersonId(e.target.value)}
              aria-label={t("for.person")}
            >
              {others.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          )}
        </fieldset>
      )}

      {error && <ErrorText>{error}</ErrorText>}
      <Button type="submit" disabled={pending || !title.trim()}>
        <Plus />
        {t("add")}
      </Button>
    </form>
  );
}

/** "Stop" an item (kept in the records, just no longer shown). */
export function StopRoutineButton({ itemId, title }: { itemId: string; title: string }) {
  const t = useTranslations("routine");
  const [pending, startTransition] = useTransition();
  const [confirm, setConfirm] = useState(false);
  if (!confirm) {
    return (
      <Button
        variant="ghost"
        onClick={() => setConfirm(true)}
        aria-label={t("stopItem", { title })}
      >
        {t("stop")}
      </Button>
    );
  }
  return (
    <Button
      variant="danger"
      disabled={pending}
      onClick={() => startTransition(async () => void (await stopRoutineItemAction(itemId)))}
    >
      {t("stopConfirm")}
    </Button>
  );
}
