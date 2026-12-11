import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendWhatsApp, waConfigured } from "./wati";

const ENV = {
  WATI_API_BASE_URL: "https://live-mt-server.wati.io/api/ext/v3",
  WATI_API_TOKEN: "test-token",
  WATI_TEMPLATE_NAME: "mv_connect_alert",
};

function stubFullEnv() {
  for (const [key, value] of Object.entries(ENV)) vi.stubEnv(key, value);
}

describe("waConfigured", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is false with no env vars set", () => {
    expect(waConfigured()).toBe(false);
  });

  it("is false when only some env vars are set", () => {
    vi.stubEnv("WATI_API_BASE_URL", ENV.WATI_API_BASE_URL);
    vi.stubEnv("WATI_API_TOKEN", ENV.WATI_API_TOKEN);
    expect(waConfigured()).toBe(false);
  });

  it("is true once every env var is set", () => {
    stubFullEnv();
    expect(waConfigured()).toBe(true);
  });
});

describe("sendWhatsApp", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    errorSpy.mockRestore();
  });

  const params = {
    title: "Vishal mentioned you in Sales",
    body: "check the numbers",
    link: "/tasks",
  };

  it("never throws, and makes no request, when not configured", async () => {
    const result = await sendWhatsApp("+911234567890", params);
    expect(result).toBe("failed");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never throws, and makes no request, when the phone is blank", async () => {
    stubFullEnv();
    const result = await sendWhatsApp("", params);
    expect(result).toBe("failed");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never throws, and makes no request, when the phone has no digits", async () => {
    stubFullEnv();
    const result = await sendWhatsApp("+-- --", params);
    expect(result).toBe("failed");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("adds India's country code to a bare 10-digit number", async () => {
    stubFullEnv();
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));

    const result = await sendWhatsApp("9370002151", params);

    expect(result).toBe("sent");
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.recipients[0].target).toBe("919370002151");
  });

  it("sends the template with the alert's own text and an absolute link, and reports sent", async () => {
    stubFullEnv();
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));

    const result = await sendWhatsApp("+91 12345 67890", params);

    expect(result).toBe("sent");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(`${ENV.WATI_API_BASE_URL}/messageTemplates/send`);
    expect(init.headers.Authorization).toBe(`Bearer ${ENV.WATI_API_TOKEN}`);
    const body = JSON.parse(init.body);
    expect(body.template_name).toBe(ENV.WATI_TEMPLATE_NAME);
    expect(body.recipients).toEqual([
      {
        target: "911234567890",
        custom_params: [
          { name: "1", value: params.title },
          { name: "2", value: params.body },
          { name: "3", value: "https://mvconnect.mymoonshot.in/tasks" },
        ],
      },
    ]);
  });

  it("reports failed, and logs, on a non-OK response", async () => {
    stubFullEnv();
    fetchMock.mockResolvedValue(new Response("bad request", { status: 400 }));

    const result = await sendWhatsApp("+911234567890", params);

    expect(result).toBe("failed");
    expect(errorSpy).toHaveBeenCalled();
  });

  it("reports failed, and logs, instead of throwing when the request errors", async () => {
    stubFullEnv();
    fetchMock.mockRejectedValue(new Error("network down"));

    const result = await sendWhatsApp("+911234567890", params);

    expect(result).toBe("failed");
    expect(errorSpy).toHaveBeenCalled();
  });
});
