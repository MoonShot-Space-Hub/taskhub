"use client";

import { Check, Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/utils";

type Step = { id: string; body: string; done: boolean };

/** Small checklist inside a task: tick steps as you go. */
export function TaskSteps({
  steps,
  canEdit,
  pending,
  onAdd,
  onToggle,
  onRemove,
}: {
  steps: Step[];
  canEdit: boolean;
  pending: boolean;
  onAdd: (body: string) => void;
  onToggle: (id: string, done: boolean) => void;
  onRemove: (id: string) => void;
}) {
  const t = useTranslations("taskSheet");
  const [text, setText] = useState("");
  if (steps.length === 0 && !canEdit) return null;
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <section>
      <h3 className="mb-2 flex items-baseline justify-between gap-2 font-semibold">
        {t("steps")}
        {steps.length > 0 && (
          <span className="text-sm font-normal text-muted">
            {t("stepsDone", { done: doneCount, total: steps.length })}
          </span>
        )}
      </h3>
      {steps.length > 0 && (
        <div
          className="mb-2 h-1.5 overflow-hidden rounded-full bg-sunken"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={doneCount}
          aria-label={t("steps")}
        >
          <div
            className="h-full rounded-full bg-green transition-[width]"
            style={{ width: `${(doneCount / steps.length) * 100}%` }}
          />
        </div>
      )}
      <ul className="flex flex-col">
        {steps.map((s) => (
          <li key={s.id} className="flex items-center gap-1">
            <button
              type="button"
              role="checkbox"
              aria-checked={s.done}
              disabled={!canEdit || pending}
              onClick={() => onToggle(s.id, !s.done)}
              className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg px-1 text-left hover:bg-sunken disabled:cursor-default disabled:hover:bg-transparent"
            >
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-md border-2",
                  s.done ? "border-green bg-green text-white" : "border-line",
                )}
                aria-hidden
              >
                {s.done && <Check className="size-4" strokeWidth={3} />}
              </span>
              <span className={cn("break-words", s.done && "text-muted line-through")}>
                {s.body}
              </span>
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => onRemove(s.id)}
                disabled={pending}
                className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken"
                aria-label={t("removeStep", { step: s.body })}
              >
                <X className="size-4" aria-hidden />
              </button>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            onAdd(text);
            setText("");
          }}
        >
          <Input
            value={text}
            maxLength={300}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("addStepPlaceholder")}
            aria-label={t("addStep")}
          />
          <Button
            type="submit"
            variant="secondary"
            size="icon"
            disabled={pending || !text.trim()}
            aria-label={t("addStep")}
          >
            <Plus />
          </Button>
        </form>
      )}
    </section>
  );
}
