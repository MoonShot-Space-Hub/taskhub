import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { IST_TIME_ZONE } from "@/lib/dates";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale } from "./config";

// English for everyone (older saved choices like Marathi / Hindi fall back to English).
export default getRequestConfig(async () => {
  const saved = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(saved) ? saved : DEFAULT_LOCALE;

  return {
    locale,
    timeZone: IST_TIME_ZONE,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
