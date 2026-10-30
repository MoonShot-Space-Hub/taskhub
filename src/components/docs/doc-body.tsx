import type { ReactNode } from "react";
import { parseBlocks, type Inline } from "@/lib/markdown";
import { cn } from "@/lib/utils";

function inline(parts: Inline[]): ReactNode[] {
  return parts.map((p, i) => {
    switch (p.kind) {
      case "bold":
        return <strong key={i}>{p.text}</strong>;
      case "italic":
        return <em key={i}>{p.text}</em>;
      case "code":
        return (
          <code key={i} className="rounded bg-sunken px-1 py-0.5 text-[0.9em]">
            {p.text}
          </code>
        );
      case "link":
        return (
          <a
            key={i}
            href={p.href}
            className="text-ink underline"
            {...(p.href.startsWith("/") ? {} : { target: "_blank", rel: "noopener noreferrer" })}
          >
            {p.text}
          </a>
        );
      default:
        return <span key={i}>{p.text}</span>;
    }
  });
}

/**
 * A Docs page drawn from its simple formatting (no HTML is inserted). Checklist boxes
 * can be ticked when `onToggle` is given (people who may edit the page).
 */
export function DocBody({
  body,
  onToggle,
  className,
}: {
  body: string;
  onToggle?: (index: number) => void;
  className?: string;
}) {
  const blocks = parseBlocks(body);
  // Number every checklist item in page order (that's how ticking finds it again).
  const checkIndex = new Map<object, number>();
  for (const b of blocks) {
    if (b.kind !== "ul") continue;
    for (const item of b.items) if (item.checked !== null) checkIndex.set(item, checkIndex.size);
  }
  return (
    <div className={cn("flex flex-col gap-3 leading-relaxed [overflow-wrap:anywhere]", className)}>
      {blocks.map((b, i) => {
        switch (b.kind) {
          case "h1":
            return (
              <h2 key={i} className="mt-2 text-2xl font-bold">
                {inline(b.inline)}
              </h2>
            );
          case "h2":
            return (
              <h3 key={i} className="mt-2 text-xl font-bold">
                {inline(b.inline)}
              </h3>
            );
          case "h3":
            return (
              <h4 key={i} className="mt-1 text-lg font-semibold">
                {inline(b.inline)}
              </h4>
            );
          case "quote":
            return (
              <blockquote key={i} className="border-l-4 border-ink/40 pl-3 text-muted">
                {inline(b.inline)}
              </blockquote>
            );
          case "hr":
            return <hr key={i} className="border-line" />;
          case "ol":
            return (
              <ol key={i} className="ml-6 list-decimal">
                {b.items.map((item, j) => (
                  <li key={j}>{inline(item.inline)}</li>
                ))}
              </ol>
            );
          case "ul":
            return (
              <ul key={i} className="flex flex-col gap-1">
                {b.items.map((item, j) => {
                  if (item.checked === null) {
                    return (
                      <li key={j} className="ml-6 list-disc">
                        {inline(item.inline)}
                      </li>
                    );
                  }
                  const index = checkIndex.get(item) ?? 0;
                  return (
                    <li key={j} className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        checked={item.checked}
                        disabled={!onToggle}
                        onChange={() => onToggle?.(index)}
                        className="mt-1 size-5 shrink-0 accent-[var(--ink)]"
                        aria-label={item.inline.map((p) => p.text).join("")}
                      />
                      <span className={cn(item.checked && "text-muted line-through")}>
                        {inline(item.inline)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            );
          default:
            return <p key={i}>{inline(b.inline)}</p>;
        }
      })}
    </div>
  );
}
