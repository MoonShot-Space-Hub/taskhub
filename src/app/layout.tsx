import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Lora } from "next/font/google";
import { Toaster } from "sonner";
import { THEME_COOKIE, isTheme } from "@/lib/theme";
import "./globals.css";

// Owner (2026-12-12: picked from a set of font samples, "use this... bold semi bold
// and normal as per that") — Lora, a warmer, more elegant serif than the earlier
// Montserrat, for a more premium/executive feel. Self-hosted by Next.js, no Google
// requests from phones. Weights 400/500/600/700 cover the app's existing
// font-normal/font-medium/font-semibold/font-bold Tailwind classes with no per-
// component changes needed — each class just renders in its matching Lora weight now.
const lora = Lora({
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "600", "700"],
  variable: "--font-lora",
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
  // No pinch-zoom on phones: it made screens jitter (owner, 2026-12-18).
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#FFFFFF",
};

// Pages outside the signed-in app (sign-in, change-password, not-allowed, auth/callback)
// only ever need these — kept small on purpose. Sending the whole ~120 KB message file
// to every page, including the one every visitor hits first, was costing real CPU time
// on every request (found diagnosing Cloudflare's CPU-time limit, owner, 2026-11-26).
// The signed-in app gets the full set from its own layout instead.
const PUBLIC_NAMESPACES = ["common", "errors", "signIn", "changePassword"] as const;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  const savedTheme = (await cookies()).get(THEME_COOKIE)?.value;
  // Light unless the person picked Dark, or Auto (follow the phone), in Me.
  const saved = isTheme(savedTheme) ? savedTheme : "light";
  const theme = saved === "auto" ? undefined : saved;
  const allMessages = await getMessages();
  const messages = Object.fromEntries(PUBLIC_NAMESPACES.map((key) => [key, allMessages[key]]));
  // Vercel sets this automatically; Cloudflare doesn't, and has no endpoint for this
  // script, so every page there logged a harmless but noisy 404 for it.
  const onVercel = Boolean(process.env.VERCEL);

  return (
    <html lang={locale} data-theme={theme} className={`h-full antialiased ${lora.variable}`}>
      <body className="min-h-full">
        {/* Installed computer app without a title bar: a thin strip to drag the window by. */}
        <div className="wco-drag" aria-hidden />
        <NextIntlClientProvider messages={messages}>
          {children}
          <Toaster position="top-center" richColors closeButton />
          {/* Real speed from people's phones (Vercel → Speed Insights). No personal data. */}
          {onVercel && <SpeedInsights />}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
