import { describe, expect, it } from "vitest";
import { matchesUsage, usageStatus } from "./team-usage";

const now = new Date("2026-11-13T08:00:00Z"); // 13 Nov, 1:30 PM India time
const row = (over: Partial<Parameters<typeof matchesUsage>[0]> = {}) => ({
  lastSeenAt: null,
  lastSignInAt: null,
  appInstalledAt: null,
  alertDevices: 0,
  ...over,
});

describe("usageStatus", () => {
  it("never signed in", () => {
    expect(usageStatus(row(), now)).toBe("never");
  });
  it("active today in India time", () => {
    // 19:00 UTC on the 12th = 00:30 on the 13th in India.
    expect(usageStatus(row({ lastSeenAt: "2026-11-12T19:00:00Z" }), now)).toBe("today");
  });
  it("this week, then not active", () => {
    expect(usageStatus(row({ lastSeenAt: "2026-11-09T06:00:00Z" }), now)).toBe("week");
    expect(usageStatus(row({ lastSeenAt: "2026-11-01T06:00:00Z" }), now)).toBe("inactive");
  });
  it("signed in but never seen since counts from the sign-in", () => {
    expect(usageStatus(row({ lastSignInAt: "2026-11-13T05:00:00Z" }), now)).toBe("today");
  });
});

describe("matchesUsage", () => {
  it("filters", () => {
    expect(matchesUsage(row(), "never", now)).toBe(true);
    expect(matchesUsage(row(), "inactive", now)).toBe(true);
    expect(matchesUsage(row({ lastSeenAt: "2026-11-13T06:00:00Z" }), "inactive", now)).toBe(false);
    expect(matchesUsage(row({ appInstalledAt: "2026-11-10T06:00:00Z" }), "noApp", now)).toBe(false);
    expect(matchesUsage(row({ alertDevices: 2 }), "noAlerts", now)).toBe(false);
    expect(matchesUsage(row(), "all", now)).toBe(true);
  });
});
