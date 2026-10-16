import "server-only";
import webpush from "web-push";

/**
 * Web Push (phone and desktop alerts). Keys come from env vars only:
 * VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto: address).
 * Make them once with `npx web-push generate-vapid-keys`.
 */

export function vapidPublicKey() {
  return process.env.VAPID_PUBLIC_KEY ?? "";
}

export function pushConfigured() {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

let configured = false;
function configure() {
  if (configured) return;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:malkansviewsubscription@gmail.com",
    process.env.VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );
  configured = true;
}

export type PushPayload = {
  title: string;
  body: string;
  url: string;
  tag: string;
  /** Number shown on the app icon. */
  badge: number;
};

/** "gone" = the device no longer accepts alerts, so its row can be removed. */
export async function sendPush(
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: PushPayload,
): Promise<"sent" | "gone" | "failed"> {
  if (!pushConfigured()) return "failed";
  configure();
  try {
    await webpush.sendNotification(subscription, JSON.stringify(payload), {
      TTL: 60 * 60 * 24,
      urgency: "high",
    });
    return "sent";
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) return "gone";
    console.error("Push failed:", status ?? error);
    return "failed";
  }
}
