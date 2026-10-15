import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { IST_TIME_ZONE } from "@/lib/dates";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale } from "./config";

// The language comes from the person's saved choice (cookie), not from the URL.
export default getRequestConfig(async () => {
  const saved = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(saved) ? saved : DEFAULT_LOCALE;

  return {
    locale,
    timeZone: IST_TIME_ZONE,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
