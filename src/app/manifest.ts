import type { MetadataRoute } from "next";

/** Lets people add MK TaskHub to the phone home screen / computer like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "MK TaskHub",
    short_name: "TaskHub",
    description: "Tasks and messages for the Malkansview team.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#F6F7F9",
    theme_color: "#23408E",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
