/** Chat attachments: what may be sent and how it is shown. Shared by server and browser. */

export const CHAT_BUCKET = "chat-files";
export const MAX_FILE_BYTES = 15 * 1024 * 1024;

/** Recognised for their own preview/player treatment (see fileKind); any other type
 * is still allowed to send — it just shows as a plain download link. */
export const CHAT_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
  "application/pdf",
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/mpeg",
  "audio/aac",
  "audio/x-m4a",
  "audio/wav",
] as const;

/** "audio/webm;codecs=opus" → "audio/webm". */
export function baseMime(mime: string) {
  return mime.split(";")[0]!.trim().toLowerCase();
}

/** Any file type may be sent in chat, Notes or on a task — only size is limited
 * (owner, 2026-11-26: "make sure in msg all type of files go"). */
export function isAllowedMime(_mime: string) {
  return true;
}

export type FileKind = "image" | "pdf" | "audio";

export function fileKind(mime: string): FileKind {
  const m = baseMime(mime);
  if (m.startsWith("image/")) return "image";
  if (m.startsWith("audio/")) return "audio";
  return "pdf";
}

/** Short words for chat previews and alerts when a message has no text. */
export function filePreview(mime: string | null, name = "") {
  if (!mime) return "";
  const kind = fileKind(mime);
  return kind === "image" ? "📷" : kind === "audio" ? "🎤" : `📄 ${name}`.trim();
}

/** Short type label for a file row: "PDF", "XLSX", "MP4"… — from the name's ending,
 * else the type, else "File". */
export function fileTypeLabel(name: string, mime: string | null = "") {
  const ext = /\.([a-z0-9]{1,8})$/i.exec(name.trim())?.[1];
  if (ext) return ext.toUpperCase();
  if (mime && baseMime(mime) === "application/pdf") return "PDF";
  return "File";
}

/** A safe storage file name: letters, digits, dot, dash, underscore. */
export function safeFileName(name: string) {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "_")
    .replace(/_+/g, "_")
    .slice(-80);
  return cleaned || "file";
}

export function humanSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * Recording format: M4A (AAC) first — it plays on every phone, iPhones included;
 * WebM only where M4A recording is not possible.
 */
export function pickRecordingType() {
  if (typeof MediaRecorder === "undefined") return undefined;
  return ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/ogg"].find(
    (m) => MediaRecorder.isTypeSupported(m),
  );
}

/** File ending for a recorded audio type. */
export function recordingExt(mime: string) {
  return mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm";
}

/** What kind of document a file is, for its icon and colour in chat (Excel green, Word blue…). */
export type DocType = "pdf" | "sheet" | "doc" | "slides" | "archive" | "video" | "other";

export function docType(name: string, mime: string | null = ""): DocType {
  const ext = /\.([a-z0-9]{1,8})$/i.exec(name.trim())?.[1]?.toLowerCase() ?? "";
  const m = mime ? baseMime(mime) : "";
  if (ext === "pdf" || m === "application/pdf") return "pdf";
  if (
    ["xls", "xlsx", "xlsm", "csv", "ods"].includes(ext) ||
    m.includes("spreadsheet") ||
    m === "text/csv"
  )
    return "sheet";
  if (
    ["doc", "docx", "odt", "rtf", "txt"].includes(ext) ||
    m.includes("wordprocessing") ||
    m === "text/plain"
  )
    return "doc";
  if (["ppt", "pptx", "odp", "key"].includes(ext) || m.includes("presentation")) return "slides";
  if (
    ["zip", "rar", "7z", "tar", "gz"].includes(ext) ||
    m.includes("zip") ||
    m.includes("compressed")
  )
    return "archive";
  if (m.startsWith("video/") || ["mp4", "mov", "avi", "mkv", "webm"].includes(ext)) return "video";
  return "other";
}
