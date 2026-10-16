/** Chat attachments: what may be sent and how it is shown. Shared by server and browser. */

export const CHAT_BUCKET = "chat-files";
export const MAX_FILE_BYTES = 15 * 1024 * 1024;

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

export function isAllowedMime(mime: string) {
  return (CHAT_MIME_TYPES as readonly string[]).includes(baseMime(mime));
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
