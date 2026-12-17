/**
 * WhatsApp-style text formatting in chat messages: *bold*, _italic_, ~strike~ and
 * ```monospace```. Pure (no React), so the chat bubble, the chat list preview and
 * the tests all read it the same way.
 *
 * Same rules as WhatsApp: the marker must touch the word (`* x*` is not bold), must
 * sit at a word edge (`2*3*4` is not bold), and stays on one line (except ``` ```).
 */

export type FormatStyle = "bold" | "italic" | "strike" | "mono";
export type FormatSegment = string | { style: FormatStyle; children: FormatSegment[] };

const MARKERS: Record<string, FormatStyle> = { "*": "bold", _: "italic", "~": "strike" };

/** A letter or digit: a marker next to one is part of a word, not formatting. */
const isWordChar = (ch: string | undefined) => !!ch && /[\p{L}\p{N}]/u.test(ch);

/** Splits a message into plain text and formatted pieces (nested formatting allowed). */
export function formatSegments(text: string): FormatSegment[] {
  const out: FormatSegment[] = [];
  let plain = "";
  let i = 0;
  const flush = () => {
    if (plain) out.push(plain);
    plain = "";
  };
  while (i < text.length) {
    // ```monospace``` — taken as-is, never formatted inside.
    if (text.startsWith("```", i)) {
      const end = text.indexOf("```", i + 3);
      if (end > i + 3) {
        flush();
        out.push({ style: "mono", children: [text.slice(i + 3, end)] });
        i = end + 3;
        continue;
      }
    }
    const ch = text[i]!;
    const style = MARKERS[ch];
    if (style && !isWordChar(text[i - 1])) {
      const close = findClose(text, i, ch);
      if (close !== -1) {
        flush();
        out.push({ style, children: formatSegments(text.slice(i + 1, close)) });
        i = close + 1;
        continue;
      }
    }
    plain += ch;
    i += 1;
  }
  flush();
  return out;
}

/** Where the marker opened at `open` closes, or -1 when this is not formatting. */
function findClose(text: string, open: number, marker: string): number {
  const first = text[open + 1];
  if (!first || /\s/.test(first) || first === marker) return -1;
  for (let j = open + 2; j < text.length; j++) {
    const c = text[j]!;
    if (c === "\n") return -1;
    if (c === marker && !/\s/.test(text[j - 1]!) && !isWordChar(text[j + 1])) return j;
  }
  return -1;
}

/** The message's words without the formatting marks (chat list preview, alerts). */
export function stripFormatting(text: string): string {
  return formatSegments(text)
    .map(function plain(s: FormatSegment): string {
      return typeof s === "string" ? s : s.children.map(plain).join("");
    })
    .join("");
}
