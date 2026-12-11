import "server-only";

/**
 * WhatsApp alerts via Wati (wati.io). Mirrors src/lib/push.ts: a `*Configured()`
 * gate, and a send function that never throws — every failure path (missing config,
 * a bad response, a timed-out request) just returns "failed" and logs, so a flaky or
 * unconfigured WhatsApp channel can never break the rest of an alert going out.
 *
 * The exact request shape below (POST .../api/v2/sendTemplateMessage?whatsappNumber=
 * ..., a `parameters` array of {name, value}) is the most commonly documented Wati
 * shape, but Wati's own docs differ across API versions/tenants — confirm this
 * against the real account's own "API Documentation" page before relying on it.
 */
export function waConfigured() {
  return Boolean(
    process.env.WATI_API_BASE_URL && process.env.WATI_API_TOKEN && process.env.WATI_TEMPLATE_NAME,
  );
}

const TIMEOUT_MS = 8_000;

export async function sendWhatsApp(
  phone: string,
  params: { title: string; body: string; link: string },
): Promise<"sent" | "failed"> {
  if (!waConfigured() || !phone) return "failed";
  const base = process.env.WATI_API_BASE_URL!.replace(/\/$/, "");
  const siteBase = (process.env.NEXT_PUBLIC_SITE_URL || "https://mvconnect.mymoonshot.in").replace(
    /\/$/,
    "",
  );
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(
      `${base}/api/v2/sendTemplateMessage?whatsappNumber=${encodeURIComponent(phone)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.WATI_API_TOKEN}`,
        },
        body: JSON.stringify({
          template_name: process.env.WATI_TEMPLATE_NAME,
          broadcast_name: process.env.WATI_TEMPLATE_NAME,
          parameters: [
            { name: "1", value: params.title },
            { name: "2", value: params.body },
            { name: "3", value: `${siteBase}${params.link}` },
          ],
        }),
        signal: controller.signal,
      },
    );
    if (!res.ok) {
      console.error("WhatsApp send failed:", res.status, await res.text().catch(() => ""));
      return "failed";
    }
    return "sent";
  } catch (error) {
    console.error("WhatsApp send failed:", error);
    return "failed";
  } finally {
    clearTimeout(timeout);
  }
}
