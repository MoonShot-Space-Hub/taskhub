import sanitizeHtml from "sanitize-html";
import type { SopGroup } from "./sops";
import type { TrainingSection } from "./trainings";

/**
 * SOPs and Trainings (owner, 2026-12-04): "don't keep instructions... one continuous
 * rich-text document editor" — replacing the section/box authoring UI with one
 * Tiptap-based document per Training/SOP, stored as sanitized HTML in a new
 * `doc_html` column (migration 7400). The old `steps`/`sections` JSON columns are
 * untouched and still read: a record written before this change has `docHtml` null,
 * so it's shown (and, on first edit, loaded into the new editor) via the adapter
 * below — nothing is migrated or deleted. Shared by both modules so the one
 * allowlist, and the one legacy-to-HTML conversion shape, can't drift apart.
 */

export const DOC_HTML_MAX_CHARS = 200_000;
export const DOC_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const DOC_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

const ALLOWED_TAGS = ["p", "br", "h1", "h2", "strong", "em", "u", "ul", "ol", "li", "a", "img"];

/** A freshly uploaded document picture (this editor, 2026-12-04). */
const DOC_IMG_SRC = /^\/api\/(trainings|sops)\/[^/]+\/doc-images\//;
/** A training's old per-box picture, kept reachable when `trainingSectionsToHtml` seeds
 * the new editor from a legacy record — without this, saving that seed content once
 * would silently drop every picture a record already had. */
const LEGACY_STEP_IMG_SRC = /^\/api\/trainings\/[^/]+\/steps\/\d+\/\d+(\?.*)?$/;

/**
 * The only place that decides what a saved document may contain — called on every
 * save (server, the only place that matters for security) and again right before
 * render (cheap insurance against a row written a different way). Strips scripts,
 * inline styles, classes, event handlers and any tag/scheme outside the small set
 * the editor itself can produce, so stored content can never carry an XSS payload
 * even if it didn't come through the editor's own schema.
 */
export function sanitizeDocHtml(html: string): string {
  if (!html) return "";
  return sanitizeHtml(html.slice(0, DOC_HTML_MAX_CHARS * 2), {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: { a: ["href", "target", "rel"], img: ["src", "alt"] },
    allowedSchemesByTag: { a: ["http", "https"], img: ["http", "https"] },
    transformTags: {
      a: sanitizeHtml.simpleTransform("a", { target: "_blank", rel: "noopener noreferrer" }),
    },
    // Images only ever point at this app's own serving routes (relative, schemeless)
    // or nowhere at all — never a data: URI (the whole point of uploading first) and
    // never another site's URL slipped in by hand.
    exclusiveFilter: (frame) =>
      frame.tag === "img" &&
      !(
        DOC_IMG_SRC.test(frame.attribs.src ?? "") ||
        LEGACY_STEP_IMG_SRC.test(frame.attribs.src ?? "")
      ),
  })
    .trim()
    .slice(0, DOC_HTML_MAX_CHARS);
}

