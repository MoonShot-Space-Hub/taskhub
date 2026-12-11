import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Alert } from "@/lib/notifications";

const afterCallbacks: Array<() => Promise<void>> = [];
vi.mock("next/server", () => ({
  after: (fn: () => Promise<void>) => {
    afterCallbacks.push(fn);
  },
}));

vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string, params?: Record<string, string>) =>
    `${key}|${JSON.stringify(params ?? {})}`,
}));

vi.mock("@/lib/push", () => ({
  pushConfigured: () => false,
  sendPush: vi.fn(),
}));

const sendWhatsApp = vi.fn().mockResolvedValue("sent");
let whatsAppOn = true;
vi.mock("@/lib/wati", () => ({
  waConfigured: () => whatsAppOn,
  sendWhatsApp: (...args: unknown[]) => sendWhatsApp(...args),
}));

const { notify } = await import("./notify");

type Person = { id: string; language: string; active: boolean; phone: string };

function fakeDb(people: Person[]) {
  return {
    from(table: string) {
      if (table === "employees") {
        return { select: () => ({ in: async () => ({ data: people }) }) };
      }
      if (table === "notifications") {
        return { insert: async () => ({ error: null }) };
      }
      throw new Error(`notify.test.ts: unexpected table "${table}"`);
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

async function runAfterCallbacks() {
  await Promise.all(afterCallbacks.splice(0).map((fn) => fn()));
}

describe("notify — WhatsApp fan-out", () => {
  beforeEach(() => {
    afterCallbacks.length = 0;
    sendWhatsApp.mockClear();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("sends WhatsApp only to a recipient who has a phone number saved", async () => {
    const people: Person[] = [
      { id: "with-phone", language: "en", active: true, phone: "+911234567890" },
      { id: "no-phone", language: "en", active: true, phone: "" },
    ];
    const alerts: Alert[] = [
      {
        to: "with-phone",
        kind: "mention",
        link: "/messages/1",
        params: { from: "Vishal", text: "hi" },
      },
      {
        to: "no-phone",
        kind: "mention",
        link: "/messages/1",
        params: { from: "Vishal", text: "hi" },
      },
    ];

    await notify(fakeDb(people), "actor", alerts);
    await runAfterCallbacks();

    expect(sendWhatsApp).toHaveBeenCalledTimes(1);
    expect(sendWhatsApp).toHaveBeenCalledWith(
      "+911234567890",
      expect.objectContaining({ link: "/messages/1" }),
    );
  });

  it("never attempts WhatsApp when Wati isn't configured", async () => {
    whatsAppOn = false;
    const people: Person[] = [
      { id: "with-phone", language: "en", active: true, phone: "+911234567890" },
    ];
    const alerts: Alert[] = [
      {
        to: "with-phone",
        kind: "mention",
        link: "/messages/1",
        params: { from: "Vishal", text: "hi" },
      },
    ];

    await notify(fakeDb(people), "actor", alerts);
    await runAfterCallbacks();

    expect(sendWhatsApp).not.toHaveBeenCalled();
    whatsAppOn = true;
  });

  it("never throws even if the WhatsApp send rejects", async () => {
    sendWhatsApp.mockRejectedValueOnce(new Error("boom"));
    const people: Person[] = [
      { id: "with-phone", language: "en", active: true, phone: "+911234567890" },
    ];
    const alerts: Alert[] = [
      {
        to: "with-phone",
        kind: "mention",
        link: "/messages/1",
        params: { from: "Vishal", text: "hi" },
      },
    ];

    await expect(notify(fakeDb(people), "actor", alerts)).resolves.toBeUndefined();
    await expect(runAfterCallbacks()).resolves.toBeUndefined();
  });
});
