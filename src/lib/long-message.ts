/** A message longer than this (letters or lines) starts folded, with "Read more". */
const LONG_CHARS = 600;
const LONG_LINES = 12;
/** The start of a long message, cut at a word and at most LONG_LINES lines; null if short. */
export function shortenBody(body: string): string | null {
  const lines = body.split("\n");
  if (body.length <= LONG_CHARS + 100 && lines.length <= LONG_LINES + 2) return null;
  let cut = lines.slice(0, LONG_LINES).join("\n");
  if (cut.length > LONG_CHARS) {
    cut = cut.slice(0, LONG_CHARS);
    const space = cut.search(/\s\S*$/);
    if (space > LONG_CHARS * 0.6) cut = cut.slice(0, space);
  }
  return cut.trimEnd();
}
