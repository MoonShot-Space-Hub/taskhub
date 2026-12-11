import "server-only";

/**
 * WhatsApp alerts via Wati (wati.io). Mirrors src/lib/push.ts: a `*Configured()`
 * gate, and a send function that never throws — every failure path (missing config,
 * a bad response, a timed-out request) just returns "failed" and logs, so a flaky or
 * unconfigured WhatsApp channel can never break the rest of an alert going out.
 *
 * The real v3 shape, confirmed 2026-12-11 against the owner's own Wati account's API
 * Documentation page: POST {base}/messageTemplates/send (base already includes
 * /api/ext/v3), a `recipients` array (one entry per phone), each with its own
 * `custom_params` — not the flat `parameters` array an earlier, v2-style guess here
 * used. Parameter names "1"/"2"/"3" match the template's {{1}}/{{2}}/{{3}}
 * placeholders, Wati's documented convention for a numbered-variable template.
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
  const digits = phone.replace(/\D/g, ""); // Wati's `target` wants digits only, no "+".
  // Everyone here is in India (owner, 2026-12-11) — stored numbers are a plain 10-digit
  // mobile number with no country code, so add it before sending. A number already
  // carrying one (11+ digits, e.g. pasted with "91" or "+91") is sent as-is.
  const target = digits.length === 10 ? `91${digits}` : digits;
  if (!target) return "failed";
  const base = process.env.WATI_API_BASE_URL!.replace(/\/$/, "");
  const siteBase = (process.env.NEXT_PUBLIC_SITE_URL || "https://mvconnect.mymoonshot.in").replace(
    /\/$/,
    "",
  );
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/messageTemplates/send`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.WATI_API_TOKEN}`,
      },
      body: JSON.stringify({
        template_name: process.env.WATI_TEMPLATE_NAME,
        broadcast_name: process.env.WATI_TEMPLATE_NAME,
        recipients: [
          {
            target,
            custom_params: [
              { name: "1", value: params.title },
              { name: "2", value: params.body },
              { name: "3", value: `${siteBase}${params.link}` },
            ],
          },
        ],
      }),
      signal: controller.signal,
    });
    const text = await res.text().catch(() => "");
    if (!res.ok) {
      console.error("WhatsApp send failed:", res.status, text);
      return "failed";
    }
    // A 200 OK here only means Wati accepted the request into its send queue —
    // actual delivery is async and only shows up in Wati's own dashboard (Campaigns /
    // Team Inbox), never in this response. Logging the body anyway (message id, any
    // immediate per-recipient rejection) since it's the only visibility `wrangler
    // tail` gives into what was actually sent.
    console.log("WhatsApp send accepted:", res.status, text);
    return "sent";
  } catch (error) {
    console.error("WhatsApp send failed:", error);
    return "failed";
  } finally {
    clearTimeout(timeout);
  }
}
