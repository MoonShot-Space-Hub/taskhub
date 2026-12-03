import type { MetadataRoute } from "next";

/** Lets people add MV Connect to the phone home screen / computer like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "MV Connect",
    short_name: "MV Connect",
    description: "Tasks and messages for the Malkansview team.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#F7F8FA",
    theme_color: "#213880",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Chromium's default for an installed app opens an in-scope "new tab" link (e.g. a
    // chat photo, `target="_blank"`) in another app-style window with no address bar,
    // not a real browser tab. "none" turns that off, so those links always land in a
    // normal, full browser tab.
    capture_links: "none",
  } as MetadataRoute.Manifest;
}
