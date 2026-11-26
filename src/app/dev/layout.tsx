import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";

// Dev-only pages (not shown in production, see dev/ui/page.tsx) use components from
// the main app (Stamp, etc.) that need the full message set, not the small public
// slice the root layout sends by default (owner, 2026-11-26).
export default async function DevLayout({ children }: LayoutProps<"/dev">) {
  const messages = await getMessages();
  return <NextIntlClientProvider messages={messages}>{children}</NextIntlClientProvider>;
}
