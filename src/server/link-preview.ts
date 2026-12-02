import "server-only";
import { createServiceClient } from "@/lib/supabase/admin";

export type LinkPreview = {
  url: string;
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  siteName: string | null;
} | null;

/** How long a fetched preview is trusted before fetching the page again. */
const CACHE_DAYS = 7;
const FETCH_TIMEOUT_MS = 5_000;
/** Enough for the <head> of almost any page; we never need the rest. */
const MAX_BYTES = 300_000;

function normalizeUrl(raw: string): URL | null {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

/** Never fetch a chat-pasted link into our own network (SSRF guard). */
function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return true;
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a = 0, b = 0] = ipv4.slice(1).map(Number);
    if (a === 10 || a === 127) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 169 && b === 254) return true;
  }
  if (h === "::1" || h.startsWith("fe80:") || h.startsWith("fc") || h.startsWith("fd")) return true;
  return false;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'");
}

function metaContent(html: string, key: string): string | null {
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*content=["']([^"']*)["']`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${key}["']`, "i"),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1] !== undefined) return decodeEntities(m[1]).trim();
  }
  return null;
}

function parseMeta(html: string, url: URL) {
  const title = metaContent(html, "og:title") ?? html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1];
  const description = metaContent(html, "og:description") ?? metaContent(html, "description");
  const image = metaContent(html, "og:image");
  if (!title && !description && !image) return null;
  return {
    title: title ? decodeEntities(title).slice(0, 200) : null,
    description: description ? description.slice(0, 300) : null,
    imageUrl: image && /^https?:\/\//.test(image) ? image : null,
    siteName: (metaContent(html, "og:site_name") ?? url.hostname).slice(0, 100),
  };
}

async function fetchMeta(url: URL) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: { "user-agent": "Mozilla/5.0 (compatible; MVConnectLinkPreview/1.0)" },
    });
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("text/html")) return null;
    const buffer = await res.arrayBuffer();
    const html = new TextDecoder().decode(buffer.slice(0, MAX_BYTES));
    return parseMeta(html, url);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

type CacheRow = {
  title: string | null;
  description: string | null;
  image_url: string | null;
  site_name: string | null;
  fetched_at: string;
  failed: boolean;
};

/**
 * A pasted link's title / description / image, like WhatsApp's link preview — fetched
 * once and cached for a week (link_previews, migration 7000). Refuses private / internal
 * addresses and anything that isn't a plain HTML page.
 */
export async function loadLinkPreview(rawUrl: string): Promise<LinkPreview> {
  const url = normalizeUrl(rawUrl);
  if (!url || isPrivateHost(url.hostname)) return null;
  const key = url.toString();

  const db = createServiceClient(null);
  const { data: cached } = await db
    .from("link_previews")
    .select("title, description, image_url, site_name, fetched_at, failed")
    .eq("url", key)
    .maybeSingle<CacheRow>();

  const fresh =
    cached && Date.now() - new Date(cached.fetched_at).getTime() < CACHE_DAYS * 86_400_000;
  if (fresh) {
    if (cached.failed) return null;
    return {
      url: key,
      title: cached.title,
      description: cached.description,
      imageUrl: cached.image_url,
      siteName: cached.site_name,
    };
  }

  const found = await fetchMeta(url);
  await db.from("link_previews").upsert({
    url: key,
    title: found?.title ?? null,
    description: found?.description ?? null,
    image_url: found?.imageUrl ?? null,
    site_name: found?.siteName ?? null,
    fetched_at: new Date().toISOString(),
    failed: !found,
  });
  return found ? { url: key, ...found } : null;
}
