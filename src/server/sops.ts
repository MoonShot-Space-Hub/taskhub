import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { CHAT_BUCKET, safeFileName } from "@/lib/chat-files";
import {
  DOC_HTML_MAX_CHARS,
  DOC_IMAGE_MAX_BYTES,
  DOC_IMAGE_TYPES,
  docImageName,
  sanitizeDocHtml,
} from "@/lib/rich-doc";
import {
  SOP_PDF_MAX_BYTES,
  SOP_VISIBILITY_FLOORS,
  canEditSop,
  readSopGroups,
  sopGroupsSchema,
  type SopGroup,
  type SopVisibilityFloor,
} from "@/lib/sops";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";

/** SOP library by department. Writes: zod → canEditSop (AI Automation team + Super Admin) → service-role client. */

export type SopError =
  | "notAllowed"
  | "notFound"
  | "titleRequired"
  | "linkInvalid"
  | "sectionEmpty"
  | "fileTooBig"
  | "fileType"
  | "generic";
export type SopResult = { ok: true; id?: string } | { ok: false; error: SopError };

type Db = ReturnType<typeof createServiceClient>;
const uuid = z.uuid();

/** The AI Automation team (app setting "tools_team", also used by Tools & Credentials and Trainings). */
async function aiTeamId(db: Db): Promise<string | null> {
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", "tools_team")
    .maybeSingle<{ value: unknown }>();
  return typeof data?.value === "string" && uuid.safeParse(data.value).success ? data.value : null;
}

async function loadSop(db: Db, id: string) {
  if (!uuid.safeParse(id).success) return null;
  const { data } = await db
    .from("sops")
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

/** Readable by this signed-in person (RLS) — enough to trust a doc-image request. */
async function readableSop(id: string): Promise<boolean> {
  if (!uuid.safeParse(id).success) return false;
  const { data } = await (
    await createSessionClient()
  )
    .from("sops")
    .select("id")
    .eq("id", id)
    .maybeSingle<{ id: string }>();
  return Boolean(data);
}

const KNOWN_INPUT_ERRORS: SopError[] = ["titleRequired", "linkInvalid", "sectionEmpty"];

export const sopInput = z.object({
  id: uuid.nullable().default(null),
  teamId: uuid.nullable().default(null),
  title: z.string().trim().min(1, "titleRequired").max(200),
  /** The AI & Automation team's own structure — no fixed template. Kept only for a
   * record nothing has re-saved as a document yet; see `docHtml`. */
  sections: sopGroupsSchema.default([]),
  /** The free document editor's content (2026-12-04), sanitized again regardless of
   * what the client sent. */
  docHtml: z
    .string()
    .max(DOC_HTML_MAX_CHARS * 2)
    .default(""),
  link: z
    .string()
    .trim()
    .max(1000)
    .refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "linkInvalid")
    .default(""),
  visibilityFloor: z.enum(SOP_VISIBILITY_FLOORS).nullable().default(null),
});

