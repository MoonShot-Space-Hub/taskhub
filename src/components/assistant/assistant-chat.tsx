"use client";

import { Bot, CalendarDays, Plus, Send } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { askAssistantAction } from "@/app/(app)/assistant/actions";
import { createTaskAction } from "@/app/(app)/tasks/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ChatTurn, ProposedTask } from "@/server/assistant";

type Shown = ChatTurn & { proposals?: ProposedTask[]; sources?: string[]; error?: boolean };

/**
 * Task Assistant: ask about your work in plain words (English, Hindi, Marathi,
 * Hinglish). It reads only what you may see, and only suggests tasks — you tap Create.
 * The chat lives on this screen only (not saved); every question is logged as AI use.
 */
export function AssistantChat({ ready }: { ready: boolean }) {
  const t = useTranslations("ai");
  const te = useTranslations("errors");
  const format = useFormatter();
  const [turns, setTurns] = useState<Shown[]>([]);
  const [text, setText] = useState("");
  const [created, setCreated] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns.length, pending]);

  const ask = (question: string) => {
    const q = question.trim();
    if (!q || pending) return;
    const history: Shown[] = [...turns, { role: "user", text: q }];
    setTurns(history);
    setText("");
    startTransition(async () => {
      const result = await askAssistantAction(
        history.filter((x) => !x.error).map(({ role, text: body }) => ({ role, text: body })),
      );
      setTurns((list) => [
        ...list,
        result.ok
          ? {
              role: "assistant",
              text: result.reply || t("noAnswer"),
              proposals: result.proposals,
              sources: result.sources,
            }
          : { role: "assistant", text: t(`errors.${result.error}`), error: true },
      ]);
    });
  };

  const create = (key: string, p: ProposedTask) =>
    startTransition(async () => {
      const result = await createTaskAction({
        title: p.title,
        ownerId: p.ownerId,
        dueDate: p.dueDate,
        priority: p.priority,
      });
      if (result.ok) {
        setCreated((c) => ({ ...c, [key]: result.code ?? "" }));
        toast.success(t("taskCreated", { code: result.code ?? "" }));
      } else toast.error(te(`task.${result.error}`));
    });

  if (!ready) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line bg-surface p-8 text-center">
        <Bot className="size-10 text-muted" aria-hidden />
        <p className="font-semibold">{t("notSetUpTitle")}</p>
        <p className="max-w-md text-muted">{t("notSetUpBody")}</p>
      </div>
    );
  }

  const examples = [t("example1"), t("example2"), t("example3"), t("example4")];

  return (
    <div className="flex flex-col gap-4">
      {turns.length === 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
          <p className="text-muted">{t("intro")}</p>
          <div className="flex flex-wrap gap-2">
            {examples.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => ask(e)}
                className="min-h-11 rounded-full border border-line px-4 text-left text-sm font-semibold hover:bg-sunken"
              >
                {e}
              </button>
            ))}
          </div>
        </div>
      )}

      <ol className="flex flex-col gap-3" aria-live="polite">
        {turns.map((turn, i) => (
          <li
            key={i}
            className={cn(
              "flex max-w-[90%] flex-col gap-2 rounded-2xl px-4 py-3",
              turn.role === "user"
                ? "self-end bg-ink text-ink-foreground"
                : turn.error
                  ? "self-start border border-red/40 bg-red/5"
                  : "self-start border border-line bg-surface",
            )}
          >
            {turn.role === "assistant" && !turn.error && (
              <span className="self-start rounded bg-ink px-1.5 text-[10px] font-bold text-ink-foreground">
                AI
              </span>
            )}
            <p className="[overflow-wrap:anywhere] whitespace-pre-wrap">{turn.text}</p>
            {turn.proposals?.map((p, j) => {
              const key = `${i}-${j}`;
              return (
                <div
                  key={key}
                  className="flex flex-col gap-2 rounded-xl border border-ink/30 bg-ink/5 p-3"
                >
                  <p className="text-xs font-bold tracking-wide text-ink uppercase">
                    {t("suggestedTask")}
                  </p>
                  <p className="font-semibold">{p.title}</p>
                  <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted">
                    <span>{p.ownerName}</span>
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="size-4" aria-hidden />
                      {format.dateTime(new Date(`${p.dueDate}T00:00:00+05:30`), {
                        day: "numeric",
                        month: "short",
                        weekday: "short",
                      })}
                    </span>
                    {p.priority === "high" && (
                      <span className="font-semibold text-red">{t("high")}</span>
                    )}
                  </p>
                  {created[key] !== undefined ? (
                    <p className="text-sm font-semibold text-green">
                      {t("taskCreated", { code: created[key] })}
                    </p>
                  ) : (
                    <Button
                      size="sm"
                      disabled={pending}
                      onClick={() => create(key, p)}
                      className="self-start"
                    >
                      <Plus /> {t("create")}
                    </Button>
                  )}
                </div>
              );
            })}
            {turn.sources && turn.sources.length > 0 && (
              <p className="text-xs text-muted">
                {t("sources", { codes: turn.sources.slice(0, 12).join(", ") })}
              </p>
            )}
          </li>
        ))}
        {pending && (
          <li className="self-start rounded-2xl border border-line bg-surface px-4 py-3 text-muted">
            {t("thinking")}
          </li>
        )}
      </ol>
      <div ref={end} />

      <form
        className="sticky bottom-[calc(6rem+env(safe-area-inset-bottom))] flex items-end gap-2 rounded-2xl border border-line bg-surface p-2 shadow-lg lg:bottom-4"
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
      >
        <textarea
          value={text}
          rows={1}
          maxLength={2000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              ask(text);
            }
          }}
          placeholder={t("placeholder")}
          aria-label={t("placeholder")}
          className="max-h-40 min-h-11 flex-1 resize-none bg-transparent px-2 py-2.5 outline-none"
        />
        <Button type="submit" size="icon" disabled={pending || !text.trim()} aria-label={t("send")}>
          <Send />
        </Button>
      </form>
      <p className="text-center text-xs text-muted">{t("footer")}</p>
    </div>
  );
}
