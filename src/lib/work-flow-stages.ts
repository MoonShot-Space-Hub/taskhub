/**
 * The six "Our way of working" steps and small helpers, kept free of zod so the
 * Projects screens don't download the validation library (`cleanFlow`, which
 * validates, stays in work-flow.ts and re-exports everything here).
 */
export const FLOW_STAGES = ["goal", "plan", "tool", "execute", "verify", "deliver"] as const;
export type FlowStage = (typeof FLOW_STAGES)[number];
export type WorkFlow = Partial<Record<FlowStage, string>>;

export const MAX_STAGE_TEXT = 2000;

export const hasFlow = (flow: WorkFlow) => FLOW_STAGES.some((s) => Boolean(flow[s]));
