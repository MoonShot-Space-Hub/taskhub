"use client";

import { Check, Pencil, Plus, Search, X } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox, ErrorText, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import {
  LEVEL_DISPLAY_ORDER,
  SWITCHABLE_LEVELS,
  canBeGrantedRoles,
  effectiveLevel,
  type AccessLevel,
  type EffectiveLevel,
} from "@/lib/permissions";
import { TeamTag } from "@/components/ui/team-tag";
import { setRoleGrantsAction } from "@/app/actions/role-grants";
import type { DirectoryPerson, Team } from "@/server/directory";
import { renameTeamAction, savePersonAction } from "./actions";

type Person = DirectoryPerson & { notes: string; phone: string; editable: boolean };

export function PeopleManager({
  meId,
  teams,
  people,
  grantable,
  canGrantRoles,
  roleGrants,
  canRenameTeams,
}: {
  meId: string;
  teams: Team[];
  people: Person[];
  grantable: AccessLevel[];
  canGrantRoles: boolean;
  roleGrants: Record<string, AccessLevel[]>;
  canRenameTeams: boolean;
}) {
  const t = useTranslations("people");
  const tl = useTranslations("levels");
  const tc = useTranslations("common");
  const te = useTranslations("errors");
  const [query, setQuery] = useState("");
  const [teamFilter, setTeamFilter] = useState("");
  const [role, setRole] = useState<EffectiveLevel | "">("");
  const [editing, setEditing] = useState<Person | "new" | null>(null);
  const [renamingTeamId, setRenamingTeamId] = useState<string | null>(null);
  const [teamNameDraft, setTeamNameDraft] = useState("");
  const [teamPending, startTeamTransition] = useTransition();

  function startRenamingTeam(teamId: string, name: string) {
    setRenamingTeamId(teamId);
    setTeamNameDraft(name);
  }

  function saveTeamName() {
    const teamId = renamingTeamId;
    if (!teamId) return;
    const name = teamNameDraft.trim();
    if (!name) return;
    startTeamTransition(async () => {
      const result = await renameTeamAction(teamId, name);
      if (!result.ok) {
        toast.error(te(result.error));
        return;
      }
      setRenamingTeamId(null);
      toast.success(t("teamRenamed", { name: result.name }));
    });
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return people.filter(
      (p) =>
        (!q || p.name.toLowerCase().includes(q) || p.email.includes(q)) &&
        (!teamFilter || p.mainTeamId === teamFilter || p.extraTeamIds.includes(teamFilter)) &&
        (!role || effectiveLevel(p) === role),
    );
  }, [people, query, teamFilter, role]);
  const teamName = useMemo(() => new Map(teams.map((x) => [x.id, x.name])), [teams]);
  const pickedTeam = teams.find((x) => x.id === teamFilter);

  return (
    <>
      <PageHeader
        page="adminPeople"
        title={t("title")}
        subtitle={t("count", { count: people.length })}
        className="mb-4"
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus /> {t("add")}
          </Button>
        }
      />

      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative block flex-1">
          <span className="sr-only">{t("searchPlaceholder")}</span>
          <Search className="absolute top-3.5 left-3 size-5 text-muted" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchPlaceholder")}
            className="pl-10"
          />
        </label>
        <Select
          value={teamFilter}
          onChange={(e) => {
            setTeamFilter(e.target.value);
            setRenamingTeamId(null);
          }}
          aria-label={t("filterByTeam")}
          className="sm:w-56"
        >
          <option value="">{t("allTeams")}</option>
          {teams.map((team) => (
            <option key={team.id} value={team.id}>
              {team.name}
            </option>
          ))}
        </Select>
        <Select
          value={role}
          onChange={(e) => setRole(e.target.value as EffectiveLevel | "")}
          aria-label={t("filterByRole")}
          className="sm:w-44"
        >
          <option value="">{t("allRoles")}</option>
          {LEVEL_DISPLAY_ORDER.map((level) => (
            <option key={level} value={level}>
              {tl(level)}
            </option>
          ))}
        </Select>
        {pickedTeam && canRenameTeams && renamingTeamId !== pickedTeam.id && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => startRenamingTeam(pickedTeam.id, pickedTeam.name)}
          >
            <Pencil aria-hidden /> {t("renameTeamShort")}
          </Button>
        )}
      </div>
      {pickedTeam && renamingTeamId === pickedTeam.id && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveTeamName();
          }}
          className="mb-3 flex items-center gap-1.5"
        >
          <Input
            autoFocus
            value={teamNameDraft}
            onChange={(e) => setTeamNameDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setRenamingTeamId(null);
            }}
            maxLength={60}
            aria-label={t("renameTeam", { name: pickedTeam.name })}
            className="min-w-0 flex-1 sm:max-w-sm"
          />
          <Button type="submit" disabled={teamPending || !teamNameDraft.trim()}>
            <Check aria-hidden />
            <span className="sr-only">{tc("save")}</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={teamPending}
            onClick={() => setRenamingTeamId(null)}
          >
            <X aria-hidden />
            <span className="sr-only">{tc("cancel")}</span>
          </Button>
        </form>
      )}

      {/* Everyone in one A–Z list, each person once, their team(s) as tags (owner,
          2026-12-16: "i dont want team wise… one session all the employees and their
          tag must be team name"). */}
      <p className="mb-2 text-sm text-muted" aria-live="polite">
        {t("shownCount", { count: filtered.length })}
      </p>
      {filtered.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-muted">
          {t("noMatches")}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {[...filtered]
            .sort((x, y) => x.name.localeCompare(y.name))
            .map((p) => {
              const teamIds = [
                p.mainTeamId,
                ...p.extraTeamIds.filter((id) => id !== p.mainTeamId),
              ].filter((id) => teamName.has(id));
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => setEditing(p)}
                    className="glass flex h-full w-full items-start gap-3 rounded-2xl border border-line px-3 py-3 text-left transition-colors hover:border-ink/40 hover:bg-sunken"
                  >
                    <span className="min-w-0 flex-1">
                      <span
                        className={
                          p.active
                            ? "block truncate font-semibold"
                            : "block truncate font-semibold text-muted line-through"
                        }
                      >
                        {p.name}
                      </span>
                      <span className="block truncate text-sm text-muted">{p.email}</span>
                      <span className="mt-2 flex flex-wrap gap-1.5 text-xs">
                        {teamIds.map((id) => (
                          <TeamTag key={id} id={id} name={teamName.get(id) ?? ""} />
                        ))}
                        <Badge>{tl(effectiveLevel(p))}</Badge>
                        {!p.active && <Badge tone="red">{t("switchedOff")}</Badge>}
                        {p.active && !p.signedUp && (
                          <Badge tone="haldi">{t("neverSignedIn")}</Badge>
                        )}
                        {p.isHidden && <Badge>{t("hidden")}</Badge>}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
        </ul>
      )}

      {editing && (
        <PersonSheet
          key={editing === "new" ? "new" : editing.id}
          meId={meId}
          person={editing === "new" ? null : editing}
          teams={teams}
          people={people}
          grantable={grantable}
          canGrantRoles={canGrantRoles}
          currentRoleGrants={editing === "new" ? [] : (roleGrants[editing.id] ?? [])}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

/** Easy-to-read password to give to someone, e.g. "Mk7-tiger-4821". */
function makePassword() {
  const words = ["tiger", "mango", "river", "lotus", "cloud", "pearl", "eagle", "spice", "maple"];
  const random = new Uint32Array(3);
  crypto.getRandomValues(random);
  const word = words[random[0]! % words.length];
  const digits = String(1000 + (random[1]! % 9000));
  return `Mk${random[2]! % 10}-${word}-${digits}`;
}

function Badge({ children, tone }: { children: React.ReactNode; tone?: "red" | "haldi" }) {
  const cls =
    tone === "red"
      ? "border-red/50 text-red"
      : tone === "haldi"
        ? "border-haldi/50 text-haldi"
        : "border-line text-muted";
  return <span className={`rounded-full border px-2 py-0.5 font-semibold ${cls}`}>{children}</span>;
}

function PersonSheet({
  meId,
  person,
  teams,
  people,
  grantable,
  canGrantRoles,
  currentRoleGrants,
  onClose,
}: {
  meId: string;
  person: Person | null;
  teams: Team[];
  people: Person[];
  grantable: AccessLevel[];
  canGrantRoles: boolean;
  currentRoleGrants: AccessLevel[];
  onClose: () => void;
}) {
  const t = useTranslations("people");
  const tl = useTranslations("levels");
  const tc = useTranslations("common");
  const te = useTranslations("errors");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const visibleTeams = teams.filter((x) => !x.isHidden);
  const [form, setForm] = useState({
    name: person?.name ?? "",
    title: person?.title ?? "",
    email: person?.email ?? "",
    employeeCode: person?.employeeCode ?? "",
    mainTeamId: person?.mainTeamId ?? "",
    extraTeamIds: person?.extraTeamIds ?? [],
    leadTeamIds: person?.leadTeamIds ?? [],
    accessLevel: person?.accessLevel ?? ("MEMBER" as AccessLevel),
    reportsTo: person?.reportsTo ?? "",
    active: person?.active ?? true,
    notes: person?.notes ?? "",
    phone: person?.phone ?? "",
    password: "",
  });
  const [roleGrantLevels, setRoleGrantLevels] = useState<Set<AccessLevel>>(
    new Set(currentRoleGrants),
  );
  const readOnly = person !== null && !person.editable;
  const isMe = person?.id === meId;
  const levels = Array.from(new Set([...grantable, form.accessLevel]));
  const showRoleGrants =
    canGrantRoles && person !== null && !isMe && canBeGrantedRoles(person) && !readOnly;

  const toggle = (key: "extraTeamIds" | "leadTeamIds", id: string) =>
    setForm((f) => ({
      ...f,
      [key]: f[key].includes(id) ? f[key].filter((x) => x !== id) : [...f[key], id],
    }));

  const toggleRoleGrant = (level: AccessLevel) =>
    setRoleGrantLevels((prev) => {
      const next = new Set(prev);
      if (next.has(level)) next.delete(level);
      else next.add(level);
      return next;
    });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await savePersonAction({
        id: person?.id ?? null,
        ...form,
        reportsTo: form.reportsTo || null,
      });
      if (!result.ok) {
        setError(te(result.error));
        return;
      }
      if (showRoleGrants) {
        const roleResult = await setRoleGrantsAction(result.id, Array.from(roleGrantLevels));
        if (!roleResult.ok) {
          setError(te(roleResult.error));
          return;
        }
      }
      toast.success(
        person ? t("updated", { name: result.name }) : t("added", { name: result.name }),
      );
      onClose();
    });
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={person ? t("editTitle", { name: person.name }) : t("addTitle")}
      description={readOnly ? t("cannotEdit") : undefined}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <fieldset disabled={readOnly || pending} className="flex flex-col gap-4">
          <Field label={t("name")}>
            <Input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              autoComplete="off"
            />
          </Field>
          <Field label={t("personTitle")} hint={t("personTitleHint")}>
            <Input
              maxLength={60}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder={t("personTitlePlaceholder")}
              autoComplete="off"
            />
          </Field>
          <Field label={t("personPhone")} hint={t("personPhoneHint")}>
            <Input
              maxLength={20}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder={t("personPhonePlaceholder")}
              autoComplete="off"
            />
          </Field>
          <Field label={t("email")}>
            <Input
              required
              type="email"
              inputMode="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              autoComplete="off"
            />
          </Field>
          <Field label={t("password")} hint={person ? t("passwordHintEdit") : t("passwordHintNew")}>
            <div className="flex gap-2">
              <Input
                type="text"
                required={!person}
                minLength={8}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                autoComplete="new-password"
                spellCheck={false}
                className="font-mono"
              />
              <Button
                type="button"
                variant="secondary"
                className="shrink-0"
                onClick={() => setForm({ ...form, password: makePassword() })}
              >
                {t("generate")}
              </Button>
            </div>
          </Field>
          <Field label={t("mainTeam")}>
            <Select
              required
              value={form.mainTeamId}
              onChange={(e) => setForm({ ...form, mainTeamId: e.target.value })}
            >
              <option value="" disabled>
                —
              </option>
              {(form.accessLevel === "SYSTEM" ? teams : visibleTeams).map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("accessLevel")}>
            <Select
              value={form.accessLevel}
              disabled={isMe}
              onChange={(e) => setForm({ ...form, accessLevel: e.target.value as AccessLevel })}
            >
              {levels.map((level) => (
                <option key={level} value={level}>
                  {tl(level)}
                </option>
              ))}
            </Select>
          </Field>

          {showRoleGrants && (
            <fieldset>
              <legend className="mb-1 font-medium">{t("switchableRoles")}</legend>
              <p className="mb-2 text-sm text-muted">{t("switchableRolesHint")}</p>
              <div className="grid grid-cols-2 gap-x-3">
                {SWITCHABLE_LEVELS.filter((level) => level !== form.accessLevel).map((level) => (
                  <Checkbox
                    key={level}
                    label={tl(level)}
                    checked={roleGrantLevels.has(level)}
                    onChange={() => toggleRoleGrant(level)}
                  />
                ))}
              </div>
            </fieldset>
          )}

          <fieldset>
            <legend className="mb-1 font-medium">{t("leadOf")}</legend>
            <p className="mb-2 text-sm text-muted">{t("leadHint")}</p>
            <div className="grid grid-cols-2 gap-x-3">
              {visibleTeams.map((team) => (
                <Checkbox
                  key={team.id}
                  label={team.name}
                  checked={form.leadTeamIds.includes(team.id)}
                  onChange={() => toggle("leadTeamIds", team.id)}
                />
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-2 font-medium">{t("extraTeams")}</legend>
            <div className="grid grid-cols-2 gap-x-3">
              {visibleTeams
                .filter((team) => team.id !== form.mainTeamId)
                .map((team) => (
                  <Checkbox
                    key={team.id}
                    label={team.name}
                    checked={form.extraTeamIds.includes(team.id)}
                    onChange={() => toggle("extraTeamIds", team.id)}
                  />
                ))}
            </div>
          </fieldset>

          <Field label={t("reportsTo")}>
            <Select
              value={form.reportsTo}
              onChange={(e) => setForm({ ...form, reportsTo: e.target.value })}
            >
              <option value="">{t("nobody")}</option>
              {people
                .filter((p) => p.active && !p.isHidden && p.id !== person?.id)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </Select>
          </Field>

          <Field label={t("employeeCode")}>
            <Input
              value={form.employeeCode}
              onChange={(e) => setForm({ ...form, employeeCode: e.target.value })}
              autoComplete="off"
            />
          </Field>

          {person && (
            <Checkbox
              label={t("active")}
              hint={t("activeHint")}
              checked={form.active}
              disabled={isMe}
              onChange={(e) => setForm({ ...form, active: e.target.checked })}
            />
          )}

          <Field label={t("notes")}>
            <Textarea
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </Field>
        </fieldset>

        {error && <ErrorText>{error}</ErrorText>}

        <div className="sticky bottom-0 flex gap-3 bg-surface pt-2">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>
            {tc("cancel")}
          </Button>
          {!readOnly && (
            <Button type="submit" className="flex-1" disabled={pending}>
              {pending ? tc("saving") : tc("save")}
            </Button>
          )}
        </div>
      </form>
    </Sheet>
  );
}
