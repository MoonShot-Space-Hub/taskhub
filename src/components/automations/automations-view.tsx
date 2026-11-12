"use client";

import { Archive, Plus, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { changeAutomationAction, saveAutomationAction } from "@/app/(app)/automations/actions";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Select } from "@/components/ui/field";
import { TARGET_KINDS, type TargetKind } from "@/lib/automations";
import { cn } from "@/lib/utils";
import type { AutomationSummary } from "@/server/automations";

type Option = { id: string; name: string };
type TrackerOption = Option & { stages: { key: string; label: string }[] };

/** The rules as plain sentences, with on/off and archive; a form to add one. */
export function AutomationsView({
  rules,
  teams,
  teamChoices,
  trackers,
  trackerChoices,
  statuses,
  people,
  manageable,
}: {
  rules: AutomationSummary[];
  teams: Option[];
  teamChoices: Option[];
  trackers: TrackerOption[];
  trackerChoices: TrackerOption[];
  statuses: { key: string; label: string }[];
  people: Option[];
  /** Team id ("" = every team) → may this person change those rules. */
  manageable: Record<string, boolean>;
}) {
  const t = useTranslations("automations");
  const [adding, setAdding] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [pending, startTransition] = useTransition();
  const canAdd = teamChoices.length > 0 || trackerChoices.length > 0;

  const teamName = (id: string | null) =>
    id === null ? t("everyTeam") : (teams.find((x) => x.id === id)?.name ?? "—");
  const sentence = (r: AutomationSummary) => {
    const who =
      r.targetKind === "person"
        ? (people.find((p) => p.id === r.targetPerson)?.name ?? "—")
        : t(`targets.${r.targetKind}`);
    if (r.triggerKind === "tracker_stage") {
      const tracker = trackers.find((x) => x.id === r.trackerId);
      const stage = tracker?.stages.find((s) => s.key === r.status)?.label ?? r.status;
      return t("sentenceTracker", { tracker: tracker?.name ?? "—", stage, who });
    }
    const status = statuses.find((s) => s.key === r.status)?.label ?? r.status;
    return t("sentenceTask", { team: teamName(r.teamId), status, who });
  };
  const change = (id: string, c: { enabled?: boolean; archived?: boolean }) =>
    startTransition(async () => {
      const result = await changeAutomationAction(id, c);
      if (!result.ok) toast.error(t(`errors.${result.error}`));
    });

  const list = rules.filter((r) => r.archived === showArchived);

  return (
    <div className="flex flex-col gap-4">
      {canAdd && !adding && (
        <Button className="self-start" onClick={() => setAdding(true)}>
          <Plus /> {t("add")}
        </Button>
      )}
      {adding && (
        <RuleForm
          teamChoices={teamChoices}
          trackerChoices={trackerChoices}
          statuses={statuses}
          people={people}
          onDone={() => setAdding(false)}
        />
      )}

      {list.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line bg-surface p-8 text-center text-muted">
          {showArchived ? t("noArchived") : t("none")}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {list.map((r) => {
            const mine = manageable[r.teamId ?? ""] ?? false;
            return (
              <li
                key={r.id}
                className={cn(
                  "flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4",
                  !r.enabled && "opacity-70",
                )}
              >
                <p className="flex items-start gap-2 font-semibold">
                  <Zap
                    className={cn(
                      "mt-0.5 size-5 shrink-0",
                      r.enabled ? "text-haldi" : "text-muted",
                    )}
                    aria-hidden
                  />
                  <span>{r.name}</span>
                </p>
                <p className="text-sm">{sentence(r)}</p>
                <p className="text-sm text-muted">
                  {r.enabled ? t("on") : t("off")} · {t("runs", { count: r.runs30 })}
                </p>
                {mine && (
                  <div className="flex flex-wrap gap-2">
                    {!r.archived && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={pending}
                        onClick={() => change(r.id, { enabled: !r.enabled })}
                      >
                        {r.enabled ? t("switchOff") : t("switchOn")}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={pending}
                      onClick={() => change(r.id, { archived: !r.archived })}
                    >
                      <Archive /> {r.archived ? t("restore") : t("archive")}
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {(rules.some((r) => r.archived) || showArchived) && (
        <button
          type="button"
          onClick={() => setShowArchived((s) => !s)}
          className="min-h-11 self-start font-semibold text-ink underline"
        >
          {showArchived ? t("backToRules") : t("showArchived")}
        </button>
      )}
    </div>
  );
}

function RuleForm({
  teamChoices,
  trackerChoices,
  statuses,
  people,
  onDone,
}: {
  teamChoices: Option[];
  trackerChoices: TrackerOption[];
  statuses: { key: string; label: string }[];
  people: Option[];
  onDone: () => void;
}) {
  const t = useTranslations("automations");
  const [kind, setKind] = useState<"task_status" | "tracker_stage">(
    teamChoices.length ? "task_status" : "tracker_stage",
  );
  const [teamId, setTeamId] = useState(teamChoices[0]?.id ?? "");
  const [trackerId, setTrackerId] = useState(trackerChoices[0]?.id ?? "");
  const tracker = trackerChoices.find((x) => x.id === trackerId);
  const [status, setStatus] = useState("blocked");
  const [stage, setStage] = useState(tracker?.stages[0]?.key ?? "");
  const [target, setTarget] = useState<TargetKind>("team_hods");
  const [person, setPerson] = useState(people[0]?.id ?? "");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      setError(null);
      const result = await saveAutomationAction({
        name: name.trim() || t("defaultName"),
        teamId: kind === "task_status" ? teamId || null : null,
        triggerKind: kind,
        trackerId: kind === "tracker_stage" ? trackerId : null,
        status: kind === "task_status" ? status : stage,
        targetKind: target,
        targetPerson: target === "person" ? person : null,
      });
      if (!result.ok) return setError(t(`errors.${result.error}`));
      toast.success(t("saved"));
      onDone();
    });

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-ink/30 bg-ink/5 p-4">
      <Field label={t("when")}>
        <Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          {teamChoices.length > 0 && <option value="task_status">{t("whenTask")}</option>}
          {trackerChoices.length > 0 && <option value="tracker_stage">{t("whenTracker")}</option>}
        </Select>
      </Field>
      {kind === "task_status" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t("inTeam")}>
            <Select value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              {teamChoices.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("becomes")}>
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              {statuses.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t("inTracker")}>
            <Select
              value={trackerId}
              onChange={(e) => {
                setTrackerId(e.target.value);
                setStage(trackerChoices.find((x) => x.id === e.target.value)?.stages[0]?.key ?? "");
              }}
            >
              {trackerChoices.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("movesTo")}>
            <Select value={stage} onChange={(e) => setStage(e.target.value)}>
              {tracker?.stages.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t("tell")}>
          <Select value={target} onChange={(e) => setTarget(e.target.value as TargetKind)}>
            {TARGET_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`targets.${k}`)}
              </option>
            ))}
          </Select>
        </Field>
        {target === "person" && (
          <Field label={t("whichPerson")}>
            <Select value={person} onChange={(e) => setPerson(e.target.value)}>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
      <Field label={t("ruleName")}>
        <Input
          value={name}
          maxLength={100}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("ruleNamePlaceholder")}
        />
      </Field>
      {error && <ErrorText>{error}</ErrorText>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending} onClick={save}>
          {t("save")}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {t("cancel")}
        </Button>
      </div>
    </div>
  );
}
