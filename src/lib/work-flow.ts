/**
 * "Our way of working" for a project (owner, 2026-10-30): Goal → Plan → Select tool →
 * Execute → Verify → Deliver. Optional — a project can start without it — and a project
 * can also follow an existing SOP. Stored as projects.flow (JSON), only the filled steps.
 */
import { z } from "zod";

export const FLOW_STAGES = ["goal", "plan", "tool", "execute", "verify", "deliver"] as const;
export type FlowStage = (typeof FLOW_STAGES)[number];
export type WorkFlow = Partial<Record<FlowStage, string>>;

export const MAX_STAGE_TEXT = 2000;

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

export const hasFlow = (flow: WorkFlow) => FLOW_STAGES.some((s) => Boolean(flow[s]));
