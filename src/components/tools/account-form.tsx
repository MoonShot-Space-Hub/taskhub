"use client";

import { Archive, Eye, EyeOff, Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { archiveAccountAction, saveAccountAction } from "@/app/(app)/tools/actions";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Textarea } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import type { ToolAccount } from "@/server/tool-queries";
import { DepartmentChips } from "./department-chips";
import { PeopleTags, type TagPerson } from "./people-tags";

const PERIODS = ["month", "year", "one_time", "free"] as const;

/**
 * Add / edit one account of a tool (keepers). The login is write-only here: leave it
 * empty to keep the saved one; "Show login" on the card reads it.
 */
export function AccountForm({
  toolId,
  toolName,
  account,
  people,
  teams,
  defaultTeamIds,
  onClose,
}: {
  toolId: string;
  toolName: string;
  account?: ToolAccount;
  people: TagPerson[];
  teams: { id: string; name: string }[];
  /** New account: the tool's departments. */
  defaultTeamIds: string[];
  onClose: () => void;
}) {
  const t = useTranslations("tools");
  const te = useTranslations("errors");
  const [label, setLabel] = useState(account?.label ?? "");
  const [loginUrl, setLoginUrl] = useState(account?.loginUrl ?? "");
  const [authType, setAuthType] = useState(account?.authType ?? "");
  const [plan, setPlan] = useState(account?.plan ?? "");
  const [price, setPrice] = useState(account?.priceAmount?.toString() ?? "");
  const [period, setPeriod] = useState<(typeof PERIODS)[number]>(account?.pricePeriod ?? "month");
  const [renewal, setRenewal] = useState(account?.renewalDate ?? "");
  const [credits, setCredits] = useState(account?.credits ?? "");
  const managedBy = account?.managedBy ?? "";
  const [peopleIds, setPeopleIds] = useState<string[]>(account?.peopleIds ?? []);
  const [teamIds, setTeamIds] = useState<string[]>(account?.teamIds ?? defaultTeamIds);
  const [notes, setNotes] = useState(account?.notes ?? "");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [extra, setExtra] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const number = (v: string) => (v.trim() === "" ? null : Number(v.replace(/[,₹\s]/g, "")));

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await saveAccountAction({
        id: account?.id ?? null,
        toolId,
        label,
        loginUrl,
        authType,
        plan,
        priceAmount: number(price),
        pricePeriod: period,
        renewalDate: renewal || null,
        credits,
        managedBy,
        peopleIds,
        teamIds,
        notes,
        username,
        password,
        extra,
      });
      if (result.ok) {
        toast.success(t("saved"));
        onClose();
      } else setError(te(`tool.${result.error}`));
    });
  }

  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={
        account
          ? t("editAccountTitle", { tool: toolName })
          : t("addAccountTitle", { tool: toolName })
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label={t("accountLabel")}>
          <Input
            required
            autoFocus
            maxLength={200}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={t("accountLabelPlaceholder")}
          />
        </Field>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 font-medium">{t("accountDepartments")}</legend>
          <p className="-mt-1 text-sm text-muted">{t("accountDepartmentsHint")}</p>
          <DepartmentChips teams={teams} value={teamIds} onChange={setTeamIds} />
        </fieldset>
        <Field label={t("loginUrl")}>
          <Input
            inputMode="url"
            value={loginUrl}
            onChange={(e) => setLoginUrl(e.target.value)}
            placeholder="https://"
          />
        </Field>

        <fieldset className="flex flex-col gap-2 rounded-xl border border-line p-3">
          <legend className="px-1 font-medium">{t("loginTitle")}</legend>
          <p className="text-sm text-muted">
            {account?.hasLogin ? t("loginKeep") : t("loginHint")}
          </p>
          <Field label={t("username")}>
            <Input
              autoComplete="off"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </Field>
          <label className="flex flex-col gap-1.5 font-medium">
            {t("password")}
            <span className="flex gap-2">
              <Input
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Button
                type="button"
                variant="secondary"
                size="icon"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? t("hidePassword") : t("showPassword")}
              >
                {showPassword ? <EyeOff /> : <Eye />}
              </Button>
            </span>
          </label>
          <Field label={t("otherDetails")}>
            <Textarea
              value={extra}
              maxLength={2000}
              onChange={(e) => setExtra(e.target.value)}
              placeholder={t("otherDetailsPlaceholder")}
            />
          </Field>
          <Field label={t("authType")}>
            <Input
              maxLength={100}
              value={authType}
              onChange={(e) => setAuthType(e.target.value)}
              placeholder={t("authTypePlaceholder")}
            />
          </Field>
        </fieldset>

        <Field label={t("plan")}>
          <Input maxLength={120} value={plan} onChange={(e) => setPlan(e.target.value)} />
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 font-medium">{t("price")}</legend>
          <div className="grid grid-cols-4 gap-2">
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={period === p}
                onClick={() => setPeriod(p)}
                className={cn(
                  "min-h-11 rounded-xl border px-1 text-sm font-semibold",
                  period === p
                    ? "border-ink bg-ink/10 text-ink"
                    : "border-line bg-surface text-muted hover:bg-sunken",
                )}
              >
                {t(`periods.${p}`)}
              </button>
            ))}
          </div>
          {period !== "free" && (
            <Input
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="₹"
              aria-label={t("amount")}
            />
          )}
        </fieldset>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t("renewal")}>
            <Input type="date" value={renewal} onChange={(e) => setRenewal(e.target.value)} />
          </Field>
          <Field label={t("credits")}>
            <Input maxLength={120} value={credits} onChange={(e) => setCredits(e.target.value)} />
          </Field>
        </div>
        <p className="-mt-2 text-sm text-muted">{t("renewalHint")}</p>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 font-medium">{t("managedBy")}</legend>
          <PeopleTags people={people} value={peopleIds} onChange={setPeopleIds} />
          {managedBy && (
            <p className="text-xs text-muted">{t("managedByEarlier", { names: managedBy })}</p>
          )}
        </fieldset>
        <Field label={t("notes")}>
          <Textarea value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} />
        </Field>

        {error && <ErrorText>{error}</ErrorText>}
        <Button type="submit" size="lg" block disabled={pending || !label.trim()}>
          <Save /> {t("save")}
        </Button>
        {account &&
          (confirmArchive ? (
            <div className="flex flex-col gap-2 rounded-xl border border-red/40 p-3">
              <p>{t("archiveAccountConfirm")}</p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="danger"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const result = await archiveAccountAction(account.id);
                      if (result.ok) onClose();
                      else setError(te(`tool.${result.error}`));
                    })
                  }
                >
                  <Archive /> {t("archiveYes")}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setConfirmArchive(false)}>
                  {t("cancel")}
                </Button>
              </div>
            </div>
          ) : (
            <Button type="button" variant="danger" onClick={() => setConfirmArchive(true)}>
              <Archive /> {t("archiveAccount")}
            </Button>
          ))}
      </form>
    </Sheet>
  );
}
