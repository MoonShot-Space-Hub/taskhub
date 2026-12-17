import { describe, expect, it } from "vitest";
import { disposition, servedAs, signFileToken, verifyFileToken } from "./file-token";

const SECRET = "test-secret";
const NOW = 1_800_000_000_000;

describe("file tokens", () => {
  it("round-trips an upload token", async () => {
    const t = await signFileToken(
      { kind: "up", path: "tasks/a/b.pdf", maxBytes: 100, mime: "application/pdf", seconds: 60 },
      SECRET,
      NOW,
    );
    const v = await verifyFileToken(t, "up", SECRET, NOW + 1000);
    expect(v).toMatchObject({ path: "tasks/a/b.pdf", maxBytes: 100, mime: "application/pdf" });
  });

  it("refuses an expired, wrong-kind, tampered or foreign token", async () => {
    const t = await signFileToken({ kind: "dl", path: "x/y.png", seconds: 60 }, SECRET, NOW);
    expect(await verifyFileToken(t, "dl", SECRET, NOW + 61_000)).toBeNull();
    expect(await verifyFileToken(t, "up", SECRET, NOW)).toBeNull();
    expect(await verifyFileToken(t, "dl", "other-secret", NOW)).toBeNull();
    const [body, sig] = t.split(".");
    const forged = JSON.stringify({ kind: "dl", path: "other/file.png", exp: NOW + 60_000 });
    const forgedBody = btoa(forged).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(await verifyFileToken(`${forgedBody}.${sig}`, "dl", SECRET, NOW)).toBeNull();
    expect(await verifyFileToken(`${body}`, "dl", SECRET, NOW)).toBeNull();
    expect(await verifyFileToken("garbage", "dl", SECRET, NOW)).toBeNull();
  });

  it("refuses a path that climbs out of its folder", async () => {
    const t = await signFileToken({ kind: "dl", path: "a/../b", seconds: 60 }, SECRET, NOW);
    expect(await verifyFileToken(t, "dl", SECRET, NOW)).toBeNull();
  });
});

describe("serving", () => {
  it("opens pictures, PDFs, audio and video in place; downloads everything else", () => {
    expect(servedAs("image/png")).toEqual({ type: "image/png", inline: true });
    expect(servedAs("application/pdf")).toEqual({ type: "application/pdf", inline: true });
    expect(servedAs("audio/webm;codecs=opus").inline).toBe(true);
    expect(servedAs("text/html")).toEqual({ type: "application/octet-stream", inline: false });
    expect(servedAs("image/svg+xml").inline).toBe(false);
    expect(servedAs(undefined).inline).toBe(false);
  });

  it("writes a safe file name", () => {
    expect(disposition(false, 'Plan "v2".pdf')).toBe(
      "attachment; filename=\"Plan _v2_.pdf\"; filename*=UTF-8''Plan%20%22v2%22.pdf",
    );
    expect(disposition(true, undefined)).toBe("inline");
    expect(disposition(true, "मराठी.pdf")).toContain("filename*=UTF-8''%E0%A4");
  });
});
