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
    // Computer app: no title bar with "Uninstall" / extension buttons — the page fills the
    // window and only minimise / maximise / close float at the top right (owner,
    // 2026-12-16: "make it full screen by default"). Phones ignore this and stay standalone.
    display_override: ["window-controls-overlay", "standalone"],
    background_color: "#F7F8FA",
    theme_color: "#213880",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Long-press the app icon → "Record a meeting" starts recording at once; on Android
    // it can be dragged onto the home screen as its own icon. Every installed copy of
    // the app picks this up by itself — nothing to set up on each phone (owner,
    // 2026-12-17: "a widget… without going to each and everyone's phone").
    shortcuts: [
      {
        name: "Record a meeting",
        short_name: "Record",
        url: "/recordings?start=1",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Meeting transcripts",
        short_name: "Transcripts",
        url: "/recordings?tab=transcripts",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
