import "server-only";
import {
  INDICATORS,
  parseIndicators,
  parseTrends,
  type Indicator,
  type Trend,
} from "@/lib/updates";
import { fileBucket } from "./storage";

/**
 * Updates → Data and Trends: two free public feeds, kept as one small file each in R2
 * so pages open at once and a source being down shows the last good copy with its
 * time. The 5-minute timer refreshes them when due; a page only fetches when there is
 * no copy yet. Only our own server talks to these sites, with nothing about anyone.
 */

const HOUR = 3_600_000;
const FEEDS = {
  trends: {
    url: "https://trends.google.com/trending/rss?geo=IN",
    everyMs: HOUR,
    parse: async (r: Response): Promise<Trend[]> => parseTrends(await r.text()),
  },
  indicators: {
    url: `https://api.worldbank.org/v2/country/IND/indicator/${Object.values(INDICATORS).join(";")}?source=2&format=json&mrnev=2&per_page=100`,
    everyMs: 24 * HOUR,
    parse: async (r: Response): Promise<Indicator[]> => parseIndicators(await r.json()),
  },
};
type FeedName = keyof typeof FEEDS;
type FeedItem = { trends: Trend; indicators: Indicator };
export type Feed<T> = { at: string; items: T[] };

const keyOf = (name: FeedName) => `updates/feeds/${name}.json`;

async function readCopy<N extends FeedName>(name: N): Promise<Feed<FeedItem[N]> | null> {
  try {
    const object = await fileBucket()?.get(keyOf(name));
    return object ? ((await new Response(object.body).json()) as Feed<FeedItem[N]>) : null;
  } catch (e) {
    console.error(`updates feed ${name}: copy unreadable`, e instanceof Error ? e.message : e);
    return null;
  }
}

/** Fetches a feed and keeps it. An empty or failed answer never replaces a good copy. */
async function fetchFeed<N extends FeedName>(name: N): Promise<Feed<FeedItem[N]> | null> {
  const feed = FEEDS[name];
  try {
    const response = await fetch(feed.url, {
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error(`status ${response.status}`);
    const items = (await feed.parse(response)) as FeedItem[N][];
    if (items.length === 0) throw new Error("no items");
    const fresh = { at: new Date().toISOString(), items };
    await fileBucket()?.put(
      keyOf(name),
      new TextEncoder().encode(JSON.stringify(fresh)).buffer as ArrayBuffer,
      { httpMetadata: { contentType: "application/json" } },
    );
    return fresh;
  } catch (e) {
    console.error(`updates feed ${name} failed`, e instanceof Error ? e.message : e);
    return null;
  }
}

/** For the page: the kept copy, or a first fetch when there is none. */
export async function loadFeed<N extends FeedName>(name: N): Promise<Feed<FeedItem[N]> | null> {
  return (await readCopy(name)) ?? (await fetchFeed(name));
}

/** For the 5-minute timer: refresh whatever is due. Returns how many were refreshed. */
export async function refreshFeeds(now = Date.now()): Promise<number> {
  if (!fileBucket()) return 0;
  const done = await Promise.all(
    (Object.keys(FEEDS) as FeedName[]).map(async (name) => {
      const copy = await readCopy(name);
      if (copy && now - new Date(copy.at).getTime() < FEEDS[name].everyMs) return false;
      return (await fetchFeed(name)) !== null;
    }),
  );
  return done.filter(Boolean).length;
}
