"use client";

import { Delete, Plus, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/utils";

/** The pieces of a formula: names, numbers, signs and brackets. */
export function formulaTokens(formula: string): string[] {
  return formula.match(/[A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?|[-+*/()]/g) ?? [];
}

const SIGN_SHOWN: Record<string, string> = { "*": "×", "/": "÷", "-": "−", "+": "+" };

/**
 * A formula built by tapping, for people who don't write formulas (owner, 2026-12-18,
 * Ads team): the column names they typed are the buttons, and the formula reads back in
 * those names ("Amount Spent ÷ Leads"). The stored formula is the same text the safe
 * parser in src/lib/stats-formula.ts already reads ("amount_spent / leads").
 */
export function FormulaMaker({
  formula,
  usable,
  formulaKeys = [],
  problem,
  onChange,
}: {
  formula: string;
  /** Columns this formula may use, in order: what people type, then worked-out ones above. */
  usable: { key: string; label: string }[];
  /** Which of `usable` are formulas made above (shown as their own group of buttons,
   *  so a hidden helper formula can be picked up again). */
  formulaKeys?: string[];
  /** null = fine; otherwise what's wrong, in plain words. */
  problem: string | null;
  onChange: (formula: string) => void;
}) {
  const t = useTranslations("stats");
  const [number, setNumber] = useState("");
  const tokens = formulaTokens(formula);
  const labelOf = (key: string) => usable.find((u) => u.key === key)?.label ?? key;
  const add = (token: string) => onChange([...tokens, token].join(" "));

  return (
    <div className="flex flex-col gap-2">
      <div
        aria-live="polite"
        className={cn(
          "flex min-h-12 flex-wrap items-center gap-1.5 rounded-xl border bg-surface px-3 py-2",
          problem ? "border-red" : "border-line",
        )}
      >
        {tokens.length === 0 ? (
          <span className="text-sm text-muted">{t("formulaEmpty")}</span>
        ) : (
          tokens.map((tok, i) =>
            /^[A-Za-z_]/.test(tok) ? (
              <span
                key={i}
                className="rounded-lg bg-ink/10 px-2 py-0.5 text-sm font-semibold text-ink"
              >
                {labelOf(tok)}
              </span>
            ) : (
              <span key={i} className="px-0.5 text-lg font-semibold">
                {SIGN_SHOWN[tok] ?? tok}
              </span>
            ),
          )
        )}
        {tokens.length > 0 && (
          <span className="ml-auto flex gap-1">
            <button
              type="button"
              onClick={() => onChange(tokens.slice(0, -1).join(" "))}
              className="flex min-h-9 items-center gap-1 rounded-lg px-2 text-sm text-muted hover:bg-sunken"
            >
              <Delete className="size-4" aria-hidden /> {t("formulaUndo")}
            </button>
            <button
              type="button"
              onClick={() => onChange("")}
              className="flex min-h-9 items-center gap-1 rounded-lg px-2 text-sm text-muted hover:bg-sunken"
            >
              <RotateCcw className="size-4" aria-hidden /> {t("formulaClear")}
            </button>
          </span>
        )}
      </div>
      <p className={cn("text-sm", problem ? "text-red" : "text-muted")}>
        {problem ?? (tokens.length > 0 ? t("formulaOk") : "")}
      </p>

      {(
        [
          ["formulaUses", usable.filter((u) => !formulaKeys.includes(u.key)), false],
          ["formulaYours", usable.filter((u) => formulaKeys.includes(u.key)), true],
        ] as const
      ).map(
        ([title, list, mine]) =>
          list.length > 0 && (
            <div key={title} className="flex flex-col gap-1.5">
              <p className="text-xs font-semibold tracking-wide text-muted uppercase">{t(title)}</p>
              <div className="flex flex-wrap gap-1.5">
                {list.map((u) => (
                  <button
                    key={u.key}
                    type="button"
                    onClick={() => add(u.key)}
                    className={cn(
                      "min-h-10 rounded-full border px-3 text-sm font-semibold hover:bg-ink/10",
                      mine
                        ? "border-dashed border-green/50 bg-green/5 text-green"
                        : "border-ink/30 bg-ink/5 text-ink",
                    )}
                  >
                    {mine && "ƒ "}
                    {u.label}
                  </button>
                ))}
              </div>
            </div>
          ),
      )}

      <p className="text-xs font-semibold tracking-wide text-muted uppercase">
        {t("formulaSigns")}
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            ["+", "opPlus"],
            ["-", "opMinus"],
            ["*", "opTimes"],
            ["/", "opDivide"],
          ] as const
        ).map(([op, label]) => (
          <button
            key={op}
            type="button"
            onClick={() => add(op)}
            className="min-h-10 rounded-full border border-line bg-surface px-3 text-sm font-semibold hover:bg-sunken"
          >
            {t(label)}
          </button>
        ))}
        {["(", ")"].map((b) => (
          <button
            key={b}
            type="button"
            onClick={() => add(b)}
            className="min-h-10 min-w-10 rounded-full border border-line bg-surface px-3 text-sm font-semibold hover:bg-sunken"
          >
            {b}
          </button>
        ))}
        <span className="flex items-center gap-1">
          <Input
            type="number"
            inputMode="decimal"
            min={0}
            value={number}
            aria-label={t("formulaNumber")}
            placeholder={t("formulaNumber")}
            onChange={(e) => setNumber(e.target.value)}
            className="w-36"
          />
          <button
            type="button"
            disabled={!/^\d+(\.\d+)?$/.test(number)}
            onClick={() => {
              add(number);
              setNumber("");
            }}
            className="flex min-h-10 items-center gap-1 rounded-full border border-line bg-surface px-3 text-sm font-semibold hover:bg-sunken disabled:opacity-40"
          >
            <Plus className="size-4" aria-hidden /> {t("formulaAddNumber")}
          </button>
        </span>
      </div>
    </div>
  );
}
