/**
 * Message namespaces no client component reads — only server pages, through
 * getTranslations. `(app)/layout.tsx` leaves them out of the words it sends to the
 * browser: that object is serialized into every signed-in page and every background
 * refresh, which is real CPU on the Cloudflare Worker (2026-12-01; the Guide alone is
 * ~19 KB). `client-messages.test.ts` fails if any `useTranslations("…")` asks for one
 * of these — then remove it from this list.
 */
export const SERVER_ONLY_MESSAGES: ReadonlySet<string> = new Set([
  "guide",
  "notify",
  "home",
  "notAllowed",
  "analytics",
  "trainingTracker",
  "teamUsage",
  "tasks",
  "language",
]);
