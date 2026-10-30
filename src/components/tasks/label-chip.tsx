import type { Label } from "@/lib/tasks/model";
import { cn } from "@/lib/utils";

/** The dot colour for each label colour (the name is always written next to it). */
export const LABEL_DOT: Record<string, string> = {
  gray: "bg-gray-400",
  red: "bg-red-500",
  orange: "bg-orange-500",
  amber: "bg-amber-400",
  green: "bg-green-500",
  teal: "bg-teal-500",
  blue: "bg-blue-500",
  purple: "bg-purple-500",
};

/** A label: coloured dot + name, readable in light and dark. */
export function LabelChip({ label, className }: { label: Label; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-surface px-2 py-0.5 text-xs font-semibold text-text",
        className,
      )}
    >
      <span
        className={cn("size-2 shrink-0 rounded-full", LABEL_DOT[label.color] ?? LABEL_DOT.gray)}
        aria-hidden
      />
      <span className="truncate">{label.name}</span>
    </span>
  );
}
