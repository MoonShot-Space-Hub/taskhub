/**
 * "Our way of working" for a project (owner, 2026-10-30): Goal → Plan → Select tool →
 * Execute → Verify → Deliver. Optional — a project can start without it — and a project
 * can also follow an existing SOP. Stored as projects.flow (JSON), only the filled steps.
 * The steps and zod-free helpers live in work-flow-stages.ts (browser screens import
 * those directly); everything is re-exported here unchanged.
 */
import { z } from "zod";
import { FLOW_STAGES, MAX_STAGE_TEXT, type WorkFlow } from "./work-flow-stages";

export { FLOW_STAGES, MAX_STAGE_TEXT, hasFlow } from "./work-flow-stages";
export type { FlowStage, WorkFlow } from "./work-flow-stages";

/** Keeps only the six steps, trimmed, without empty ones. */
export function cleanFlow(raw: unknown): WorkFlow {
  const parsed = z.record(z.string(), z.unknown()).safeParse(raw);
  if (!parsed.success) return {};
  const out: WorkFlow = {};
  for (const stage of FLOW_STAGES) {
    const value = parsed.data[stage];
    if (typeof value !== "string") continue;
    const text = value.trim().slice(0, MAX_STAGE_TEXT);
    if (text) out[stage] = text;
  }
  return out;
}
