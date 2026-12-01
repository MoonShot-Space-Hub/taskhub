import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // Every screen depends on who is signed in, so pages render per request.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  poweredByHeader: false,
  experimental: {
    // Screens are remembered for a short while, so switching tabs is instant. Live
    // updates and every save still refresh them straight away.
    staleTimes: { dynamic: 30, static: 120 },
    // Excel imports (1 MB) and form uploads: let the app give its own "too big" message.
    serverActions: { bodySizeLimit: "2mb" },
  },
  // Each deploy gets its own id, so open phones can offer "New version – tap to update".
  env: {
    // CF_BUILD_ID is set by scripts/build-cloudflare.mts (Cloudflare has no Vercel ids;
    // without it every Cloudflare build was "dev" and phones never heard of an update).
    NEXT_PUBLIC_BUILD_ID:
      process.env.CF_BUILD_ID ??
      process.env.VERCEL_DEPLOYMENT_ID ??
      process.env.VERCEL_GIT_COMMIT_SHA ??
      "dev",
  },
  // The alert service worker must never be cached, so updates reach phones at once.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
  // Cloudflare is primary now (owner, 2026-11-28); the old Vercel address is kept
  // only as a backup for a Cloudflare outage. Anyone still on the old link is sent
  // on to the same page on the Cloudflare domain — temporary (307), not permanent,
  // so a browser never "locks in" this redirect: if Cloudflare ever goes down, this
  // one rule can be switched off and the old link reaches Vercel directly again,
  // with no stale browser caching to wait out (owner, 2026-12-01: redirect everyone
  // from taskhub-six-eta.vercel.app to mvconnect.mymoonshot.in).
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "taskhub-six-eta.vercel.app" }],
        destination: "https://mvconnect.mymoonshot.in/:path*",
        permanent: false,
      },
    ];
  },
};

export default withNextIntl(nextConfig);
