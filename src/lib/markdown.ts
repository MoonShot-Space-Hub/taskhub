/**
 * The simple formatting used in Docs (Version 1.6): headings (#, ##, ###), bullet lists
 * (- item), numbered lists (1. item), checklists (- [ ] / - [x]), quotes (> text), a line
 * (---), **bold**, _italic_, `code` and [links](https://…). Parsed into plain data and
 * drawn by React — no HTML is ever inserted, so a page can't run anything.
 */

export type Inline =
  | { kind: "text"; text: string }
  | { kind: "bold"; text: string }
  | { kind: "italic"; text: string }
  | { kind: "code"; text: string }
  | { kind: "link"; text: string; href: string };

export type ListItem = { inline: Inline[]; checked: boolean | null };

export type Block =
  | { kind: "h1" | "h2" | "h3" | "p" | "quote"; inline: Inline[] }
  | { kind: "ul" | "ol"; items: ListItem[] }
  | { kind: "hr" };

/** Only web, mail and in-app links. */
export function safeHref(href: string): string | null {
  const h = href.trim();
  if (/^https?:\/\/\S+$/i.test(h) || /^mailto:\S+$/i.test(h)) return h;
  // In-app paths only: browsers read "\" as "/", so "/\evil.com" would leave the site.
  if (/^\/(?![/\\])[^\s\\]*$/.test(h)) return h;
  return null;
}

const INLINE = /\*\*(.+?)\*\*|_(.+?)_|`(.+?)`|\[([^\]]+)\]\(([^)\s]+)\)/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push({ kind: "text", text: text.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ kind: "bold", text: m[1] });
    else if (m[2] !== undefined) out.push({ kind: "italic", text: m[2] });
    else if (m[3] !== undefined) out.push({ kind: "code", text: m[3] });
    else {
      const href = safeHref(m[5]!);
      out.push(href ? { kind: "link", text: m[4]!, href } : { kind: "text", text: m[0] });
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return out;
}

export function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: "p", inline: parseInline(paragraph.join(" ")) });
    paragraph = [];
  };
  const pushItem = (kind: "ul" | "ol", item: ListItem) => {
    const prev = blocks[blocks.length - 1];
    if (prev && prev.kind === kind) prev.items.push(item);
    else blocks.push({ kind, items: [item] });
  };

  for (const raw of source.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    let m: RegExpExecArray | null;
    if (!line.trim()) {
      flush();
    } else if ((m = /^(#{1,3})\s+(.*)$/.exec(line))) {
      flush();
      const kind = (["h1", "h2", "h3"] as const)[m[1]!.length - 1]!;
      blocks.push({ kind, inline: parseInline(m[2]!) });
    } else if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      flush();
      blocks.push({ kind: "hr" });
    } else if ((m = /^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/.exec(line))) {
      flush();
      pushItem("ul", { inline: parseInline(m[2]!), checked: m[1]!.toLowerCase() === "x" });
    } else if ((m = /^\s*[-*]\s+(.*)$/.exec(line))) {
      flush();
      pushItem("ul", { inline: parseInline(m[1]!), checked: null });
    } else if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(line))) {
      flush();
      pushItem("ol", { inline: parseInline(m[1]!), checked: null });
    } else if ((m = /^>\s?(.*)$/.exec(line))) {
      flush();
      blocks.push({ kind: "quote", inline: parseInline(m[1]!) });
    } else {
      paragraph.push(line.trim());
    }
  }
  flush();
  return blocks;
}

/** Ticks or unticks checklist item number `index` (0-based, in page order). */
export function toggleCheck(source: string, index: number): string {
  let seen = -1;
  return source
    .split("\n")
    .map((line) => {
      const m = /^(\s*[-*]\s+\[)( |x|X)(\]\s+.*)$/.exec(line);
      if (!m) return line;
      seen += 1;
      if (seen !== index) return line;
      return `${m[1]}${m[2] === " " ? "x" : " "}${m[3]}`;
    })
    .join("\n");
}
