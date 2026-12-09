import { describe, expect, it } from "vitest";
import type { Person } from "./permissions";
import {
  aggregateMyStats,
  canManageStatsTemplate,
  canSeeStatsTemplate,
  canSeeTeamStats,
  canSubmitStats,
  cardFieldsFor,
  cleanStatsValues,
  connectionRate,
  missingRequiredField,
  statsFieldsSchema,
  statsKeyFromLabel,
  submittableTeamIds,
  type StatsField,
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

  it("the Super Admin submits for any team, even one they're not on", () => {
    expect(canSubmitStats(person("SUPER_ADMIN", []), "sales")).toBe(true);
    expect(canSubmitStats({ ...person("SUPER_ADMIN", []), active: false }, "sales")).toBe(false);
  });

  it("filters a team list to the ones I may submit for — a team picker in a chat not tied to one", () => {
    expect(submittableTeamIds(person("MEMBER", ["sales"]), ["sales", "content", "ads"])).toEqual([
      "sales",
    ]);
    expect(
      submittableTeamIds(person("MEMBER", ["sales"], ["ads"]), ["sales", "content", "ads"]),
    ).toEqual(["sales", "ads"]);
    expect(submittableTeamIds(person("SUPER_ADMIN", []), ["sales", "content", "ads"])).toEqual([
      "sales",
      "content",
      "ads",
    ]);
    expect(submittableTeamIds(person("FOUNDER", []), ["sales", "content"])).toEqual([]);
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

describe("cleanStatsValues", () => {
  const fields: StatsField[] = [
    {
      key: "calls_done",
      label: "Calls Done",
      type: "number",
      required: true,
      aggregation: "sum",
      showOnHome: true,
      showOnChatSummary: true,
    },
    {
      key: "source",
      label: "Source",
      type: "choice",
      required: false,
      options: ["Ads", "Website"],
      aggregation: "sum",
      showOnHome: true,
      showOnChatSummary: true,
    },
    {
      key: "notes",
      label: "Notes",
      type: "text",
      required: false,
      aggregation: "last",
      showOnHome: false,
      showOnChatSummary: false,
    },
  ];

  it("keeps an explicit zero, but drops a blank field entirely (missing, not zero)", () => {
    expect(cleanStatsValues(fields, { calls_done: "0", source: "Ads", notes: "" })).toEqual({
      ok: true,
      values: { calls_done: 0, source: "Ads" },
    });
  });
  it("drops unknown keys and trims text", () => {
    expect(cleanStatsValues(fields, { calls_done: "5", hack: "x", notes: " call back " })).toEqual({
      ok: true,
      values: { calls_done: 5, notes: "call back" },
    });
  });
  it("refuses a choice outside its options and a non-numeric number", () => {
    expect(cleanStatsValues(fields, { source: "TV" })).toEqual({ ok: false, field: "source" });
    expect(cleanStatsValues(fields, { calls_done: "abc" })).toEqual({
      ok: false,
      field: "calls_done",
    });
    expect(cleanStatsValues(fields, { calls_done: "-5" })).toEqual({
      ok: false,
      field: "calls_done",
    });
  });

  it("missingRequiredField finds the first required field with no value", () => {
    expect(missingRequiredField(fields, { source: "Ads" })).toBe("calls_done");
    expect(missingRequiredField(fields, { calls_done: 0 })).toBeNull();
  });

  it("cardFieldsFor keeps only showOnChatSummary fields that have a value, with their label", () => {
    expect(cardFieldsFor(fields, { calls_done: 5, source: "Ads", notes: "x" })).toEqual([
      { key: "calls_done", label: "Calls Done", value: 5 },
      { key: "source", label: "Source", value: "Ads" },
    ]);
  });
});

describe("aggregateMyStats", () => {
  const fields: StatsField[] = [
    {
      key: "calls_done",
      label: "Calls Done",
      type: "number",
      required: true,
      aggregation: "sum",
      showOnHome: true,
      showOnChatSummary: true,
    },
    {
      key: "connected",
      label: "Connected",
      type: "number",
      required: true,
      aggregation: "sum",
      showOnHome: true,
      showOnChatSummary: true,
    },
    {
      key: "last_outcome",
      label: "Last Outcome",
      type: "text",
      required: false,
      aggregation: "sum",
      showOnHome: true,
      showOnChatSummary: false,
    },
  ];

  it("sums a numeric field across days, one summary per campaign", () => {
    const summaries = aggregateMyStats(fields, [
      { reportingDate: "2026-12-01", campaign: "Diwali", values: { calls_done: 10, connected: 4 } },
      { reportingDate: "2026-12-02", campaign: "Diwali", values: { calls_done: 20, connected: 6 } },
      {
        reportingDate: "2026-12-01",
        campaign: "New Year",
        values: { calls_done: 5, connected: 1 },
      },
    ]);
    expect(summaries).toEqual([
      {
        campaign: "Diwali",
        totals: { calls_done: 30, connected: 10 },
        connectionRate: 10 / 30,
      },
      {
        campaign: "New Year",
        totals: { calls_done: 5, connected: 1 },
        connectionRate: 1 / 5,
      },
    ]);
  });

  it("a text field always takes the most recent day's value, never a sum", () => {
    const summaries = aggregateMyStats(fields, [
      {
        reportingDate: "2026-12-01",
        campaign: "",
        values: { calls_done: 1, connected: 1, last_outcome: "Busy" },
      },
      {
        reportingDate: "2026-12-02",
        campaign: "",
        values: { calls_done: 1, connected: 1, last_outcome: "Interested" },
      },
    ]);
    expect(summaries[0]?.totals.last_outcome).toBe("Interested");
  });

  it("leaves a field out of totals entirely when no row in range has it (missing, not zero)", () => {
    const summaries = aggregateMyStats(fields, [
      { reportingDate: "2026-12-01", campaign: "", values: { calls_done: 1 } },
    ]);
    expect(summaries[0]?.totals.connected).toBeUndefined();
    expect(summaries[0]?.connectionRate).toBeNull();
  });

  it("is empty with no rows in range", () => {
    expect(aggregateMyStats(fields, [])).toEqual([]);
  });
});
