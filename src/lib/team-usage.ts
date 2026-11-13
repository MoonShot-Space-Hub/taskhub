import { addDays, istDate } from "./dates";

/**
 * Team usage status (Version 2.16): from the last time the app was used (last_seen_at)
 * and whether the person ever signed in.
 */
export const USAGE_FILTERS = ["all", "inactive", "never", "noApp", "noAlerts"] as const;
export type UsageFilter = (typeof USAGE_FILTERS)[number];
export type UsageStatus = "today" | "week" | "inactive" | "never";

export function usageStatus(
  row: { lastSeenAt: string | null; lastSignInAt: string | null },
  now: Date = new Date(),
): UsageStatus {
  if (!row.lastSeenAt && !row.lastSignInAt) return "never";
  const seen = row.lastSeenAt ?? row.lastSignInAt!;
  const day = istDate(new Date(seen));
  const today = istDate(now);
  if (day === today) return "today";
  if (day > addDays(today, -7)) return "week";
  return "inactive";
}

export function matchesUsage(
  row: {
    lastSeenAt: string | null;
    lastSignInAt: string | null;
    appInstalledAt: string | null;
    alertDevices: number;
  },
  filter: UsageFilter,
  now: Date = new Date(),
): boolean {
  const status = usageStatus(row, now);
  switch (filter) {
    case "inactive":
      return status === "inactive" || status === "never";
    case "never":
      return status === "never";
    case "noApp":
      return !row.appInstalledAt;
    case "noAlerts":
      return row.alertDevices === 0;
    default:
      return true;
  }
}
