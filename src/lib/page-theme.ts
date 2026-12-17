/**
 * One colour per page (owner, 2026-12-12: "for each tab the color should be different...
 * don't repeat the color"). Used by the header banner's tint, its 3D clay icon
 * (`ClayIcon`) and the side menu's icon + highlight, so a tab's menu entry, banner and
 * icon always match. Buttons and status colours (done / overdue / due today) stay the
 * same everywhere on purpose — they carry meaning, not decoration.
 */
export const PAGE_COLORS = {
  home: "#6647f0", // violet
  tasks: "#0a84ff", // azure
  calendar: "#0d9488", // teal
  history: "#8b5e34", // mocha
  projects: "#c026d3", // fuchsia
  taskImport: "#4d7c0f", // moss
  messages: "#e0459a", // pink
  notes: "#f59e0b", // amber
  docs: "#84cc16", // lime
  sops: "#24408a", // navy
  trainings: "#16a34a", // green
  me: "#fc6d2d", // orange
  workCalendar: "#0e7490", // petrol
  people: "#a16207", // bronze
  guide: "#06b6d4", // cyan
  analytics: "#9333ea", // purple
  inbox: "#f2545b", // coral
  routine: "#c2410c", // burnt orange
  tools: "#64748b", // steel
  trackers: "#57534e", // stone
  admin: "#334155", // slate
  adminAccess: "#4338ca", // indigo
  adminAnnouncements: "#e11d48", // rose
  adminImport: "#15803d", // forest
  adminStorage: "#0369a1", // ocean
  adminTrainings: "#059669", // jade
  adminUsage: "#7e22ce", // grape
  adminPeople: "#9f1239", // wine
  news: "#b91c1c", // newsprint red
} as const;

export type PageKey = keyof typeof PAGE_COLORS;

/** Side-menu key (bottom-nav.tsx) → the page colour it shares. */
export const NAV_PAGE: Record<string, PageKey> = {
  home: "home",
  tasks: "tasks",
  inbox: "inbox",
  calendar: "calendar",
  trackers: "trackers",
  analytics: "analytics",
  trainings: "trainings",
  messages: "messages",
  notes: "notes",
  docs: "docs",
  sops: "sops",
  me: "me",
  guide: "guide",
  news: "news",
};

/** `hex` mixed toward white (amount > 0) or black (amount < 0), 0..1. */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const target = amount > 0 ? 255 : 0;
  const t = Math.abs(amount);
  const ch = (v: number) => Math.round(v + (target - v) * t);
  const r = ch((n >> 16) & 255);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}
