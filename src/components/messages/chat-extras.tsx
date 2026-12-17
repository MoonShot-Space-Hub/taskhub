"use client";

import {
  CheckSquare,
  ChevronLeft,
  ClipboardList,
  Copy,
  Eye,
  EyeOff,
  Forward,
  Info,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  ListTodo,
  Pin,
  PinOff,
  Plus,
  Search,
  Send,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { Dialog, DropdownMenu } from "radix-ui";
import { useFormatter, useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  createPollAction,
  forwardMessageAction,
  loadStatsTemplateForTeamAction,
  myChatsAction,
  submitStatsAction,
} from "@/app/(app)/messages/actions";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { partitionReceipts } from "@/lib/chat-merge";
import { istDate } from "@/lib/dates";
import {
  calculatedFieldValues,
  cleanStatsValues,
  missingRequiredField,
  statsCardSnapshotFor,
  validateStatsRules,
  type StatsTemplate,
} from "@/lib/stats";
import { cn } from "@/lib/utils";
import type { ChatMessage, StatsCardData } from "@/server/message-queries";
import { ConversationAvatar } from "./conversation-avatar";
import { conversationTitle } from "./conversation-list";
import { StatsMessage } from "./stats-message";

// 13px/16px/36px/180-200px/10px-radius isn't on this app's usual Tailwind scale, so
// this one menu's sizing is spelled out in arbitrary values rather than reusing the
// nearest existing step. Colour still comes from this app's own tokens (bg-surface,
// border-line, hover:bg-sunken, text-red), which already sit within a few shades of
// what was asked for, rather than a second, parallel one-off palette — except the
// item text itself, asked for literally (and noticeably different from this app's
// near-black --text), which gets its own small light/dark pair below.
const itemClass =
  "flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-[13px] font-medium text-[#334155] outline-none hover:bg-sunken data-[highlighted]:bg-sunken dark:text-[#cbd5e1]";
const dangerItemClass = cn(itemClass, "text-red hover:text-red dark:text-red");

/**
 * "More" for one message: copy, forward, star, edit, info, make task, delete.
 * Delete works like WhatsApp: "Delete for everyone" only on my own messages,
 * "Delete for me" on any message. A real Radix dropdown (portaled to <body>, not an
 * inline flow-wrap panel) so it floats over the message list with no layout shift,
 * closes itself on an outside click/Escape/another menu opening, and repositions
 * itself near a viewport edge instead of clipping.
 */
export function MessageMoreMenu({
  message,
  mine,
  canEdit,
  open,
  onOpenChange,
  onCopy,
  onForward,
  onStar,
  onEdit,
  onInfo,
  onMakeTask,
  onHide,
  onDeleteForEveryone,
  onSelect,
  onReplyPrivately,
  pinned = false,
  onPin,
}: {
  message: ChatMessage;
  mine: boolean;
  canEdit: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCopy: () => void;
  onForward: () => void;
  onStar: () => void;
  onEdit: () => void;
  onInfo: () => void;
  onMakeTask: () => void;
  onHide: () => void;
  /** Only for my own messages. */
  onDeleteForEveryone?: () => void;
  /** Start picking several messages at once (forward / star / delete together). */
  onSelect: () => void;
  /** Group chats, someone else's message: answer them in a personal chat with this
   *  message quoted (WhatsApp's "Reply privately"). */
  onReplyPrivately?: () => void;
  /** This message is the chat's pinned one. */
  pinned?: boolean;
  /** Pin it at the top of the chat for everyone (or unpin) — when I may send here. */
  onPin?: () => void;
}) {
  const t = useTranslations("messages");
  const [askDelete, setAskDelete] = useState(false);
  // The delete-confirm step is local to one opening of the menu, never carried into
  // the next one (the menu stays mounted now, closed-but-present, instead of being
  // thrown away and recreated on every open like the old inline panel was). Adjusted
  // during render (react.dev's "adjust state during rendering" pattern), not in an
  // effect, since it only ever needs to react to `open` itself changing.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) setAskDelete(false);
  }

  return (
    <DropdownMenu.Root open={open} onOpenChange={onOpenChange}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={t("more")}
          className="flex size-8 items-center justify-center rounded-full text-muted hover:bg-sunken"
        >
          <MoreHorizontal className="size-4" aria-hidden />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={mine ? "end" : "start"}
          sideOffset={4}
          collisionPadding={8}
          className="z-50 flex w-48 flex-col gap-0.5 rounded-[10px] border border-line bg-surface p-1.5 shadow-[0_8px_30px_rgba(15,23,42,0.12)] outline-none dark:shadow-[0_8px_30px_rgba(0,0,0,0.5)]"
        >
          {askDelete || message.deleted ? (
            <>
              <DropdownMenu.Label className="px-2.5 pt-1 pb-1.5 text-[13px] font-semibold text-[#334155] dark:text-[#cbd5e1]">
                {t("deleteTitle")}
              </DropdownMenu.Label>
              {onDeleteForEveryone && !message.deleted && (
                <DropdownMenu.Item onSelect={onDeleteForEveryone} className={dangerItemClass}>
                  <Trash2 className="size-4 shrink-0" aria-hidden /> {t("deleteForEveryone")}
                </DropdownMenu.Item>
              )}
              <DropdownMenu.Item onSelect={onHide} className={dangerItemClass}>
                <EyeOff className="size-4 shrink-0" aria-hidden /> {t("hideForMe")}
              </DropdownMenu.Item>
              {askDelete && (
                <DropdownMenu.Item
                  onSelect={(e) => {
                    e.preventDefault();
                    setAskDelete(false);
                  }}
                  className={itemClass}
                >
                  {t("cancel")}
                </DropdownMenu.Item>
              )}
            </>
          ) : (
            <>
              <DropdownMenu.Item onSelect={onSelect} className={itemClass}>
                <CheckSquare className="size-4 shrink-0" aria-hidden /> {t("select")}
              </DropdownMenu.Item>
              {message.body && (
                <DropdownMenu.Item onSelect={onCopy} className={itemClass}>
                  <Copy className="size-4 shrink-0" aria-hidden /> {t("copy")}
                </DropdownMenu.Item>
              )}
              {onReplyPrivately && (
                <DropdownMenu.Item onSelect={onReplyPrivately} className={itemClass}>
                  <MessageCircle className="size-4 shrink-0" aria-hidden /> {t("replyPrivately")}
                </DropdownMenu.Item>
              )}
              <DropdownMenu.Item onSelect={onForward} className={itemClass}>
                <Forward className="size-4 shrink-0" aria-hidden /> {t("forward")}
              </DropdownMenu.Item>
              <DropdownMenu.Item onSelect={onStar} className={itemClass}>
                <Star className="size-4 shrink-0" aria-hidden />{" "}
                {message.starred ? t("unstar") : t("star")}
              </DropdownMenu.Item>
              {canEdit && (
                <DropdownMenu.Item onSelect={onEdit} className={itemClass}>
                  <Pencil className="size-4 shrink-0" aria-hidden /> {t("edit")}
                </DropdownMenu.Item>
              )}
              {mine && (
                <DropdownMenu.Item onSelect={onInfo} className={itemClass}>
                  <Info className="size-4 shrink-0" aria-hidden /> {t("info")}
                </DropdownMenu.Item>
              )}
              {onPin && (
                <DropdownMenu.Item onSelect={onPin} className={itemClass}>
                  {pinned ? (
                    <PinOff className="size-4 shrink-0" aria-hidden />
                  ) : (
                    <Pin className="size-4 shrink-0" aria-hidden />
                  )}
                  {pinned ? t("unpinMessage") : t("pinMessage")}
                </DropdownMenu.Item>
              )}
              <DropdownMenu.Item onSelect={onMakeTask} className={itemClass}>
                <ListTodo className="size-4 shrink-0" aria-hidden /> {t("makeTask")}
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={(e) => {
                  e.preventDefault();
                  setAskDelete(true);
                }}
                className={dangerItemClass}
              >
                <Trash2 className="size-4 shrink-0" aria-hidden /> {t("delete")}
              </DropdownMenu.Item>
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** Pick up to 10 chats and forward one or several messages there, in order. */
export function ForwardSheet({
  messageIds,
  onClose,
}: {
  messageIds: string[];
  onClose: () => void;
}) {
  const t = useTranslations("messages");
  return (
    <ChatPickerSheet
      title={t("forwardTo")}
      onSend={async (picked) => {
        for (const id of messageIds) {
          const result = await forwardMessageAction(id, picked);
          if (!result.ok) return result;
        }
        return { ok: true };
      }}
      doneText={t("forwarded")}
      onClose={onClose}
    />
  );
}

/** Pick up to 10 of my chats and send something there (forward, or share from My Notes). */
export function ChatPickerSheet({
  title,
  onSend,
  doneText,
  onClose,
}: {
  title: string;
  onSend: (chatIds: string[]) => Promise<{ ok: boolean; error?: string }>;
  doneText: string;
  onClose: () => void;
}) {
  const t = useTranslations("messages");
  const te = useTranslations("errors");
  const { names } = useTaskSheet();
  const [chats, setChats] = useState<{ id: string; title: string }[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let alive = true;
    myChatsAction().then((list) => {
      if (alive) setChats(list.map((c) => ({ id: c.id, title: conversationTitle(c, names) })));
    });
    return () => {
      alive = false;
    };
  }, [names]);

  const shown = (chats ?? []).filter((c) =>
    c.title.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={title}>
      <div className="flex flex-col gap-3">
        <label className="relative block">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchChats")}
            aria-label={t("searchChats")}
            className="pl-9"
          />
        </label>
        <ul className="max-h-80 overflow-y-auto">
          {chats === null && <li className="px-2 py-3 text-muted">…</li>}
          {shown.map((c) => (
            <li key={c.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-sunken">
                <input
                  type="checkbox"
                  className="size-5 accent-[var(--wa-green)]"
                  checked={picked.includes(c.id)}
                  disabled={!picked.includes(c.id) && picked.length >= 10}
                  onChange={() =>
                    setPicked((p) =>
                      p.includes(c.id) ? p.filter((x) => x !== c.id) : [...p, c.id],
                    )
                  }
                />
                <span className="truncate">{c.title}</span>
              </label>
            </li>
          ))}
        </ul>
        <Button
          size="lg"
          block
          disabled={pending || picked.length === 0}
          onClick={() =>
            startTransition(async () => {
              const result = await onSend(picked);
              if (result.ok) {
                toast.success(doneText);
                onClose();
              } else
                toast.error(te(`chat.${result.error === "notAllowed" ? "notAllowed" : "generic"}`));
            })
          }
        >
          <Send /> {t("forwardCount", { count: picked.length })}
        </Button>
      </div>
    </Sheet>
  );
}

/**
 * "Message info": who has received and read my message, and when — personal and
 * group chats alike (a personal chat's "others" is just the one recipient). Every
 * timestamp shown here comes straight from `readAt`/`deliveredAt` (conversation_
 * members.last_read_at / delivered_up_to_at), the same genuine, server-recorded
 * values the tick icons themselves are built from — never invented here.
 */
export function MessageInfoSheet({
  message,
  readAt,
  deliveredAt,
  meId,
  nameOf,
  onClose,
}: {
  message: ChatMessage;
  readAt: Record<string, string | null>;
  deliveredAt: Record<string, string | null>;
  meId: string;
  nameOf: (id: string) => string;
  onClose: () => void;
}) {
  const t = useTranslations("messages");
  const format = useFormatter();
  const others = Object.keys(readAt).filter((id) => id !== meId);
  const {
    read,
    delivered: deliveredNotRead,
    awaiting,
  } = partitionReceipts(message.createdAt, others, readAt, deliveredAt);
  const when = (iso: string) =>
    format.dateTime(new Date(iso), {
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    });

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={t("info")}>
      <div className="flex flex-col gap-4">
        <p className="rounded-xl bg-bubble-mine px-3 py-2 text-bubble-text">
          {message.body || "📎"}
        </p>
        <p className="text-xs text-muted">
          {t("sent")} · {when(message.createdAt)}
        </p>
        <section>
          <h3 className="mb-1 font-semibold text-tick-read">
            ✓✓ {t("readBy", { count: read.length })}
          </h3>
          <ul className="flex flex-col gap-1">
            {read.map((id) => (
              <li key={id} className="flex items-center justify-between gap-3 text-sm">
                <span className="flex items-center gap-2">
                  <ConversationAvatar kind="dm" photoUrl={null} size={24} />
                  {nameOf(id)}
                </span>
                <span className="text-muted">{when(readAt[id]!)}</span>
              </li>
            ))}
          </ul>
        </section>
        {deliveredNotRead.length > 0 && (
          <section>
            <h3 className="mb-1 font-semibold">
              ✓✓ {t("deliveredTo", { count: deliveredNotRead.length })}
            </h3>
            <ul className="flex flex-col gap-1">
              {deliveredNotRead.map((id) => (
                <li key={id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex items-center gap-2">
                    <ConversationAvatar kind="dm" photoUrl={null} size={24} />
                    {nameOf(id)}
                  </span>
                  <span className="text-muted">{when(deliveredAt[id]!)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {awaiting.length > 0 && (
          <section>
            <h3 className="mb-1 font-semibold text-muted">
              ✓ {t("awaitingDelivery", { count: awaiting.length })}
            </h3>
            <p className="text-sm text-muted">{awaiting.map(nameOf).join(", ")}</p>
          </section>
        )}
        <Button variant="secondary" onClick={onClose}>
          <X /> {t("close")}
        </Button>
      </div>
    </Sheet>
  );
}

/** "Create a poll": a question and 2-10 options, like WhatsApp's poll. */
export function CreatePollSheet({
  conversationId,
  onClose,
}: {
  conversationId: string;
  onClose: () => void;
}) {
  const t = useTranslations("messages");
  const te = useTranslations("errors");
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [multiple, setMultiple] = useState(false);
  const [pending, startTransition] = useTransition();

  const filled = options.map((o) => o.trim()).filter(Boolean);
  const canSend = question.trim().length > 0 && filled.length >= 2;

  function setOption(i: number, value: string) {
    setOptions((list) => list.map((o, idx) => (idx === i ? value : o)));
  }

  function send() {
    startTransition(async () => {
      const result = await createPollAction(conversationId, question, filled, multiple);
      if (result.ok) onClose();
      else toast.error(te(`chat.${result.error === "emptyMessage" ? "emptyMessage" : "generic"}`));
    });
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={t("createPoll")}>
      <div className="flex flex-col gap-3">
        <Input
          autoFocus
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={t("pollQuestion")}
          aria-label={t("pollQuestion")}
          maxLength={300}
        />
        <ul className="flex flex-col gap-2">
          {options.map((opt, i) => (
            <li key={i} className="flex items-center gap-2">
              <Input
                value={opt}
                onChange={(e) => setOption(i, e.target.value)}
                placeholder={t("pollOption", { n: i + 1 })}
                aria-label={t("pollOption", { n: i + 1 })}
                maxLength={120}
              />
              {options.length > 2 && (
                <button
                  type="button"
                  onClick={() => setOptions((list) => list.filter((_, idx) => idx !== i))}
                  aria-label={t("removeOption")}
                  className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken"
                >
                  <X className="size-4" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
        {options.length < 10 && (
          <Button variant="secondary" size="sm" onClick={() => setOptions((list) => [...list, ""])}>
            <Plus className="size-4" aria-hidden /> {t("addOption")}
          </Button>
        )}
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            className="size-5 accent-[var(--wa-green)]"
            checked={multiple}
            onChange={(e) => setMultiple(e.target.checked)}
          />
          {t("pollMultiple")}
        </label>
        <Button size="lg" block disabled={!canSend || pending} onClick={send}>
          <Send /> {t("createPoll")}
        </Button>
      </div>
    </Sheet>
  );
}

/**
 * "Submit Stats": a premium, centred, solid-white modal (not the usual bottom Sheet) —
 * wide enough for a 2-3 column numeric grid, with a fixed header/employee row and a
 * sticky Preview/Submit footer so neither ever scrolls out of reach.
 */
function StatsModal({
  title,
  subtitle,
  onClose,
  header,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  /** The read-only employee/department row, under the title. */
  header: ReactNode;
  children: ReactNode;
  footer: ReactNode;
}) {
  const t = useTranslations("common");
  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 animate-fade-in bg-black/40" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-[720px] -translate-x-1/2 -translate-y-1/2 flex-col rounded-[14px] border border-line bg-surface shadow-[0_20px_60px_rgba(15,23,42,0.18)]">
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-6 pt-5 pb-4">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#e8eef8] text-ink">
                <ClipboardList className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
                {subtitle && (
                  <Dialog.Description className="text-sm text-muted">{subtitle}</Dialog.Description>
                )}
                {!subtitle && <Dialog.Description className="sr-only">{title}</Dialog.Description>}
              </div>
            </div>
            <Dialog.Close
              className="-mr-1 flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken"
              aria-label={t("close")}
            >
              <X className="size-6" />
            </Dialog.Close>
          </div>
          <div className="shrink-0 px-6 pt-4">{header}</div>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">{children}</div>
          <div className="shrink-0 border-t border-line bg-surface px-6 py-4">{footer}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const statsInputClass =
  "min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-base text-text placeholder:text-muted focus-visible:border-ink";

/** "Submit Stats": against a team's current reporting template, auto-identified from
 * the signed-in employee — never a Team/Department field to fill in. In a team's own
 * chat there's one fixed team (`teamChoices` empty); in any other chat (a custom group,
 * "All HODs") `teamChoices` lists the teams/templates I may submit for — shown as a
 * "Reporting template" picker only when more than one applies, auto-picked otherwise. */
export function SubmitStatsSheet({
  conversationId,
  templates: fixedTemplates,
  teamName: fixedTeamName = "",
  teamChoices = [],
  employeeName,
  onClose,
}: {
  conversationId: string;
  /** The chat's own team's active templates (a team may have several, owner
   * 2026-12-12) — the person picks which one they're sending. */
  templates: StatsTemplate[];
  teamName?: string;
  teamChoices?: { id: string; name: string }[];
  employeeName: string;
  onClose: () => void;
}) {
  const t = useTranslations("stats");
  const [teamId, setTeamId] = useState(teamChoices[0]?.id ?? "");
  // What we've loaded a template for so far, and what it was — `loaded.teamId !==
  // teamId` is "still loading" for the currently-picked team, with no extra setState
  // of its own needed at the top of the effect below.
  const [loaded, setLoaded] = useState<{ teamId: string; templates: StatsTemplate[] } | null>(null);
  const loadingTemplate = teamChoices.length > 0 && loaded?.teamId !== teamId;
  const templates =
    teamChoices.length > 0 ? (loadingTemplate ? [] : (loaded?.templates ?? [])) : fixedTemplates;
  const [templateId, setTemplateId] = useState(fixedTemplates[0]?.id ?? "");
  const template = templates.find((x) => x.id === templateId) ?? templates[0] ?? null;
  const teamName =
    teamChoices.length > 0 ? (teamChoices.find((x) => x.id === teamId)?.name ?? "") : fixedTeamName;
  const [pickedDate, setReportingDate] = useState(istDate());
  // An event (owner, 2026-12-12) is sent only for one of its own days.
  const todayDate = istDate();
  const dateMax = template?.endDate && template.endDate < todayDate ? template.endDate : todayDate;
  const dateMin = template?.startDate ?? undefined;
  const reportingDate =
    pickedDate > dateMax ? dateMax : dateMin && pickedDate < dateMin ? dateMin : pickedDate;
  const [campaign, setCampaign] = useState(fixedTemplates[0]?.campaigns[0] ?? "");
  const [raw, setRaw] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (teamChoices.length === 0 || !teamId) return;
    let cancelled = false;
    loadStatsTemplateForTeamAction(teamId).then((list) => {
      if (cancelled) return;
      setLoaded({ teamId, templates: list });
      setTemplateId(list[0]?.id ?? "");
      setCampaign(list[0]?.campaigns[0] ?? "");
      setRaw({});
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId]);

  const cleaned = template ? cleanStatsValues(template.fields, raw) : null;
  const missing =
    template && cleaned?.ok ? missingRequiredField(template.fields, cleaned.values) : null;
  const broken =
    template && cleaned?.ok ? validateStatsRules(template.validationRules, cleaned.values) : null;
  const canSend = Boolean(template) && cleaned?.ok && !missing && !broken;
  const errorFields = new Set(
    [cleaned && !cleaned.ok ? cleaned.field : null, broken?.field, broken?.otherField].filter(
      (x): x is string => x !== null && x !== undefined,
    ),
  );
  const calculated =
    template && cleaned?.ok ? calculatedFieldValues(template.calculatedFields, cleaned.values) : {};
  const previewCard: StatsCardData | null =
    template && cleaned?.ok
      ? {
          reportingDate,
          campaign,
          isCorrection: false,
          teamName,
          templateName: template.name,
          values: statsCardSnapshotFor(template.fields, template.calculatedFields, cleaned.values),
        }
      : null;

  const labelFor = (key: string) => template?.fields.find((f) => f.key === key)?.label ?? key;

  function send() {
    if (!template) return;
    setError(null);
    startTransition(async () => {
      const result = await submitStatsAction(conversationId, {
        reportingDate,
        campaign,
        values: raw,
        teamId: teamChoices.length > 0 ? teamId : null,
        templateId: template.id,
      });
      if (result.ok) {
        onClose();
        return;
      }
      setError(
        result.error === "valueInvalid" ||
          result.error === "requiredMissing" ||
          result.error === "ruleViolation"
          ? t(`errors.${result.error}Field`, { field: labelFor(result.field ?? "") })
          : t(`errors.${result.error}`),
      );
    });
  }

  const header = (
    <div className="flex items-center gap-3 rounded-xl bg-sunken/60 px-3 py-2.5">
      <ConversationAvatar kind="dm" photoUrl={null} size={36} />
      <div className="min-w-0">
        <p className="truncate font-semibold">{employeeName}</p>
        {teamName && <p className="truncate text-xs text-muted">{teamName}</p>}
      </div>
    </div>
  );

  const footer = (
    <div className="flex flex-col gap-2">
      {error && (
        <p role="alert" className="text-sm text-red">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        {previewing ? (
          <Button variant="secondary" className="flex-1" onClick={() => setPreviewing(false)}>
            <ChevronLeft /> {t("backToEdit")}
          </Button>
        ) : (
          <Button
            variant="secondary"
            className="flex-1"
            disabled={!template || !cleaned?.ok}
            onClick={() => setPreviewing(true)}
          >
            <Eye /> {t("preview")}
          </Button>
        )}
        <Button className="flex-1" disabled={!canSend || pending} onClick={send}>
          {pending ? <Loader2 className="animate-spin" /> : <Send />} {t("submitStats")}
        </Button>
      </div>
    </div>
  );

  return (
    <StatsModal
      title={t("submitStats")}
      subtitle={template?.name}
      header={header}
      footer={footer}
      onClose={onClose}
    >
      <div className="flex flex-col gap-3">
        {teamChoices.length > 1 && (
          <label className="flex flex-col gap-1.5">
            <span className="font-medium">{t("reportingTemplate")}</span>
            <Select value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              {teamChoices.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </Select>
          </label>
        )}
        {templates.length > 1 && (
          <label className="flex flex-col gap-1.5">
            <span className="font-medium">{t("whichTemplate")}</span>
            <Select
              value={template?.id ?? ""}
              onChange={(e) => {
                const next = templates.find((x) => x.id === e.target.value);
                setTemplateId(e.target.value);
                // Different stats, different fields: start this one's form afresh.
                setCampaign(next?.campaigns[0] ?? "");
                setRaw({});
                setPreviewing(false);
              }}
            >
              {templates.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </Select>
          </label>
        )}
        {loadingTemplate ? null : !template ? (
          <p className="text-muted">{t("noneForTeam")}</p>
        ) : previewing && previewCard ? (
          <StatsMessage stats={previewCard} />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {template.campaigns.length > 0 && (
                <label className="flex flex-col gap-1.5">
                  <span className="font-medium">{t("campaign")}</span>
                  <Select value={campaign} onChange={(e) => setCampaign(e.target.value)}>
                    {template.campaigns.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </Select>
                </label>
              )}
              <label className="flex flex-col gap-1.5">
                <span className="font-medium">{t("reportingDate")}</span>
                <Input
                  type="date"
                  value={reportingDate}
                  min={dateMin}
                  max={dateMax}
                  onChange={(e) => setReportingDate(e.target.value)}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {template.fields.map((f) => (
                <label
                  key={f.key}
                  className={cn(
                    "flex flex-col gap-1.5",
                    f.type === "text" && "sm:col-span-2 lg:col-span-3",
                  )}
                >
                  <span className="font-medium">
                    {f.label}
                    {f.required && " *"}
                  </span>
                  {f.type === "choice" ? (
                    <Select
                      value={raw[f.key] ?? ""}
                      onChange={(e) => setRaw((r) => ({ ...r, [f.key]: e.target.value }))}
                      className={cn(statsInputClass, errorFields.has(f.key) && "border-red")}
                    >
                      <option value=""></option>
                      {(f.options ?? []).map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </Select>
                  ) : f.type === "text" ? (
                    <Input
                      type="text"
                      value={raw[f.key] ?? ""}
                      onChange={(e) => setRaw((r) => ({ ...r, [f.key]: e.target.value }))}
                      className={cn(statsInputClass, errorFields.has(f.key) && "border-red")}
                    />
                  ) : (
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      value={raw[f.key] ?? ""}
                      onChange={(e) => setRaw((r) => ({ ...r, [f.key]: e.target.value }))}
                      className={cn(statsInputClass, errorFields.has(f.key) && "border-red")}
                    />
                  )}
                </label>
              ))}
              {template.calculatedFields.map((c) => (
                <div key={c.key} className="flex flex-col gap-1.5">
                  <span className="font-medium text-muted">{c.label}</span>
                  <div
                    className={cn(
                      statsInputClass,
                      "flex items-center border-line bg-sunken/60 font-semibold tabular-nums",
                    )}
                  >
                    {calculated[c.key] === null || calculated[c.key] === undefined
                      ? t("unavailable")
                      : `${Math.round((calculated[c.key] as number) * 100)}%`}
                  </div>
                </div>
              ))}
            </div>
            {broken && (
              <p
                role="alert"
                className="rounded-xl border border-red/40 bg-red/10 px-3 py-2 text-red"
              >
                {t("errors.ruleViolationField", { field: labelFor(broken.field) })}
              </p>
            )}
          </>
        )}
      </div>
    </StatsModal>
  );
}
