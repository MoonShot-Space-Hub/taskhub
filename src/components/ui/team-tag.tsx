import { seedColorIndex } from "@/lib/color-seed";

/**
 * A team-name tag in that team's own colour (the same team id always gets the same
 * one of the six --chat-sender colours) — used wherever people are listed with their
 * team (owner, 2026-12-16: "their tag must be team name").
 */
export function TeamTag({ id, name }: { id: string; name: string }) {
  const color = `var(--chat-sender-${seedColorIndex(id)})`;
  return (
    <span
      className="rounded-full border px-2 py-0.5 text-xs font-semibold"
      style={{
        color,
        borderColor: `color-mix(in srgb, ${color} 45%, transparent)`,
        backgroundColor: `color-mix(in srgb, var(--surface) 88%, ${color} 12%)`,
      }}
    >
      {name}
    </span>
  );
}
