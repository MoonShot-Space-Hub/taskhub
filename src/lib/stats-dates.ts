/**
 * Zod-free stats date helpers used by Home and the stats screens in the browser, so
 * they don't download the validation library. stats.ts re-exports everything here.
 */

/** "10 Dec" for a "2026-12-10" India date — the same on the server and in the browser. */
export function statsDayLabel(date: string): string {
  return new Date(`${date}T00:00:00+05:30`).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
  });
}

/** Days before this were reported before approvals existed: they count as approved, so
 * nothing already shared disappears from anyone's view (owner, 2026-12-12). */
export const STATS_APPROVAL_FROM = "2026-12-12";
