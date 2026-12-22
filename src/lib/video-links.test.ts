import { describe, expect, it } from "vitest";
import { isInstagramPost, videoLinkKind, youtubeId, youtubeThumbnail } from "./video-links";

describe("video links", () => {
  it("finds the YouTube video id in every common link shape", () => {
    const id = "dQw4w9WgXcQ";
    for (const url of [
      `https://www.youtube.com/watch?v=${id}`,
      `https://youtube.com/watch?v=${id}&t=42s&list=PL1`,
      `https://m.youtube.com/watch?v=${id}`,
      `https://youtu.be/${id}?si=abc`,
      `https://www.youtube.com/shorts/${id}`,
      `https://youtube.com/live/${id}?feature=share`,
      `https://www.youtube.com/embed/${id}`,
      `https://music.youtube.com/watch?v=${id}`,
    ])
      expect(youtubeId(url), url).toBe(id);
    expect(youtubeThumbnail(id)).toBe(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`);
  });

  it("ignores YouTube channels, playlists, look-alike hosts and broken ids", () => {
    for (const url of [
      "https://www.youtube.com/@RickAstleyYT",
      "https://www.youtube.com/playlist?list=PL123",
      "https://notyoutube.com/watch?v=dQw4w9WgXcQ",
      "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ",
      "https://youtu.be/short",
      "not a url",
    ])
      expect(youtubeId(url), url).toBeNull();
  });

  it("recognises Instagram posts and reels, not profiles", () => {
    expect(isInstagramPost("https://www.instagram.com/reel/Dgle15jNotB/?evlk=x")).toBe(true);
    expect(isInstagramPost("https://www.instagram.com/p/DhJzhrClAiq/?img_index=2")).toBe(true);
    expect(isInstagramPost("https://instagram.com/reels/Dgle15jNotB/")).toBe(true);
    expect(isInstagramPost("https://www.instagram.com/instagram/")).toBe(false);
    expect(isInstagramPost("https://instagram.com.evil.com/p/abc/")).toBe(false);
    expect(videoLinkKind("https://youtu.be/dQw4w9WgXcQ")).toBe("youtube");
    expect(videoLinkKind("https://www.instagram.com/reel/Dgle15jNotB/")).toBe("instagram");
    expect(videoLinkKind("https://example.com/")).toBeNull();
  });
});
