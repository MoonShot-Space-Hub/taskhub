import { sanitizeDocHtml } from "@/lib/rich-doc";

/**
 * Renders a Training/SOP's `docHtml` — the published view and the "Preview before
 * saving" screen both use this one component, so what someone sees before saving is
 * exactly what they get after. Sanitizes again right here (cheap insurance beyond the
 * sanitizing every save already does — see `sanitizeDocHtml`'s own comment) before the
 * one `dangerouslySetInnerHTML` in this app that renders rich text, so a row written
 * any other way still can't carry a script.
 */
export function RichDocBody({ html, className }: { html: string; className?: string }) {
  const safe = sanitizeDocHtml(html);
  if (!safe) return null;
  return (
    <div
      className={`doc-editor-content max-w-none text-[15px] leading-[1.65] ${className ?? ""}`}
      dangerouslySetInnerHTML={{ __html: safe }}
    />
  );
}
