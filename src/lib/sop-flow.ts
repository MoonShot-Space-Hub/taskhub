/**
 * The company's way of working (owner, 2026-10-30): every SOP follows
 * Goal → Plan → Select tool → Execute → Verify → Deliver.
 * The stages are saved inside the SOP text as headed sections ("## Goal"), so older SOPs
 * written as plain text keep working and no database change is needed.
 */

export const SOP_STAGES = ["goal", "plan", "tool", "execute", "verify", "deliver"] as const;
export type SopStage = (typeof SOP_STAGES)[number];

/** The heading written in the SOP text for each stage (fixed, English). */
const HEADINGS: Record<SopStage, string> = {
  goal: "Goal",
  plan: "Plan",
  tool: "Select tool",
  execute: "Execute",
  verify: "Verify",
  deliver: "Deliver",
};

export type SopFlow = { notes: string; stages: Record<SopStage, string> };

export const emptyFlow = (): SopFlow => ({
  notes: "",
  stages: { goal: "", plan: "", tool: "", execute: "", verify: "", deliver: "" },
});

/** Stages → SOP text. Notes (if any) come first, without a heading. */
export function composeSopBody(flow: SopFlow): string {
  const parts: string[] = [];
  if (flow.notes.trim()) parts.push(flow.notes.trim());
  for (const stage of SOP_STAGES) {
    const text = flow.stages[stage].trim();
    if (text) parts.push(`## ${HEADINGS[stage]}\n${text}`);
  }
  return parts.join("\n\n");
}

/**
 * SOP text → stages. Null when the text has no stage headings (an older, plain SOP):
 * show it as it is.
 */
export function parseSopBody(body: string): SopFlow | null {
  const byHeading = new Map(SOP_STAGES.map((s) => [HEADINGS[s].toLowerCase(), s]));
  const flow = emptyFlow();
  let current: SopStage | "notes" = "notes";
  let found = false;
  const lines: Record<SopStage | "notes", string[]> = {
    notes: [],
    goal: [],
    plan: [],
    tool: [],
    execute: [],
    verify: [],
    deliver: [],
  };
  for (const line of body.split(/\r?\n/)) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    const stage = heading ? byHeading.get(heading[1]!.toLowerCase()) : undefined;
    if (stage) {
      current = stage;
      found = true;
    } else {
      lines[current].push(line);
    }
  }
  if (!found) return null;
  flow.notes = lines.notes.join("\n").trim();
  for (const stage of SOP_STAGES) flow.stages[stage] = lines[stage].join("\n").trim();
  return flow;
}