export async function saveSop(
  actor: CurrentEmployee,
  raw: z.input<typeof sopInput>,
): Promise<SopResult> {
  const parsed = sopInput.safeParse(raw);
  if (!parsed.success) {
    const m = parsed.error.issues[0]?.message as SopError | undefined;
    return { ok: false, error: m && KNOWN_INPUT_ERRORS.includes(m) ? m : "generic" };
  }
  const input = parsed.data;
  const db = createServiceClient(actor.id);
  if (!canEditSop(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  const sections: SopGroup[] = input.sections;
  const row = {
    team_id: input.teamId,
    title: input.title,
    sections,
    doc_html: sanitizeDocHtml(input.docHtml),
    link: input.link,
    visibility_floor: input.visibilityFloor,
  };

  if (input.id) {
    const existing = await loadSop(db, input.id);
    if (!existing || existing.archived_at) return { ok: false, error: "notFound" };
    const { error } = await db
      .from("sops")
      .update({ ...row, version: existing.version + 1, updated_by: actor.id })
      .eq("id", input.id);
    return error ? fail("save SOP", error.message) : { ok: true, id: input.id };
  }
  const { data, error } = await db
    .from("sops")
    .insert({ ...row, created_by: actor.id, updated_by: actor.id })
    .select("id")
    .single<{ id: string }>();
  return error || !data ? fail("add SOP", error?.message) : { ok: true, id: data.id };
}

export async function setSopArchived(
  actor: CurrentEmployee,
  id: string,
  archived: boolean,
): Promise<SopResult> {
  const db = createServiceClient(actor.id);
  const existing = await loadSop(db, id);
  if (!existing) return { ok: false, error: "notFound" };
  if (!canEditSop(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  const { error } = await db
    .from("sops")
    .update({ archived_at: archived ? new Date().toISOString() : null, updated_by: actor.id })
    .eq("id", id);
  return error ? fail("archive SOP", error.message) : { ok: true };
}

/** A one-time upload link for the SOP's PDF. */
export async function prepareSopPdf(
  actor: CurrentEmployee,
  id: string,
  file: { name: string; size: number; mime: string },
): Promise<{ ok: true; path: string; token: string } | { ok: false; error: SopError }> {
  if (file.mime !== "application/pdf") return { ok: false, error: "fileType" };
  if (!(file.size > 0) || file.size > SOP_PDF_MAX_BYTES) return { ok: false, error: "fileTooBig" };
  const db = createServiceClient(actor.id);
  const existing = await loadSop(db, id);
  if (!existing || existing.archived_at) return { ok: false, error: "notFound" };
  if (!canEditSop(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  const path = `sops/${id}/${randomUUID()}-${safeFileName(file.name)}`;
  const { data, error } = await db.storage.from(CHAT_BUCKET).createSignedUploadUrl(path);
  return error || !data
    ? fail("prepare SOP PDF", error?.message)
    : { ok: true, path: data.path, token: data.token };
}

export async function attachSopPdf(
  actor: CurrentEmployee,
  id: string,
  file: { path: string; name: string },
): Promise<SopResult> {
  const db = createServiceClient(actor.id);
  const existing = await loadSop(db, id);
  if (!existing || existing.archived_at) return { ok: false, error: "notFound" };
  if (!canEditSop(actor, await aiTeamId(db))) return { ok: false, error: "notAllowed" };
  const prefix = `sops/${id}/`;
  if (!file.path.startsWith(prefix) || file.path.includes(".."))
    return { ok: false, error: "notAllowed" };
  const objectName = file.path.slice(prefix.length);
  const { data: found } = await db.storage
    .from(CHAT_BUCKET)
    .list(prefix.slice(0, -1), { search: objectName, limit: 1 });
  if (!found?.some((o) => o.name === objectName)) return { ok: false, error: "generic" };
  const { error } = await db
    .from("sops")
    .update({
      pdf_path: file.path,
      pdf_name: file.name.slice(0, 200),
      version: existing.version + 1,
      updated_by: actor.id,
    })
    .eq("id", id);
  return error ? fail("attach SOP PDF", error.message) : { ok: true };
}

/** A one-time upload link for a picture inserted anywhere in the document editor
 * (SOPs never had pictures before — the image's final address is just embedded in
 * `docHtml` itself once the upload finishes, same as Trainings). */
export async function prepareSopDocImage(
  actor: CurrentEmployee,
  id: string,
  file: { name: string; size: number; mime: string },
) {
  if (!(DOC_IMAGE_TYPES as readonly string[]).includes(file.mime))
    return { ok: false as const, error: "fileType" as const };
  if (!(file.size > 0) || file.size > DOC_IMAGE_MAX_BYTES)
    return { ok: false as const, error: "fileTooBig" as const };
  const db = createServiceClient(actor.id);
  const existing = await loadSop(db, id);
  if (!existing || existing.archived_at) return { ok: false as const, error: "notFound" as const };
  if (!canEditSop(actor, await aiTeamId(db)))
    return { ok: false as const, error: "notAllowed" as const };
  const path = `sops/${id}/doc/${docImageName(file.name)}`;
  const { data, error } = await db.storage.from(CHAT_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return fail("prepare SOP doc image", error?.message);
  return { ok: true as const, path: data.path, token: data.token, name: path.split("/").pop()! };
}

const docImageFileName = /^[0-9a-f-]{10,80}\.(jpg|jpeg|png|webp)$/;

/** Serves one doc image to anyone who may read this SOP (session RLS). */
export async function sopDocImagePath(id: string, name: string): Promise<string | null> {
  if (!uuid.safeParse(id).success || !docImageFileName.test(name)) return null;
  if (!(await readableSop(id))) return null;
  return `sops/${id}/doc/${name}`;
}

function fail(what: string, message?: string): { ok: false; error: "generic" } {
  console.error(`Could not ${what}:`, message);
  return { ok: false, error: "generic" };
}

// ---------------------------------------------------------------------------
// Read (session: Row Level Security decides which SOPs a person sees)
// ---------------------------------------------------------------------------

export type Sop = {
  id: string;
  teamId: string | null;
  title: string;
  /** Read only when `docHtml` is empty (a record never opened in the new editor). */
  sections: SopGroup[];
  /** The continuous document editor's content — sanitized HTML, or "" for a record
   * still on the old section/box shape above. */
  docHtml: string;
  link: string;
  pdfName: string | null;
  hasPdf: boolean;
  version: number;
  archived: boolean;
  updatedBy: string | null;
  updatedAt: string;
  visibilityFloor: SopVisibilityFloor | null;
};

export async function loadSops(): Promise<Sop[]> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("sops")
    .select(
      "id, team_id, title, sections, doc_html, link, pdf_path, pdf_name, version, archived_at, updated_by, updated_at, visibility_floor",
    )
    .order("title")
    .limit(2000);
  return (data ?? []).map((s) => ({
    id: s.id as string,
    teamId: s.team_id as string | null,
    title: s.title as string,
    sections: readSopGroups(s.sections),
    docHtml: (s.doc_html as string | null) ?? "",
    link: s.link as string,
    pdfName: s.pdf_name as string | null,
    hasPdf: Boolean(s.pdf_path),
    version: s.version as number,
    archived: Boolean(s.archived_at),
    updatedBy: s.updated_by as string | null,
    updatedAt: s.updated_at as string,
    visibilityFloor: (s.visibility_floor as SopVisibilityFloor | null) ?? null,
  }));
}
