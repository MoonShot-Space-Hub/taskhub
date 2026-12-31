/**
 * Updates (owner, 2026-12-30, from the Sales and Trading teams: "don't add news, only
 * economic calendar is better, then sales video links, data stats of govt and
 * marketing, new online trends stats"). No zod here: the page's own code uses this.
 */
export const UPDATE_TABS = ["calendar", "videos", "data", "marketing", "trends", "news"] as const;
export type UpdateTab = (typeof UPDATE_TABS)[number];

export function readUpdateTab(value: unknown): UpdateTab {
  return (UPDATE_TABS as readonly unknown[]).includes(value) ? (value as UpdateTab) : "calendar";
}

export const UPDATE_KINDS = ["video", "data", "marketing"] as const;
export type UpdateKind = (typeof UPDATE_KINDS)[number];

/** One thing an HOD or the Super Admin added. */
export type UpdateItem = {
  id: string;
  kind: UpdateKind;
  title: string;
  value: string | null;
  note: string | null;
  source: string | null;
  url: string | null;
  teamIds: string[];
  createdBy: string;
  createdAt: string;
};

/** Teams (slugs) that asked for no news headlines (owner's choice, 2026-12-30). */
export const NO_NEWS_TEAMS = ["sales", "trading-sales"];

/** False for someone who is only in teams that asked for no headlines. */
export function seesNews(superAdmin: boolean, teamSlugs: string[]): boolean {
  return superAdmin || teamSlugs.some((s) => !NO_NEWS_TEAMS.includes(s));
}

type Adder = { active: boolean; accessLevel: string; leadTeamIds: readonly string[] };

/** HODs and the Super Admin add videos and stats (owner's choice, 2026-12-30). */
export function canAddUpdates(me: Adder): boolean {
  return me.active && (me.accessLevel === "SUPER_ADMIN" || me.leadTeamIds.length > 0);
}

/** Whoever added it, or the Super Admin. */
export function canRemoveUpdate(me: Adder & { id: string }, createdBy: string): boolean {
  return me.active && (me.accessLevel === "SUPER_ADMIN" || me.id === createdBy);
}

// --- Official India figures (World Bank open data) ----------------------------------

export const INDICATORS = {
  gdpGrowth: "NY.GDP.MKTP.KD.ZG",
  inflation: "FP.CPI.TOTL.ZG",
  spendingGrowth: "NE.CON.PRVT.KD.ZG",
  savings: "NY.GNS.ICTR.ZS",
  incomePerPerson: "NY.GDP.PCAP.CD",
  internet: "IT.NET.USER.ZS",
  cities: "SP.URB.TOTL.IN.ZS",
  population: "SP.POP.TOTL",
} as const;
export type IndicatorKey = keyof typeof INDICATORS;
export const INDICATOR_KEYS = Object.keys(INDICATORS) as IndicatorKey[];

export type Indicator = {
  key: IndicatorKey;
  year: string;
  value: number;
  previous: { year: string; value: number } | null;
};

/** The newest figure (and the one before) per indicator from a World Bank reply. */
export function parseIndicators(reply: unknown): Indicator[] {
  const rows = Array.isArray(reply) && Array.isArray(reply[1]) ? (reply[1] as unknown[]) : [];
  const points = rows.flatMap((r) => {
    const row = r as { indicator?: { id?: unknown }; date?: unknown; value?: unknown } | null;
    return row &&
      typeof row.value === "number" &&
      typeof row.date === "string" &&
      typeof row.indicator?.id === "string"
      ? [{ id: row.indicator.id, year: row.date, value: row.value }]
      : [];
  });
  return INDICATOR_KEYS.flatMap((key) => {
    const [latest, before] = points
      .filter((p) => p.id === INDICATORS[key])
      .sort((a, b) => b.year.localeCompare(a.year));
    if (!latest) return [];
    return [
      {
        key,
        year: latest.year,
        value: latest.value,
        previous: before ? { year: before.year, value: before.value } : null,
      },
    ];
  });
}

// --- Google Trends (India) ----------------------------------------------------------

export type Trend = { term: string; searches: string };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decode(text: string): string {
  return text
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) => {
      if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? whole;
      const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
    })
    .trim();
}

/** "2,000+" → 2000, for sorting. */
function searchCount(searches: string): number {
  return Number(searches.replace(/\D/g, "")) || 0;
}

/** The searches rising in India now, biggest first, from Google Trends' own feed. */
export function parseTrends(xml: string, limit = 20): Trend[] {
  const seen = new Set<string>();
  const out: Trend[] = [];
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const term = decode(item!.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "").slice(0, 120);
    const searches = decode(
      item!.match(/<ht:approx_traffic>([\s\S]*?)<\/ht:approx_traffic>/)?.[1] ?? "",
    ).slice(0, 20);
    if (!term || seen.has(term.toLowerCase())) continue;
    seen.add(term.toLowerCase());
    out.push({ term, searches });
  }
  return out.sort((a, b) => searchCount(b.searches) - searchCount(a.searches)).slice(0, limit);
}

/** Google Trends' own page for one search: its graph over the last 7 days in India. */
export function trendLink(term: string): string {
  return `https://trends.google.com/trends/explore?geo=IN&date=now%207-d&q=${encodeURIComponent(term)}`;
}

// --- Economic calendar (TradingView's free embed) -----------------------------------

export const CALENDAR_COUNTRIES = { all: "in,us,eu,gb,jp,cn", india: "in" } as const;
export type CalendarScope = keyof typeof CALENDAR_COUNTRIES;

/** The calendar's address. It updates itself and shows the viewer's own local time. */
export function calendarUrl(scope: CalendarScope, dark: boolean): string {
  const settings = {
    colorTheme: dark ? "dark" : "light",
    isTransparent: true,
    width: "100%",
    height: "100%",
    // Medium and high importance only.
    importanceFilter: "0,1",
    countryFilter: CALENDAR_COUNTRIES[scope],
  };
  return `https://www.tradingview-widget.com/embed-widget/events/?locale=en#${encodeURIComponent(JSON.stringify(settings))}`;
}
