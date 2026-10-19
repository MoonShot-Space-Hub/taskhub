import { addDays } from "./dates";

/**
 * Renewal reminders (India time): the day before at 11:00 ("1d"), the day before at
 * 18:00 ("eve") and on the renewal day at 11:00 ("day"). Returns the stages that are
 * due and not yet sent for this renewal date; only the last one should be sent (a date
 * set late in the day must not send two reminders at once), all of them get marked.
 */
export type RenewalStage = "1d" | "eve" | "day";

export function dueRenewalStages(
  renewalDate: string,
  today: string,
  hour: number,
  sentFor: Record<RenewalStage, string | null>,
): RenewalStage[] {
  if (hour < 11) return [];
  const stages: RenewalStage[] =
    renewalDate === today
      ? ["day"]
      : renewalDate === addDays(today, 1)
        ? hour >= 18
          ? ["1d", "eve"]
          : ["1d"]
        : [];
  return stages.filter((s) => sentFor[s] !== renewalDate);
}
