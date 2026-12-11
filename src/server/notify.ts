import "server-only";
import { after } from "next/server";
import { getTranslations } from "next-intl/server";
import { DATE_LOCALE, DEFAULT_LOCALE, isLocale, type Locale } from "@/i18n/config";
import { createServiceClient } from "@/lib/supabase/admin";
import { planAlerts, type Alert } from "@/lib/notifications";
import { pushConfigured, sendPush } from "@/lib/push";
import { waConfigured, sendWhatsApp } from "@/lib/wati";

export type { Alert, AlertKind } from "@/lib/notifications";

type Db = ReturnType<typeof createServiceClient>;

/**
 * Tells people about something that happened: a row in their bell list (unless the
 * alert is push-only, like chat messages) and a phone/desktop alert on every device
 * where they turned alerts on. The text is written in each person's own language.
 * Never throws: a failed alert must not undo the task change that caused it.
 */
export async function notify(db: Db, actorId: string, alerts: Alert[]) {
  try {
    const planned = planAlerts(actorId, alerts);
    if (planned.length === 0) return;

    const { data: people } = await db
      .from("employees")
      .select("id, language, active, phone")
      .in("id", [...new Set(planned.map((a) => a.to))]);
    const language = new Map(
      (people ?? [])
        .filter((p) => p.active)
        .map((p) => [p.id as string, isLocale(p.language) ? p.language : DEFAULT_LOCALE]),
    );
    const phones = new Map(
      (people ?? [])
        .filter((p) => p.active && p.phone)
        .map((p) => [p.id as string, p.phone as string]),
    );

    const ready = await Promise.all(
      planned
        .filter((a) => language.has(a.to))
        .map(async (a) => ({ ...a, ...(await words(a, language.get(a.to)!)) })),
    );

    const stored = ready.filter((a) => a.store);
    if (stored.length > 0) {
      const { error } = await db.from("notifications").insert(
        stored.map((a) => ({
          employee_id: a.to,
          kind: a.kind,
          title: a.title,
          body: a.body,
          link: a.link,
          data: a.params,
        })),
      );
      if (error) console.error("Could not save notifications:", error.message);
    }

    // Phone alerts go out after the screen has answered, so nobody waits for them.
    if (pushConfigured()) {
      after(async () => {
        try {
          await pushTo(db, ready);
        } catch (error) {
          console.error("Could not send phone alerts:", error);
        }
      });
    }
    // WhatsApp alerts (Wati), same "never make anyone wait" shape as phone push —
    // only for a recipient who has a WhatsApp number saved (most people have none).
    if (waConfigured() && phones.size > 0) {
      after(async () => {
        try {
          await waTo(ready, phones);
        } catch (error) {
          console.error("Could not send WhatsApp alerts:", error);
        }
      });
    }
  } catch (error) {
    console.error("Could not notify:", error);
  }
}

async function words(alert: Alert, locale: Locale) {
  const t = await getTranslations({ locale, namespace: "notify" });
  const params = { ...alert.params };
  if (params.date) params.date = shortDate(params.date, locale);
  if (params.at) params.at = dayAndTime(params.at, locale);
  return {
    title: t(`${alert.kind}.title`, params).slice(0, 200),
    body: t(`${alert.kind}.body`, params).slice(0, 500),
  };
}

function dayAndTime(iso: string, locale: Locale) {
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime())) return iso;
  return new Intl.DateTimeFormat(DATE_LOCALE[locale], {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(instant);
}

function shortDate(iso: string, locale: Locale) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  return new Intl.DateTimeFormat(DATE_LOCALE[locale], {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}

type ReadyAlert = Alert & { title: string; body: string };

export type TestAlertResult = {
  /** How many of the person's devices got the push alert. */
  pushed: number;
  /** "skipped" when WhatsApp isn't configured, or the person has no number saved. */
  whatsapp: "sent" | "failed" | "skipped";
};

/** "Send a test alert" on the Me page — tries both phone push and WhatsApp. */
export async function sendTestAlert(employeeId: string, locale: Locale): Promise<TestAlertResult> {
  const db = createServiceClient(employeeId);
  const alert: Alert = { to: employeeId, kind: "test", link: "/me", params: {} };
  const ready = { ...alert, ...(await words(alert, locale)) };

  const pushed = pushConfigured() ? await pushTo(db, [ready]) : 0;

  let whatsapp: TestAlertResult["whatsapp"] = "skipped";
  if (waConfigured()) {
    const { data: me } = await db
      .from("employees")
      .select("phone")
      .eq("id", employeeId)
      .maybeSingle<{ phone: string }>();
    if (me?.phone) {
      whatsapp = await sendWhatsApp(me.phone, {
        title: ready.title,
        body: ready.body,
        link: ready.link,
      });
    }
  }
  return { pushed, whatsapp };
}

async function pushTo(db: Db, alerts: ReadyAlert[]) {
  const ids = [...new Set(alerts.map((a) => a.to))];
  const [{ data: devices }, unread] = await Promise.all([
    db
      .from("push_subscriptions")
      .select("id, employee_id, endpoint, p256dh, auth")
      .in("employee_id", ids),
    unreadCounts(db, ids),
  ]);
  if (!devices?.length) return 0;

  const gone: string[] = [];
  const used: string[] = [];
  await Promise.all(
    alerts.flatMap((a) =>
      devices
        .filter((d) => d.employee_id === a.to)
        .map(async (d) => {
          const result = await sendPush(
            { endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } },
            {
              title: a.title,
              body: a.body,
              url: a.link,
              tag: a.tag ?? a.kind,
              badge: unread.get(a.to) ?? 0,
            },
          );
          if (result === "gone") gone.push(d.id as string);
          if (result === "sent") used.push(d.id as string);
        }),
    ),
  );
  // Devices that no longer accept alerts (app removed, permission taken back).
  if (gone.length) await db.from("push_subscriptions").delete().in("id", gone);
  if (used.length) {
    await db
      .from("push_subscriptions")
      .update({ last_used_at: new Date().toISOString() })
      .in("id", used);
  }
  return used.length;
}

/** WhatsApp fan-out (Wati), parallel to pushTo — only recipients with a saved number. */
async function waTo(alerts: ReadyAlert[], phones: Map<string, string>) {
  await Promise.all(
    alerts
      .filter((a) => phones.has(a.to))
      .map((a) => sendWhatsApp(phones.get(a.to)!, { title: a.title, body: a.body, link: a.link })),
  );
}

/** Unread bell items per person, for the number on the app icon. */
async function unreadCounts(db: Db, ids: string[]) {
  // One count per person (the database counts; no rows come back). Before, every
  // unread alert row of every recipient was downloaded just to be counted — thousands
  // for an announcement when people never clear their bell (2026-12-01).
  const counts = new Map<string, number>();
  await Promise.all(
    [...new Set(ids)].map(async (id) => {
      const { count } = await db
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("employee_id", id)
        .is("read_at", null);
      counts.set(id, count ?? 0);
    }),
  );
  return counts;
}
