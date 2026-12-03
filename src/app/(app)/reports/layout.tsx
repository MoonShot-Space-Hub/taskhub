import { notFound } from "next/navigation";

/**
 * AI Reports is off everywhere, Founder and Super Admin included (owner, Version
 * 2.54: "AI reports... Gone everywhere, Founder and Super Admin included") — but
 * unlike Assistant, this route itself was never actually closed, so it stayed fully
 * reachable and able to generate a real, billed report for the 3 accounts that pass
 * `hasAiByLevel()` unconditionally (found by the production audit, PERM-001/AP-001).
 * Mirrors assistant/layout.tsx exactly. `createAiReport()` (src/server/ai-reports.ts)
 * is also hard-disabled as a second, independent guard — remove both once there's a
 * reason to turn this feature back on.
 */
export default function ReportsLayout() {
  notFound();
}
