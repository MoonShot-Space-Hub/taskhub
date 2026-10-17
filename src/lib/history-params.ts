/** Reads History choices from a web address (?period=…&from=…&to=…&scope=…&kinds=…). */
import { isPeriod, periodRange, type Period } from "./periods.ts";

export const KINDS = ["tasks", "routine", "meetings", "reminders"] as const;
export type Kind = (typeof KINDS)[number];

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function readHistoryParams<S extends string>(
  params: Params,
  allowedScopes: readonly S[],
  today?: string,
) {
  const period: Period = isPeriod(one(params.period))
    ? (one(params.period) as Period)
    : "last_week";
  const range = periodRange(period, today, { from: one(params.from), to: one(params.to) });
  const scopeWanted = one(params.scope) as S;
  const scope = allowedScopes.includes(scopeWanted) ? scopeWanted : allowedScopes[0]!;
  const kindsWanted = one(params.kinds)
    .split(",")
    .filter((k): k is Kind => (KINDS as readonly string[]).includes(k));
  const kinds = kindsWanted.length ? kindsWanted : [...KINDS];
  return { period, range, scope, kinds };
}

export function historyQuery(choice: {
  period: Period;
  range: { from: string; to: string };
  scope: string;
  kinds?: readonly string[];
}) {
  const q = new URLSearchParams({ period: choice.period, scope: choice.scope });
  if (choice.period === "custom") {
    q.set("from", choice.range.from);
    q.set("to", choice.range.to);
  }
  if (choice.kinds) q.set("kinds", choice.kinds.join(","));
  return q.toString();
}
