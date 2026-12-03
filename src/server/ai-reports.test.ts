import { describe, expect, test } from "vitest";
import type { AccessLevel } from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createAiReport } from "./ai-reports";

function fakeActor(accessLevel: AccessLevel): CurrentEmployee {
  return {
    id: "emp-1",
    accessLevel,
    active: true,
    isHidden: false,
    teamIds: [],
    leadTeamIds: [],
    name: "Test Person",
    email: "test@example.com",
    mainTeamId: "team-1",
    language: "en",
    reportsTo: null,
    mustChangePassword: false,
    actingSuperAdmin: null,
    homeAccessLevel: null,
  };
}

describe("createAiReport", () => {
  // PR-03 (AP-001): the exact gap the production audit found — Super Admin and
  // Admin (Founder) passed the shared hasAiByLevel()/aiAllowed() check
  // unconditionally, with no ai_access row needed, even though this feature was
  // supposed to be "gone everywhere, Founder and Super Admin included."
  test.each<AccessLevel>(["SUPER_ADMIN", "FOUNDER", "MANAGER", "ADMIN", "MEMBER"])(
    "always refuses for %s — AI Reports is hard-disabled, not just hidden",
    async (accessLevel) => {
      const result = await createAiReport(fakeActor(accessLevel), {
        scope: "me",
        teamId: "",
        period: "last7",
      });
      expect(result).toEqual({ ok: false, error: "notAllowed" });
    },
  );
});
