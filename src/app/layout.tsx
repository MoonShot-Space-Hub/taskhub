import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Montserrat } from "next/font/google";
import { Toaster } from "sonner";
import { THEME_COOKIE, isTheme } from "@/lib/theme";
import "./globals.css";

// Owner (2026-10-22): Montserrat for the whole app (self-hosted by Next.js, no Google
// requests from phones). Marathi / Hindi letters fall back to Noto Sans Devanagari.
const montserrat = Montserrat({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-montserrat",
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app");
  return {
    title: { default: t("name"), template: `%s · ${t("shortName")}` },
    description: t("description"),
    applicationName: t("name"),
    // iPhone: open full screen from the home screen, with the short name under the icon.
    appleWebApp: { capable: true, title: t("shortName"), statusBarStyle: "default" },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F6F7F9" },
    { media: "(prefers-color-scheme: dark)", color: "#11141B" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  const savedTheme = (await cookies()).get(THEME_COOKIE)?.value;
  const theme = isTheme(savedTheme) && savedTheme !== "auto" ? savedTheme : undefined;

  return (
    <html lang={locale} data-theme={theme} className={`h-full antialiased ${montserrat.variable}`}>
      <body className="min-h-full">
        <NextIntlClientProvider>
          {children}
          <Toaster position="top-center" richColors closeButton />
          {/* Real speed from people's phones (Vercel → Speed Insights). No personal data. */}
          <SpeedInsights />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
