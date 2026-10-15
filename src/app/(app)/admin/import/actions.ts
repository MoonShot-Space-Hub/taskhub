"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentEmployee } from "@/lib/session";
import { MAX_CSV_BYTES, planImportFor, runImportFor, type PlanProblem } from "@/server/team-import";

const csvInput = z.string().max(MAX_CSV_BYTES);

export type PreviewRow = {
  line: number;
  name: string;
  email: string;
  accessLevel: string;
  makeLead: boolean;
  action: "add" | "update";
  changes: string[];
};

export type PreviewResult =
  | {
      ok: true;
      rows: PreviewRow[];
      unchanged: number;
      problems: PlanProblem[];
      warnings: { line: number; message: string }[];
    }
  | { ok: false; error: "fileTooBig" | "notAllowed" | "generic" };

export async function previewImportAction(csv: string): Promise<PreviewResult> {
  const parsed = csvInput.safeParse(csv);
  if (!parsed.success) return { ok: false, error: "fileTooBig" };
  // Outside try: if the session ended, this redirects to sign-in.
  const actor = await getCurrentEmployee();
  try {
    const { plan, problems } = await planImportFor(actor, parsed.data);
    return {
      ok: true,
      rows: plan.people
        .filter((p) => p.action !== "unchanged")
        .map((p) => ({
          line: p.line,
          name: p.name,
          email: p.email,
          accessLevel: p.accessLevel,
          makeLead: p.makeLead,
          action: p.action as "add" | "update",
          changes: p.changes,
        })),
      unchanged: plan.people.filter((p) => p.action === "unchanged").length,
      problems,
      warnings: plan.warnings,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error && error.message === "notAllowed" ? "notAllowed" : "generic",
    };
  }
}

export type RunResult =
  | { ok: true; added: number; updated: number; failed: { line: number; message: string }[] }
  | { ok: false; error: "fileTooBig" | "notAllowed" | "generic" };

export async function runImportAction(csv: string): Promise<RunResult> {
  const parsed = csvInput.safeParse(csv);
  if (!parsed.success) return { ok: false, error: "fileTooBig" };
  const actor = await getCurrentEmployee();
  try {
    const result = await runImportFor(actor, parsed.data);
    if (!result.ok) return { ok: false, error: "notAllowed" };
    revalidatePath("/", "layout");
    return { ok: true, added: result.added, updated: result.updated, failed: result.failed };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error && error.message === "notAllowed" ? "notAllowed" : "generic",
    };
  }
}
