/**
 * Recognises YouTube and Instagram links in chat so they get a big thumbnail preview,
 * like WhatsApp (owner, 2026-12-21: "any yt video or instagram… just thumbnail").
 */

const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/** The 11-character video id of any YouTube link (watch, youtu.be, shorts, live, embed). */
export function youtubeId(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, "");
  let id: string | null = null;
  if (host === "youtu.be") id = url.pathname.split("/")[1] ?? null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const [, first, second] = url.pathname.split("/");
    if (first === "watch") id = url.searchParams.get("v");
    else if (first === "shorts" || first === "live" || first === "embed" || first === "v")
      id = second ?? null;
  }
  return id && YT_ID.test(id) ? id : null;
}

/** An Instagram post, reel or IGTV link (not a profile). */
export function isInstagramPost(raw: string): boolean {
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase().replace(/^(www\.|m\.)/, "");
    return host === "instagram.com" && /^\/(p|reel|reels|tv)\/[A-Za-z0-9_-]+/.test(url.pathname);
  } catch {
    return false;
  }
}

/** "youtube" / "instagram" for links shown with a big thumbnail; null for the rest. */
export function videoLinkKind(raw: string): "youtube" | "instagram" | null {
  if (youtubeId(raw)) return "youtube";
  if (isInstagramPost(raw)) return "instagram";
  return null;
}

/** YouTube's own thumbnail for a video (480×360, always there for public videos). */
export function youtubeThumbnail(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}
