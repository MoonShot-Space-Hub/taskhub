/**
 * Multiple file attachments & resource links for Trainings/SOPs (owner, 2026-12-04):
 * replaces the old single PDF + single link. Shared by both modules (zod, size limits,
 * icon category) so the one allowlist can't drift apart — mirrors how `canEditSop`/
 * `canEditTraining` are deliberately kept identical. Files live in their own bucket
 * ("training-sop-files", migration 7600), not the shared "chat-files" bucket — see
 * that migration for why. Legacy `pdf_path`/`link` columns on `sops`/`trainings` are
 * untouched and shown alongside these new attachments; this file only governs new ones.
 */

export const ATTACHMENT_BUCKET = "training-sop-files";

export type AttachmentCategory = "document" | "image" | "video" | "audio" | "archive";

/** Hard outer cap per category (the bucket's own 100 MB limit is only a backstop). */
export const ATTACHMENT_MAX_BYTES: Record<AttachmentCategory, number> = {
  document: 25 * 1024 * 1024,
  image: 10 * 1024 * 1024,
  audio: 50 * 1024 * 1024,
  video: 100 * 1024 * 1024,
  archive: 50 * 1024 * 1024,
};

const MIME_CATEGORY: Record<string, AttachmentCategory> = {
  "application/pdf": "document",
  "application/msword": "document",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "document",
  "application/vnd.ms-excel": "document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "document",
  "text/csv": "document",
  "application/vnd.ms-powerpoint": "document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "document",
  "text/plain": "document",
  "application/rtf": "document",
  "text/rtf": "document",
  "image/jpeg": "image",
  "image/png": "image",
  "image/webp": "image",
  "image/gif": "image",
  "video/mp4": "video",
  "video/quicktime": "video",
  "video/webm": "video",
  "audio/mpeg": "audio",
  "audio/wav": "audio",
  "audio/x-m4a": "audio",
  "audio/mp4": "audio",
  "application/zip": "archive",
  "application/x-zip-compressed": "archive",
  "application/vnd.rar": "archive",
  "application/x-rar-compressed": "archive",
  "application/x-7z-compressed": "archive",
};

/** A defence-in-depth blocklist of dangerous extensions, checked regardless of what
 * MIME type the browser reported — catches a renamed executable the OS misreports. */
const DANGEROUS_EXTENSIONS = [
  "exe",
  "bat",
  "cmd",
  "com",
  "msi",
  "scr",
  "dll",
  "jar",
  "js",
  "vbs",
  "ps1",
  "sh",
  "apk",
  "app",
];

/** Accepted by `<input accept>` and by both the client and server validators. */
export const ATTACHMENT_MIME_TYPES = Object.keys(MIME_CATEGORY);
export const ATTACHMENT_ACCEPT = ATTACHMENT_MIME_TYPES.join(",");

export function attachmentCategory(mime: string): AttachmentCategory | null {
  return MIME_CATEGORY[mime] ?? null;
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > -1 ? name.slice(dot + 1).toLowerCase() : "";
}

/** The authoritative check: a real, recognised MIME type AND a safe extension. */
export function isAllowedAttachment(name: string, mime: string): boolean {
  if (DANGEROUS_EXTENSIONS.includes(extensionOf(name))) return false;
  return attachmentCategory(mime) !== null;
}

export function attachmentMaxBytes(mime: string): number {
  const category = attachmentCategory(mime);
  return category ? ATTACHMENT_MAX_BYTES[category] : 0;
}

export function humanAttachmentSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export type AttachmentReceipt = {
  id: string;
  kind: "file" | "link";
  name: string | null;
  mime: string | null;
  size: number | null;
  linkUrl: string | null;
  linkLabel: string | null;
  position: number;
  addedBy: string;
  createdAt: string;
};
