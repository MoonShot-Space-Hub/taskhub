"use client";

import {
  Archive,
  ChevronDown,
  Copy,
  ExternalLink,
  KeyRound,
  Pencil,
  Plus,
  Send,
  ShieldCheck,
  UserMinus,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  archiveToolAction,
  requestToolAccessAction,
  revealAccountLoginAction,
  revokeToolAccessAction,
} from "@/app/(app)/tools/actions";
import { Button } from "@/components/ui/button";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import type { Tool, ToolAccess, ToolAccount } from "@/server/tool-queries";
import { formatPrice } from "./price";
import { SubscriptionBadge, SubscriptionPanel } from "./subscription";

export type ToolRow = {
  tool: Tool;
  /** Departments using it (main first). */
  teamNames: string[];
  /** Everyone tagged as looking after any of its accounts. */
  peopleNames: string[];
  /** AI Automation, Devang, Admins, Super Admin. */
  keeper: boolean;
  /** Plans and prices: keepers and company leaders. */
  seePrices: boolean;
  myAccess: ToolAccess | null;
  myAccessLive: boolean;
  /** Keepers: who has access now (with "Take back"). */
  peopleWithAccess: { accessId: string; name: string }[] | null;
  shown90d: number | null;
};

type Login = { username: string; password: string; extra: string; left: number };

async function copy(text: string, done: string, failed: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error(failed);
  }
}

/** One account of a tool: what it is, and its login for people allowed to see it. */
function AccountRow({
  account,
  canShow,
  seePrices,
  keeper,
  onEdit,
}: {
  account: ToolAccount;
  canShow: boolean;
  seePrices: boolean;
  keeper: boolean;
  onEdit: () => void;
}) {
  const t = useTranslations("tools");
  const te = useTranslations("errors");
  const format = useFormatter();
  const [pending, startTransition] = useTransition();
  const [login, setLogin] = useState<Login | null>(null);
  const { names } = useTaskSheet();

  // The login hides itself after 30 seconds.
  useEffect(() => {
    if (!login) return;
    const id = setTimeout(
      () => setLogin((l) => (l && l.left > 1 ? { ...l, left: l.left - 1 } : null)),
      1000,
    );
    return () => clearTimeout(id);
  }, [login]);

  function reveal() {
    startTransition(async () => {
      const result = await revealAccountLoginAction(account.id);
      if (result.ok) setLogin({ ...result, left: 30 });
      else toast.error(te(`tool.${result.error}`));
    });
  }

  const showLoginButton =
    canShow && account.hasLogin ? (
      <Button variant="secondary" size="sm" onClick={reveal} disabled={pending}>
        <KeyRound /> {t("showLogin")}
      </Button>
    ) : null;

  const details = [
    account.authType,
    seePrices ? account.plan : "",
    seePrices ? formatPrice(account, t) : "",
    seePrices && account.credits ? t("creditsValue", { credits: account.credits }) : "",
    seePrices && account.renewalDate
      ? t("renews", {
          date: format.dateTime(new Date(`${account.renewalDate}T00:00:00+05:30`), {
            day: "numeric",
            month: "short",
            year: "numeric",
          }),
        })
      : "",
    account.peopleIds.length
      ? t("managedByValue", {
          names: account.peopleIds.map((id) => names.people[id] ?? "—").join(", "),
        })
      : account.managedBy
        ? t("managedByValue", { names: account.managedBy })
        : "",
  ].filter(Boolean);

  return (
    <li className="flex flex-col gap-2 py-2.5">
      <div className="flex items-start gap-1">
        <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 pt-2 font-medium [overflow-wrap:anywhere]">
          {account.label}
          <SubscriptionBadge account={account} />
        </p>
        {account.loginUrl && (
          <a
            href={account.loginUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink hover:bg-sunken"
            aria-label={t("openSite", { tool: account.label })}
          >
            <ExternalLink className="size-4" aria-hidden />
          </a>
        )}
        {keeper && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onEdit}
            aria-label={t("editAccount", { account: account.label })}
          >
            <Pencil />
          </Button>
        )}
      </div>
      {account.teamIds.length > 0 && (
        <p className="-mt-1 flex flex-wrap gap-1">
          {account.teamIds.map((id) => (
            <span
              key={id}
              className="rounded-full bg-sunken px-2 py-0.5 text-xs font-semibold text-text"
            >
              {names.teams[id] ?? "—"}
            </span>
          ))}
        </p>
      )}
      {details.length > 0 && (
        <p className="-mt-1 text-sm [overflow-wrap:anywhere] text-muted">{details.join(" · ")}</p>
      )}
      {account.notes && keeper && (
        <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap text-muted">
          {account.notes}
        </p>
      )}

      {(keeper || seePrices) && (
        <SubscriptionPanel
          account={account}
          keeper={keeper}
          leading={showLoginButton && !login ? showLoginButton : null}
        />
      )}

      {login ? (
        <div
          className="flex flex-col gap-2 rounded-xl border border-green/50 bg-green/10 p-3"
          aria-live="polite"
        >
          {[
            { label: t("username"), value: login.username },
            { label: t("password"), value: login.password },
            { label: t("otherDetails"), value: login.extra },
          ]
            .filter((row) => row.value)
            .map((row) => (
              <div
                key={row.label}
                className="grid grid-cols-[1fr_auto] items-center gap-x-2 sm:grid-cols-[6rem_1fr_auto]"
              >
                <span className="col-span-2 text-xs text-muted sm:col-span-1 sm:text-sm">
                  {row.label}
                </span>
                <code className="min-w-0 flex-1 rounded bg-surface px-2 py-1 font-mono break-all whitespace-pre-wrap">
                  {row.value}
                </code>
                <Button
                  variant="secondary"
                  size="icon"
                  onClick={() => copy(row.value, t("copied"), t("copyFailed"))}
                  aria-label={t("copy", { what: row.label })}
                >
                  <Copy />
                </Button>
              </div>
            ))}
          <p className="text-xs text-muted">{t("hidesIn", { seconds: login.left })}</p>
        </div>
      ) : showLoginButton && !(keeper || seePrices) ? (
        <div>{showLoginButton}</div>
      ) : !account.hasLogin && keeper ? (
        <p className="text-sm text-muted">{t("noLoginSaved")}</p>
      ) : null}
    </li>
  );
}

