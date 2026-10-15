import "server-only";
import { canEditPerson, canManagePeople, canSetLevel, grantableLevels } from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { applyImport, loadImportContext } from "@/lib/team-import/apply";
import { planImport, type ImportPlan } from "@/lib/team-import/plan";

export const MAX_CSV_BYTES = 1_000_000;

export type PlanProblem =
  | { line: number; kind: "file"; message: string }
  | { line: number; kind: "level"; level: string }
  | { line: number; kind: "person"; name: string };

/**
 * Plans an import AS this admin: the plan from the file, plus a problem for every row
 * the admin is not allowed to make (e.g. giving MANAGER, or changing a founder).
 */
export async function planImportFor(actor: CurrentEmployee, csv: string) {
  if (!canManagePeople(actor)) throw new Error("notAllowed");
  const db = createServiceClient(actor.id);
  const context = await loadImportContext(db);
  const plan = planImport(csv, context);

  const problems: PlanProblem[] = plan.errors.map((e) => ({ ...e, kind: "file" as const }));
  for (const p of plan.people) {
    if (p.action === "unchanged") continue;
    const existing = context.existing.find((e) => e.id === p.existingId);
    if (!existing) {
      if (!grantableLevels(actor).includes(p.accessLevel)) {
        problems.push({ line: p.line, kind: "level", level: p.accessLevel });
      }
    } else if (!canEditPerson(actor, existing)) {
      problems.push({ line: p.line, kind: "person", name: existing.name });
    } else if (
      existing.accessLevel !== p.accessLevel &&
      !canSetLevel(actor, existing, p.accessLevel)
    ) {
      problems.push({ line: p.line, kind: "level", level: p.accessLevel });
    }
  }
  problems.sort((a, b) => a.line - b.line);
  return { plan, problems, context };
}

/** Re-plans on the server (the browser's preview is never trusted), then writes. */
export async function runImportFor(actor: CurrentEmployee, csv: string) {
  const { plan, problems, context } = await planImportFor(actor, csv);
  if (problems.length > 0) return { ok: false as const, problems };
  const result = await applyImport(
    createServiceClient(actor.id),
    plan as ImportPlan,
    context.existing,
  );
  return { ok: true as const, ...result };
}
