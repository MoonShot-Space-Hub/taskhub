import "server-only";
import { z } from "zod";
import { canEditDoc, canReadDoc } from "@/lib/docs";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";

/**
 * Docs (Version 1.6). Reads through the person's session (RLS: can_read_doc_for). Writes:
 * zod → canEditDoc → service-role client naming the actor. Every save becomes a version
 * (database trigger); pages are archived, never deleted.
 */

export type DocError = "notAllowed" | "notFound" | "titleRequired" | "changedMeanwhile" | "generic";
export type DocResult = { ok: true; id?: string } | { ok: false; error: DocError };

const uuid = z.uuid();

export type DocSummary = {
  id: string;
  teamId: string | null;
  title: string;
  pinned: boolean;
  version: number;
  updatedAt: string;
  updatedBy: string | null;
  archived: boolean;
};

export type Doc = DocSummary & { body: string; createdBy: string };

const SUMMARY =
  "id, team_id, title, pinned, version, updated_at, updated_by, created_by, archived_at";

type Row = {
  id: string;
  team_id: string | null;
  title: string;
  pinned: boolean;
  version: number;
  updated_at: string;
  updated_by: string | null;
  created_by: string;
  archived_at: string | null;
  body?: string;
};

const toSummary = (r: Row): DocSummary => ({
  id: r.id,
  teamId: r.team_id,
  title: r.title,
  pinned: r.pinned,
  version: r.version,
  updatedAt: r.updated_at,
  updatedBy: r.updated_by,
  archived: r.archived_at !== null,
});

/** Every page this person may read (archived ones too, for the "Archived" list). */
export async function loadDocs(): Promise<DocSummary[]> {
  const supabase = await createSessionClient();
  const { data, error } = await supabase
    .from("docs")
    .select(SUMMARY)
    .order("pinned", { ascending: false })
    .order("updated_at", { ascending: false })
    .limit(1000);
  if (error) {
    console.error("Could not load docs:", error.message);
    return [];
  }
  return (data as Row[]).map(toSummary);
}

export async function loadDoc(id: string): Promise<{
  doc: Doc;
  versions: { version: number; title: string; editedBy: string | null; createdAt: string }[];
  comments: { id: string; authorId: string; body: string; createdAt: string }[];
} | null> {
  if (!uuid.safeParse(id).success) return null;
  const supabase = await createSessionClient();
  const [doc, versions, comments] = await Promise.all([
    supabase.from("docs").select(`${SUMMARY}, body`).eq("id", id).maybeSingle<Row>(),
    supabase
      .from("doc_versions")
      .select("version, title, edited_by, created_at")
      .eq("doc_id", id)
      .order("version", { ascending: false })
      .limit(100),
    supabase
      .from("doc_comments")
      .select("id, author_id, body, created_at")
      .eq("doc_id", id)
      .order("created_at"),
  ]);
  if (!doc.data) return null;
  return {
    doc: { ...toSummary(doc.data), body: doc.data.body ?? "", createdBy: doc.data.created_by },
    versions: (versions.data ?? []).map((v) => ({
      version: v.version as number,
      title: v.title as string,
      editedBy: v.edited_by as string | null,
      createdAt: v.created_at as string,
    })),
    comments: (comments.data ?? []).map((c) => ({
      id: c.id as string,
      authorId: c.author_id as string,
      body: c.body as string,
      createdAt: c.created_at as string,
    })),
  };
}

/** One old version's text (to look at or bring back). */
export async function loadDocVersion(id: string, version: number) {
  if (!uuid.safeParse(id).success || !Number.isInteger(version)) return null;
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("doc_versions")
    .select("version, title, body, edited_by, created_at")
    .eq("doc_id", id)
    .eq("version", version)
    .maybeSingle();
  return data
    ? {
        version: data.version as number,
        title: data.title as string,
        body: data.body as string,
        editedBy: data.edited_by as string | null,
        createdAt: data.created_at as string,
      }
    : null;
}

type Db = ReturnType<typeof createServiceClient>;

async function docFacts(db: Db, id: string) {
  const { data } = await db
    .from("docs")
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

export const docInput = z.object({
  id: uuid.nullable().default(null),
  teamId: uuid.nullable().default(null),
  title: z.string().trim().min(1, "titleRequired").max(200),
  body: z.string().max(100_000).default(""),
  /** The version the person started editing (another save meanwhile → refused). */
  baseVersion: z.number().int().nullable().default(null),
});

export async function saveDoc(
  actor: CurrentEmployee,
  raw: z.input<typeof docInput>,
): Promise<DocResult> {
  const parsed = docInput.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message === "titleRequired" ? "titleRequired" : "generic",
    };
  }
  const input = parsed.data;
  const db = createServiceClient(actor.id);

  if (!input.id) {
    if (!canEditDoc(actor, input.teamId)) return { ok: false, error: "notAllowed" };
    const { data, error } = await db
      .from("docs")
      .insert({
        team_id: input.teamId,
        title: input.title,
        body: input.body,
        created_by: actor.id,
        updated_by: actor.id,
      })
      .select("id")
      .single<{ id: string }>();
    if (error || !data) {
      console.error("Could not add doc:", error?.message);
      return { ok: false, error: "generic" };
    }
    return { ok: true, id: data.id };
  }

  const doc = await docFacts(db, input.id);
  if (!doc || doc.archived_at) return { ok: false, error: "notFound" };
  if (!canEditDoc(actor, doc.team_id)) return { ok: false, error: "notAllowed" };
  if (input.baseVersion !== null && input.baseVersion !== doc.version) {
    return { ok: false, error: "changedMeanwhile" };
  }
  // Only save when the version did not move since it was read (two people at once).
  const { data, error } = await db
    .from("docs")
    .update({
      title: input.title,
      body: input.body,
      version: doc.version + 1,
      updated_by: actor.id,
    })
    .eq("id", doc.id)
    .eq("version", doc.version)
    .select("id");
  if (error) {
    console.error("Could not save doc:", error.message);
    return { ok: false, error: "generic" };
  }
  return data?.length ? { ok: true, id: doc.id } : { ok: false, error: "changedMeanwhile" };
}

/** Archive a page, bring it back, or pin it to the top. */
export async function setDocFlags(
  actor: CurrentEmployee,
  id: string,
  flags: { archived?: boolean; pinned?: boolean },
): Promise<DocResult> {
  if (!uuid.safeParse(id).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const doc = await docFacts(db, id);
  if (!doc) return { ok: false, error: "notFound" };
  if (!canEditDoc(actor, doc.team_id)) return { ok: false, error: "notAllowed" };
  const changes: Record<string, unknown> = {};
  if (flags.archived !== undefined)
    changes.archived_at = flags.archived ? new Date().toISOString() : null;
  if (flags.pinned !== undefined) changes.pinned = flags.pinned;
  const { error } = await db.from("docs").update(changes).eq("id", id);
  return error ? { ok: false, error: "generic" } : { ok: true };
}

export async function addDocComment(
  actor: CurrentEmployee,
  id: string,
  body: string,
): Promise<DocResult> {
  const text = body.trim().slice(0, 5000);
  if (!text || !uuid.safeParse(id).success) return { ok: false, error: "generic" };
  const db = createServiceClient(actor.id);
  const doc = await docFacts(db, id);
  if (!doc || doc.archived_at) return { ok: false, error: "notFound" };
  if (!canReadDoc(actor, doc.team_id)) return { ok: false, error: "notAllowed" };
  const { error } = await db
    .from("doc_comments")
    .insert({ doc_id: id, author_id: actor.id, body: text });
  return error ? { ok: false, error: "generic" } : { ok: true };
}
