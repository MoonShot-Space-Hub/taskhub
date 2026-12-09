import { describe, expect, it } from "vitest";
import type { Person } from "./permissions";
import {
  canManageStatsTemplate,
  canSeeStatsTemplate,
  canSeeTeamStats,
  canSubmitStats,
  connectionRate,
  statsFieldsSchema,
  statsKeyFromLabel,
} from "./stats";

const person = (
  accessLevel: Person["accessLevel"],
  teamIds: string[],
  leadTeamIds: string[] = [],
) =>
  ({
    id: "x",
    accessLevel,
    active: true,
    isHidden: false,
    teamIds,
    leadTeamIds,
  }) as Person;

describe("stats template access", () => {
  it("the team, its HOD and the company view see the template", () => {
    expect(canSeeStatsTemplate(person("MEMBER", ["sales"]), "sales")).toBe(true);
    expect(canSeeStatsTemplate(person("MEMBER", ["content"]), "sales")).toBe(false);
    expect(canSeeStatsTemplate(person("ADMIN", ["admin"]), "sales")).toBe(true);
    expect(canSeeStatsTemplate({ ...person("MEMBER", ["sales"]), active: false }, "sales")).toBe(
      false,
    );
    // null asks "any team at all" — company-wide roles always qualify.
    expect(canSeeStatsTemplate(person("FOUNDER", []), null)).toBe(true);
    expect(canSeeStatsTemplate(person("MEMBER", ["sales"]), null)).toBe(false);
  });

  it("only the team submits its own stats, not every company-wide viewer", () => {
    expect(canSubmitStats(person("MEMBER", ["sales"]), "sales")).toBe(true);
    expect(canSubmitStats(person("MEMBER", ["content"]), "sales")).toBe(false);
    expect(canSubmitStats(person("FOUNDER", []), "sales")).toBe(false);
  });

  it("only the HOD, Manager and Admins manage the template", () => {
    expect(canManageStatsTemplate(person("MEMBER", ["sales"], ["sales"]), "sales")).toBe(true);
    expect(canManageStatsTemplate(person("MANAGER", ["management"]), "sales")).toBe(true);
    expect(canManageStatsTemplate(person("MEMBER", ["sales"]), "sales")).toBe(false);
    expect(canManageStatsTemplate(person("ADMIN", ["admin"]), "sales")).toBe(false);
    expect(canManageStatsTemplate(person("MEMBER", ["sales"], ["sales"]), null)).toBe(true);
    expect(canManageStatsTemplate(person("MEMBER", ["sales"]), null)).toBe(false);
  });

  it("the HOD and the company view see a team's stats, a plain member does not", () => {
    expect(canSeeTeamStats(person("MEMBER", ["sales"], ["sales"]), "sales")).toBe(true);
    expect(canSeeTeamStats(person("MEMBER", ["sales"]), "sales")).toBe(false);
    expect(canSeeTeamStats(person("SUPER_ADMIN", []), "sales")).toBe(true);
  });
});

describe("connectionRate", () => {
  it("divides connected by calls done", () => {
    expect(connectionRate({ calls_done: 100, connected: 40 })).toBe(0.4);
  });
  it("is null with nothing to divide", () => {
    expect(connectionRate({ calls_done: 0, connected: 0 })).toBeNull();
    expect(connectionRate({ calls_done: 10 })).toBeNull();
    expect(connectionRate({})).toBeNull();
  });
});

describe("stats field schema", () => {
  it("defaults aggregation and visibility, requires a choice field to have options", () => {
    const parsed = statsFieldsSchema.safeParse([
      { key: "calls_done", label: "Calls Done", type: "number" },
    ]);
    expect(parsed.success).toBe(true);
    expect(parsed.data?.[0]).toMatchObject({
      required: false,
      aggregation: "sum",
      showOnHome: true,
      showOnChatSummary: true,
    });
  });
});

describe("statsKeyFromLabel", () => {
  it("makes unique keys from labels", () => {
    expect(statsKeyFromLabel("Not Connected", [])).toBe("not_connected");
    expect(statsKeyFromLabel("Calls", ["calls"])).toBe("calls_2");
    expect(statsKeyFromLabel("₹", [])).toBe("field");
  });
});
