"use client";

import { Archive, Copy, ExternalLink, KeyRound, Pencil, Send } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  archiveToolAction,
  requestToolAccessAction,
  revealToolLoginAction,
} from "@/app/(app)/tools/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import type { Tool, ToolAccess } from "@/server/tool-queries";
import { formatPrice } from "./price";

type Props = {
  tool: Tool;
  ownerName: string | null;
  canManage: boolean;
  canSeeDirectly: boolean;
  canRequest: boolean;
  myAccess: ToolAccess | null;
  myAccessLive: boolean;
  /** Managers / HOD: who can use it now. */
  peopleWithAccess: string[] | null;
  shown90d: number | null;
  onEdit: () => void;
};

/** One tool: what it costs, renewal, and the login (ask → HOD approves → show). */
export function ToolCard(props: Props) {
  const { tool } = props;
  const t = useTranslations("tools");
  const te = useTranslations("errors");
  const format = useFormatter();
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [login, setLogin] = useState<{ username: string; password: string; left: number } | null>(
    null,
  );
  const [confirmArchive, setConfirmArchive] = useState(false);

  // The login hides itself after 30 seconds.
  useEffect(() => {
    if (!login) return;
    const id = setTimeout(
      () => setLogin((l) => (l && l.left > 1 ? { ...l, left: l.left - 1 } : null)),
      1000,
    );
    return () => clearTimeout(id);
  }, [login]);

  const canShow = tool.hasLogin && (props.canSeeDirectly || props.myAccessLive);
  const waiting = props.myAccess?.status === "pending";

  function reveal() {
    startTransition(async () => {
      const result = await revealToolLoginAction(tool.id);
      if (result.ok) setLogin({ username: result.username, password: result.password, left: 30 });
      else toast.error(te(`tool.${result.error}`));
    });
  }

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

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("copied"));
    } catch {
      toast.error(t("copyFailed"));
    }
  }

  const expires = props.myAccess?.expiresAt
    ? format.dateTime(new Date(props.myAccess.expiresAt), {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : null;

  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-lg font-semibold">
            <span className="truncate">{tool.name}</span>
            {tool.website && (
              <a
                href={tool.website}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-ink hover:bg-sunken"
                aria-label={t("openSite", { tool: tool.name })}
              >
                <ExternalLink className="size-4" aria-hidden />
              </a>
            )}
          </h3>
          <p className="text-sm text-muted">
            {[
              tool.plan,
              formatPrice(tool, t),
              tool.seats !== null ? t("seats", { count: tool.seats }) : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {tool.renewalDate && (
            <p className="text-sm text-muted">
              {t("renews", {
                date: format.dateTime(new Date(`${tool.renewalDate}T00:00:00+05:30`), {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                }),
              })}
              {props.ownerName && ` · ${t("owner", { name: props.ownerName })}`}
            </p>
          )}
        </div>
        {props.canManage && (
          <div className="flex shrink-0 gap-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={props.onEdit}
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
          </div>
        )}
      </div>

      {tool.notes && <p className="text-sm whitespace-pre-wrap">{tool.notes}</p>}

      {login ? (
        <div
          className="flex flex-col gap-2 rounded-xl border border-green/50 bg-green/10 p-3"
          aria-live="polite"
        >
          {[
            { label: t("username"), value: login.username },
            { label: t("password"), value: login.password },
          ].map((row) => (
            <div key={row.label} className="flex items-center gap-2">
              <span className="w-24 shrink-0 text-sm text-muted">{row.label}</span>
              <code className="min-w-0 flex-1 truncate rounded bg-surface px-2 py-1 font-mono">
                {row.value}
              </code>
              <Button
                variant="secondary"
                size="icon"
                onClick={() => copy(row.value)}
                aria-label={t("copy", { what: row.label })}
              >
                <Copy />
              </Button>
            </div>
          ))}
          <p className="text-xs text-muted">{t("hidesIn", { seconds: login.left })}</p>
        </div>
      ) : canShow ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={reveal} disabled={pending}>
            <KeyRound /> {t("showLogin")}
          </Button>
          {!props.canSeeDirectly && (
            <span className="text-sm text-muted">
              {expires ? t("accessUntil", { date: expires }) : t("accessAlways")}
            </span>
          )}
        </div>
      ) : !tool.hasLogin ? (
        <p className="text-sm text-muted">{t("noLoginSaved")}</p>
      ) : waiting ? (
        <p className="rounded-xl border border-haldi/50 bg-haldi/10 px-3 py-2 text-sm font-semibold text-haldi">
          {t("waitingForHod")}
        </p>
      ) : props.canRequest ? (
        asking ? (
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
            {props.myAccess?.status === "declined" && (
              <span className="text-sm text-red">
                {t("declinedBefore")}
                {props.myAccess.decisionNote && `: ${props.myAccess.decisionNote}`}
              </span>
            )}
          </div>
        )
      ) : null}

      {props.peopleWithAccess !== null && (
        <p className="text-sm text-muted">
          {props.peopleWithAccess.length
            ? t("haveAccess", { names: props.peopleWithAccess.join(", ") })
            : t("nobodyHasAccess")}
          {props.shown90d !== null && ` · ${t("shown90d", { count: props.shown90d })}`}
        </p>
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
    </li>
  );
}
