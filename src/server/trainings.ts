import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { CHAT_BUCKET, safeFileName } from "@/lib/chat-files";
import { TRAINING_PDF_MAX_BYTES, canEditTraining } from "@/lib/trainings";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";

/**
 * Trainings (Version 2.20): documents, not meetings — the problem, the steps, a PDF / link.
 * Writes: zod → canEditTraining (AI Automation team + Super Admin) → service-role client.
 */

export type TrainingError =
  | "notAllowed"
  | "notFound"
  | "titleRequired"
  | "linkInvalid"
  | "fileTooBig"
  | "fileType"
  | "generic";
export type TrainingResult = { ok: true; id?: string } | { ok: false; error: TrainingError };

type Db = ReturnType<typeof createServiceClient>;
const uuid = z.uuid();

/** The AI Automation team (app setting "tools_team", also used by Tools & Credentials). */
async function aiTeamId(db: Db): Promise<string | null> {
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", "tools_team")
    .maybeSingle<{ value: unknown }>();
  return typeof data?.value === "string" && uuid.safeParse(data.value).success ? data.value : null;
}

async function loadTraining(db: Db, id: string) {
  if (!uuid.safeParse(id).success) return null;
  const { data } = await db
    .from("trainings")
    .select("id, team_id, version, archived_at")
    .eq("id", id)
    .maybeSingle<{
      id: string;
      team_id: string | null;
      version: number;
      archived_at: string | null;
    }>();
  return data;
}

export const trainingInput = z.object({
  id: uuid.nullable().default(null),
  teamId: uuid.nullable().default(null),
  title: z.string().trim().min(1, "titleRequired").max(200),
  /** What problem this training solves. */
  problem: z.string().trim().max(5000).default(""),
  /** The steps to follow. */
  body: z.string().max(20000).default(""),
  link: z
    .string()
    .trim()
    .max(1000)
    .refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "linkInvalid")
    .default(""),
});

export async function saveTraining(
  actor: CurrentEmployee,
  raw: z.input<typeof trainingInput>,
): Promise<TrainingResult> {
  const parsed = trainingInput.safeParse(raw);
  if (!parsed.success) {
    const m = parsed.error.issues[0]?.message;
    return { ok: false, error: m === "titleRequired" || m === "linkInvalid" ? m : "generic" };
  }
  const input = parsed.data;
  const db = createServiceClient(actor.id);
  if (!canEditTraining(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  const row = {
    team_id: input.teamId,
    title: input.title,
    problem: input.problem,
    body: input.body,
    link: input.link,
  };

  if (input.id) {
    const existing = await loadTraining(db, input.id);
    if (!existing || existing.archived_at) return { ok: false, error: "notFound" };
    const { error } = await db
      .from("trainings")
      .update({ ...row, version: existing.version + 1, updated_by: actor.id })
      .eq("id", input.id);
    return error ? fail("save training", error.message) : { ok: true, id: input.id };
  }
  const { data, error } = await db
    .from("trainings")
    .insert({ ...row, created_by: actor.id, updated_by: actor.id })
    .select("id")
    .single<{ id: string }>();
  return error || !data ? fail("add training", error?.message) : { ok: true, id: data.id };
}

export async function setTrainingArchived(
  actor: CurrentEmployee,
  id: string,
  archived: boolean,
): Promise<TrainingResult> {
  const db = createServiceClient(actor.id);
  const existing = await loadTraining(db, id);
  if (!existing) return { ok: false, error: "notFound" };
  if (!canEditTraining(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  const { error } = await db
    .from("trainings")
    .update({ archived_at: archived ? new Date().toISOString() : null, updated_by: actor.id })
    .eq("id", id);
  return error ? fail("archive training", error.message) : { ok: true };
}

/** A one-time upload link for the training's PDF. */
export async function prepareTrainingPdf(
  actor: CurrentEmployee,
  id: string,
  file: { name: string; size: number; mime: string },
): Promise<{ ok: true; path: string; token: string } | { ok: false; error: TrainingError }> {
  if (file.mime !== "application/pdf") return { ok: false, error: "fileType" };
  if (!(file.size > 0) || file.size > TRAINING_PDF_MAX_BYTES)
    return { ok: false, error: "fileTooBig" };
  const db = createServiceClient(actor.id);
  const existing = await loadTraining(db, id);
  if (!existing || existing.archived_at) return { ok: false, error: "notFound" };
  if (!canEditTraining(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  const path = `trainings/${id}/${randomUUID()}-${safeFileName(file.name)}`;
  const { data, error } = await db.storage.from(CHAT_BUCKET).createSignedUploadUrl(path);
  return error || !data
    ? fail("prepare training PDF", error?.message)
    : { ok: true, path: data.path, token: data.token };
}

export async function attachTrainingPdf(
  actor: CurrentEmployee,
  id: string,
  file: { path: string; name: string },
): Promise<TrainingResult> {
  const db = createServiceClient(actor.id);
  const existing = await loadTraining(db, id);
  if (!existing || existing.archived_at) return { ok: false, error: "notFound" };
  if (!canEditTraining(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  const prefix = `trainings/${id}/`;
  if (!file.path.startsWith(prefix) || file.path.includes(".."))
    return { ok: false, error: "notAllowed" };
  const objectName = file.path.slice(prefix.length);
  const { data: found } = await db.storage
    .from(CHAT_BUCKET)
    .list(prefix.slice(0, -1), { search: objectName, limit: 1 });
  if (!found?.some((o) => o.name === objectName)) return { ok: false, error: "generic" };
  const { error } = await db
    .from("trainings")
    .update({
      pdf_path: file.path,
      pdf_name: file.name.slice(0, 200),
      version: existing.version + 1,
      updated_by: actor.id,
    })
    .eq("id", id);
  return error ? fail("attach training PDF", error.message) : { ok: true };
}

function fail(what: string, message?: string): { ok: false; error: "generic" } {
  console.error(`Could not ${what}:`, message);
  return { ok: false, error: "generic" };
}

// ---------------------------------------------------------------------------
// Read (session: Row Level Security decides which trainings a person sees)
// ---------------------------------------------------------------------------

export type Training = {
  id: string;
  teamId: string | null;
  title: string;
  problem: string;
  body: string;
  link: string;
  pdfName: string | null;
  hasPdf: boolean;
  version: number;
  archived: boolean;
  updatedBy: string | null;
  updatedAt: string;
};

export async function loadTrainings(): Promise<Training[]> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("trainings")
    .select(
      "id, team_id, title, problem, body, link, pdf_path, pdf_name, version, archived_at, updated_by, updated_at",
    )
    .order("title")
    .limit(2000);
  return (data ?? []).map((s) => ({
    id: s.id as string,
    teamId: s.team_id as string | null,
    title: s.title as string,
    problem: s.problem as string,
    body: s.body as string,
    link: s.link as string,
    pdfName: s.pdf_name as string | null,
    hasPdf: Boolean(s.pdf_path),
    version: s.version as number,
    archived: Boolean(s.archived_at),
    updatedBy: s.updated_by as string | null,
    updatedAt: s.updated_at as string,
  }));
}

/** May this person add and change trainings? (For the page; the server checks again.) */
export async function mayEditTrainings(actor: CurrentEmployee): Promise<boolean> {
  return canEditTraining(actor, await aiTeamId(createServiceClient(actor.id)));
}