/** One tool with all its accounts; ask for access, or (keepers) manage it. */
export function ToolCard({
  row,
  onEditTool,
  onEditAccount,
  onAddAccount,
}: {
  row: ToolRow;
  onEditTool: () => void;
  onEditAccount: (account: ToolAccount) => void;
  onAddAccount: () => void;
}) {
  const { tool, keeper } = row;
  const t = useTranslations("tools");
  const te = useTranslations("errors");
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);

  const canShow = keeper || row.myAccessLive;
  const waiting = row.myAccess?.status === "pending";
  const anyLogin = tool.accounts.some((a) => a.hasLogin);
  const [open, setOpen] = useState(false);
  const paused = tool.accounts.filter((a) => a.subscription === "paused").length;
  const cancelled = tool.accounts.filter((a) => a.subscription === "cancelled").length;

  function ask() {
    startTransition(async () => {
      const result = await requestToolAccessAction(tool.id, reason);
      if (result.ok) {
        toast.success(t("asked"));
        setAsking(false);
        setReason("");
      } else toast.error(te(`tool.${result.error}`));
    });
  }

  return (
    <li
      className={cn(
        "flex flex-col gap-2 rounded-2xl border bg-surface",
        open ? "border-ink/40 p-4" : "border-line",
      )}
    >
      {/* Closed: only what you need to find the tool. Tap to see accounts and details. */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={cn(
          "flex w-full items-start gap-2 rounded-2xl text-left",
          open ? "" : "p-4 hover:bg-sunken",
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-semibold [overflow-wrap:anywhere]">{tool.name}</span>
          <span className="mt-1 flex flex-wrap gap-1">
            {row.teamNames.map((name) => (
              <span
                key={name}
                className="rounded-full bg-sunken px-2 py-0.5 text-xs font-semibold text-text"
              >
                {name}
              </span>
            ))}
          </span>
          <span className="mt-1 block text-sm text-muted">
            {[
              t("accountCount", { count: tool.accounts.length }),
              paused ? t("pausedCount", { count: paused }) : "",
              cancelled ? t("cancelledCount", { count: cancelled }) : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          {row.peopleNames.length > 0 && (
            <span className="mt-0.5 block text-sm text-muted">
              {t("managedByValue", { names: row.peopleNames.join(", ") })}
            </span>
          )}
          {!keeper && row.myAccessLive && (
            <span className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-green">
              <ShieldCheck className="size-4" aria-hidden /> {t("youHaveAccess")}
            </span>
          )}
        </span>
        <ChevronDown
          className={cn(
            "mt-1 size-5 shrink-0 text-muted transition-transform",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </button>

      {open && (
        <>
          <div className="flex flex-wrap items-center gap-1">
            {tool.website && (
              <a
                href={tool.website}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-sm font-semibold text-ink hover:bg-sunken pointer-coarse:min-h-11"
              >
                <ExternalLink className="size-4" aria-hidden /> {t("openWebsite")}
              </a>
            )}
            {keeper && (
              <span className="ml-auto flex gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={onEditTool}
                  aria-label={t("edit", { tool: tool.name })}
                >
                  <Pencil />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setConfirmArchive(true)}
                  aria-label={t("archive", { tool: tool.name })}
                >
                  <Archive />
                </Button>
              </span>
            )}
          </div>

          {tool.notes && (
            <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">{tool.notes}</p>
          )}

          {tool.accounts.length > 0 && (
            <ul className="divide-y divide-line border-t border-line">
              {tool.accounts.map((a) => (
                <AccountRow
                  key={a.id}
                  account={a}
                  canShow={canShow}
                  seePrices={row.seePrices}
                  keeper={keeper}
                  onEdit={() => onEditAccount(a)}
                />
              ))}
            </ul>
          )}

          {keeper && (
            <div>
              <Button variant="secondary" onClick={onAddAccount}>
                <Plus /> {t("addAccount")}
              </Button>
            </div>
          )}

          {/* Everyone else: ask → AI Automation / Devang approves → logins show above. */}
          {!keeper &&
            anyLogin &&
            (row.myAccessLive ? (
              <p className="flex items-center gap-1.5 text-sm font-semibold text-green">
                <ShieldCheck className="size-4" aria-hidden /> {t("youHaveAccess")}
              </p>
            ) : waiting ? (
              <p className="rounded-xl border border-haldi/50 bg-haldi/10 px-3 py-2 text-sm font-semibold text-haldi">
                {t("waitingForApproval")}
              </p>
            ) : asking ? (
              <div className="flex flex-col gap-2">
                <Input
                  autoFocus
                  value={reason}
                  maxLength={500}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={t("whyPlaceholder")}
                  aria-label={t("why")}
                />
                <div className="flex gap-2">
                  <Button onClick={ask} disabled={pending}>
                    <Send /> {t("sendRequest")}
                  </Button>
                  <Button variant="ghost" onClick={() => setAsking(false)}>
                    {t("cancel")}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" onClick={() => setAsking(true)}>
                  <KeyRound /> {t("requestAccess")}
                </Button>
                {row.myAccess?.status === "declined" && (
                  <span className="text-sm text-red">
                    {t("declinedBefore")}
                    {row.myAccess.decisionNote && `: ${row.myAccess.decisionNote}`}
                  </span>
                )}
                {row.myAccess?.status === "revoked" && (
                  <span className="text-sm text-muted">{t("takenBackBefore")}</span>
                )}
              </div>
            ))}

          {row.peopleWithAccess !== null && (
            <div className="text-sm text-muted">
              {row.peopleWithAccess.length === 0 ? (
                <p>
                  {t("nobodyElseHasAccess")}
                  {row.shown90d !== null && ` · ${t("shown90d", { count: row.shown90d })}`}
                </p>
              ) : (
                <>
                  <p>
                    {t("approvedPeople")}
                    {row.shown90d !== null && ` · ${t("shown90d", { count: row.shown90d })}`}
                  </p>
                  <ul className="mt-1 flex flex-wrap gap-1.5">
                    {row.peopleWithAccess.map((p) => (
                      <li key={p.accessId}>
                        {confirmRevoke === p.accessId ? (
                          <span className="inline-flex items-center gap-1">
                            <Button
                              variant="danger"
                              disabled={pending}
                              onClick={() =>
                                startTransition(async () => {
                                  setConfirmRevoke(null);
                                  const result = await revokeToolAccessAction(p.accessId);
                                  if (result.ok)
                                    toast.success(t("takenBackToast", { name: p.name }));
                                  else toast.error(te(`tool.${result.error}`));
                                })
                              }
                            >
                              <UserMinus /> {t("takeBackYes", { name: p.name })}
                            </Button>
                            <Button variant="ghost" onClick={() => setConfirmRevoke(null)}>
                              {t("cancel")}
                            </Button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRevoke(p.accessId)}
                            className="inline-flex min-h-10 items-center gap-1 rounded-full border border-line px-3 text-text hover:bg-sunken pointer-coarse:min-h-11"
                            aria-label={t("takeBack", { name: p.name })}
                          >
                            {p.name} <UserMinus className="size-3.5 text-muted" aria-hidden />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          {confirmArchive && (
            <div className="flex flex-col gap-2 rounded-xl border border-red/40 p-3">
              <p>{t("archiveConfirm")}</p>
              <div className="flex gap-2">
                <Button
                  variant="danger"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const result = await archiveToolAction(tool.id);
                      if (!result.ok) toast.error(te(`tool.${result.error}`));
                    })
                  }
                >
                  <Archive /> {t("archiveYes")}
                </Button>
                <Button variant="ghost" onClick={() => setConfirmArchive(false)}>
                  {t("cancel")}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </li>
  );
}