/** A plain http(s) link, same rule the old link field already used. */
export function isValidDocLink(link: string): boolean {
  return link === "" || /^https?:\/\/\S+$/i.test(link);
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** One box's free text, line breaks kept, as inline HTML (never a top-level tag). */
function textToInline(text: string): string {
  return esc(text).replace(/\r?\n/g, "<br>");
}

/**
 * A Training's old free sections-of-boxes (heading + text + optional picture) turned
 * into one continuous document, in their original order — the box that used to open
 * a numbered "Step 1 / Box 1" card becomes a heading (when it had one) followed by a
 * paragraph and, if it had a picture, an image right after it. Only used to seed the
 * new editor the first time someone opens an old record for editing; the original
 * `steps` column is never touched by this function.
 */
export function trainingSectionsToHtml(
  sections: TrainingSection[],
  imageUrl: (sectionIndex: number, index: number) => string,
): string {
  const parts: string[] = [];
  sections.forEach((group, si) => {
    group.forEach((box, bi) => {
      if (box.heading.trim()) parts.push(`<h2>${esc(box.heading.trim())}</h2>`);
      if (box.text.trim()) parts.push(`<p>${textToInline(box.text.trim())}</p>`);
      if (box.image) parts.push(`<img src="${imageUrl(si, bi)}" alt="">`);
    });
  });
  return parts.join("");
}

/** Same idea for an SOP's old sections (heading + text, no pictures). */
export function sopGroupsToHtml(groups: SopGroup[]): string {
  const parts: string[] = [];
  groups.forEach((group) => {
    group.forEach((box) => {
      if (box.heading.trim()) parts.push(`<h2>${esc(box.heading.trim())}</h2>`);
      if (box.text.trim()) parts.push(`<p>${textToInline(box.text.trim())}</p>`);
    });
  });
  return parts.join("");
}

/** Plain text pulled out of a saved document's HTML — for a short card description
 * or a search haystack, never for display (use `RichDocBody` for that). */
export function htmlToPlainText(html: string): string {
  if (!html) return "";
  return html
    .replace(/<\/(h1|h2|p|li)>/gi, " ")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

/** A random, path-safe name for a document image's storage object. */
export function docImageName(originalName: string): string {
  const dot = originalName.lastIndexOf(".");
  const ext =
    dot > -1
      ? originalName
          .slice(dot + 1)
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "")
      : "";
  const safeExt = ["jpg", "jpeg", "png", "webp"].includes(ext) ? ext : "jpg";
  return `${crypto.randomUUID()}.${safeExt}`;
}

/** Every `data-temp-id` still present in the editor's current HTML, in order — a
 * picture the author removed before saving is simply absent here, so its file is
 * never uploaded. */
export function findTempImageIds(html: string): string[] {
  return [...html.matchAll(/data-temp-id="([0-9a-fA-F-]{36})"/g)].map((m) => m[1]!);
}

export type PrepareDocImage = (file: {
  name: string;
  size: number;
  mime: string;
}) => Promise<
  | { ok: true; path: string; token: string; via?: "r2" | "supabase"; name: string }
  | { ok: false; error: "fileType" | "fileTooBig" | "notFound" | "notAllowed" | "generic" }
>;

/**
 * Uploads every picture the editor is still holding only as a local file (client
 * only — a `prepareDocImage(Action)`/`uploadToSignedUrl` pair, same shape every other
 * upload in this app already uses), then rewrites the editor's HTML so each one's
 * `src` points at its real, permanent address. Called once, right after the record
 * itself is first saved (so a brand new Training/SOP has an id to upload pictures
 * under) — never before, and never for a record with no new pictures at all.
 */
export async function resolveDocImages(
  html: string,
  pendingImages: Map<string, File>,
  prepare: PrepareDocImage,
  upload: (
    prepared: { path: string; token: string; via?: "r2" | "supabase" },
    file: File,
  ) => Promise<boolean>,
  servingUrl: (name: string) => string,
): Promise<{ ok: true; html: string } | { ok: false; error: string }> {
  let next = html;
  for (const tempId of findTempImageIds(html)) {
    const file = pendingImages.get(tempId);
    if (!file) continue;
    if (!(DOC_IMAGE_TYPES as readonly string[]).includes(file.type))
      return { ok: false, error: "fileType" };
    if (!(file.size > 0) || file.size > DOC_IMAGE_MAX_BYTES)
      return { ok: false, error: "fileTooBig" };
    const prepared = await prepare({ name: file.name, size: file.size, mime: file.type });
    if (!prepared.ok) return { ok: false, error: prepared.error };
    if (!(await upload(prepared, file))) return { ok: false, error: "generic" };
    const url = servingUrl(prepared.name);
    next = next.replace(new RegExp(`<img\\b[^>]*data-temp-id="${tempId}"[^>]*>`, "i"), (tag) =>
      tag.replace(/\ssrc="[^"]*"/i, ` src="${url}"`),
    );
  }
  return { ok: true, html: next };
}
