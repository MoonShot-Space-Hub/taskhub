// English only (owner, 2026-10-24: Marathi and Hindi removed).
export const LOCALES = ["en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

/** Cookie that remembers the language. Set from the person's profile at sign-in. */
export const LOCALE_COOKIE = "taskhub_locale";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Calendar locales with Indian digits/month names where available. */
export const DATE_LOCALE: Record<Locale, string> = {
  en: "en-IN",
};
