import { describe, expect, it } from "vitest";
import { canAskAiAccess, canDecideAiAccess, canUseAi, hasAiByLevel } from "./ai-access";
import type { AccessLevel } from "./permissions";

const who = (accessLevel: AccessLevel, active = true) => ({ accessLevel, active });

describe("AI access", () => {
  it("Super Admin and Admins have AI without asking", () => {
    for (const level of ["SUPER_ADMIN", "FOUNDER"] as const) {
      expect(hasAiByLevel(who(level))).toBe(true);
      expect(canUseAi(who(level), [], "ai")).toBe(true);
      expect(canUseAi(who(level), [], "reports")).toBe(true);
      expect(canAskAiAccess(who(level))).toBe(false);
    }
  });

  it("everyone else needs a grant for that kind", () => {
    for (const level of ["MANAGER", "ADMIN", "MEMBER"] as const) {
      expect(canUseAi(who(level), [], "ai")).toBe(false);
      expect(canUseAi(who(level), ["ai"], "ai")).toBe(true);
      expect(canUseAi(who(level), ["ai"], "reports")).toBe(false);
      expect(canUseAi(who(level), ["reports"], "reports")).toBe(true);
      expect(canAskAiAccess(who(level))).toBe(true);
    }
  });

  it("switched-off people and the system account get nothing", () => {
    expect(canUseAi(who("SUPER_ADMIN", false), [], "ai")).toBe(false);
    expect(canUseAi(who("MEMBER", false), ["ai"], "ai")).toBe(false);
    expect(canAskAiAccess(who("SYSTEM"))).toBe(false);
  });

  it("only the Super Admin decides", () => {
    expect(canDecideAiAccess(who("SUPER_ADMIN"))).toBe(true);
    for (const level of ["FOUNDER", "MANAGER", "ADMIN", "MEMBER", "SYSTEM"] as const)
      expect(canDecideAiAccess(who(level))).toBe(false);
    expect(canDecideAiAccess(who("SUPER_ADMIN", false))).toBe(false);
  });
});
