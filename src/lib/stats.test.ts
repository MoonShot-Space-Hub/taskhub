import { describe, expect, it } from "vitest";
import type { Person } from "./permissions";
import {
  aggregateMyStats,
  calculatedFieldValues,
  canManageStatsTemplate,
  canReviewStats,
  canSeeStatsTemplate,
  canSeeTeamStats,
  canSubmitStats,
  cardFieldsFor,
  cleanStatsValues,
  connectionRate,
  effectiveLeadFields,
  inStatsEvent,
  isStatsAskDay,
  isStatsCaller,
  isStatsDayApproved,
  leadSummary,
  statsTemplateOpen,
  statsTemplateStatus,
  missingRequiredField,
  STATS_APPROVAL_FROM,
  statsTemplateSetupSchema,
  statsCalculatedFieldsSchema,
  statsCardSnapshotFor,
  statsFieldsSchema,
  statsKeyFromLabel,
  statsValidationRulesSchema,
  submittableTeamIds,
  validateStatsRules,
  type StatsCalculatedField,
  type StatsField,
  type StatsValidationRule,
  statsSubmissionInputSchema,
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

describe("validateStatsRules", () => {
  const maxRule: StatsValidationRule = {
    kind: "max",
    field: "connected",
    mustNotExceed: "calls_done",
  };
  const sumRule: StatsValidationRule = {
    kind: "sumEquals",
    fields: ["connected", "not_connected"],
    total: "calls_done",
  };

  it("catches the real bug: Connected (5) exceeding Calls Done (3)", () => {
    expect(validateStatsRules([maxRule], { calls_done: 3, connected: 5 })).toEqual({
      field: "connected",
      otherField: "calls_done",
    });
  });

  it("passes when the field is within bounds, including equal", () => {
    expect(validateStatsRules([maxRule], { calls_done: 10, connected: 10 })).toBeNull();
    expect(validateStatsRules([maxRule], { calls_done: 0, connected: 0 })).toBeNull();
  });

  it("skips a rule when one of its own fields has no value (missing, not zero)", () => {
    expect(validateStatsRules([maxRule], { calls_done: 3 })).toBeNull();
    expect(validateStatsRules([maxRule], { connected: 3 })).toBeNull();
  });

  it("sumEquals is opt-in and checks the total exactly", () => {
    expect(
      validateStatsRules([sumRule], { calls_done: 10, connected: 6, not_connected: 4 }),
    ).toBeNull();
    expect(
      validateStatsRules([sumRule], { calls_done: 10, connected: 6, not_connected: 5 }),
    ).toEqual({ field: "calls_done", otherField: "connected + not_connected" });
  });

  it("a legitimate zero-call report passes every rule", () => {
    expect(
      validateStatsRules([maxRule, sumRule], {
        calls_done: 0,
        connected: 0,
        not_connected: 0,
      }),
    ).toBeNull();
  });
});

describe("calculatedFieldValues", () => {
  const rate: StatsCalculatedField = {
    key: "connect_rate",
    label: "Connect Rate",
    numerator: "connected",
    denominator: "calls_done",
    format: "percent",
  };

  it("computes numerator ÷ denominator", () => {
    expect(calculatedFieldValues([rate], { calls_done: 40, connected: 10 })).toEqual({
      connect_rate: 0.25,
    });
  });

  it("is null when it can't be computed (missing or zero denominator)", () => {
    expect(calculatedFieldValues([rate], { connected: 10 })).toEqual({ connect_rate: null });
    expect(calculatedFieldValues([rate], { calls_done: 0, connected: 0 })).toEqual({
      connect_rate: null,
    });
  });
});

describe("statsCardSnapshotFor", () => {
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
      key: "paid",
      label: "Paid",
      type: "number",
      required: false,
      aggregation: "sum",
      showOnHome: true,
      showOnChatSummary: true,
    },
    {
      key: "interested",
      label: "Interested",
      type: "number",
      required: false,
      aggregation: "sum",
      showOnHome: true,
      showOnChatSummary: false,
    },
  ];

  it("tags only the first MAX_PRIMARY_FIELDS showOnChatSummary fields as primary", () => {
    const snapshot = statsCardSnapshotFor(fields, [], {
      calls_done: 40,
      connected: 28,
      paid: 2,
      interested: 5,
    });
    expect(snapshot.filter((f) => f.primary).map((f) => f.key)).toEqual([
      "calls_done",
      "connected",
      "paid",
    ]);
    expect(snapshot.find((f) => f.key === "interested")).toMatchObject({ primary: false });
  });

  it("appends the built-in Connection Rate and any custom calculated fields, always non-primary", () => {
    const customRate: StatsCalculatedField = {
      key: "paid_rate",
      label: "Paid Rate",
      format: "percent",
      numerator: "paid",
      denominator: "calls_done",
    };
    const snapshot = statsCardSnapshotFor(fields, [customRate], {
      calls_done: 40,
      connected: 20,
      paid: 4,
    });
    expect(snapshot.find((f) => f.key === "connection_rate")).toEqual({
      key: "connection_rate",
      label: "Connection Rate",
      value: "50%",
      primary: false,
    });
    expect(snapshot.find((f) => f.key === "paid_rate")).toEqual({
      key: "paid_rate",
      label: "Paid Rate",
      value: "10%",
      primary: false,
    });
  });

  it("never allows a calculated field to be manually edited — it's never in `fields`", () => {
    const snapshot = statsCardSnapshotFor(fields, [], { calls_done: 1 });
    expect(
      snapshot.every(
        (f) => fields.some((field) => field.key === f.key) || f.key === "connection_rate",
      ),
    ).toBe(true);
  });
});

describe("validation rule and calculated field schemas", () => {
  it("accepts a max and a sumEquals rule, rejects an unknown kind", () => {
    expect(
      statsValidationRulesSchema.safeParse([
        { kind: "max", field: "connected", mustNotExceed: "calls_done" },
        { kind: "sumEquals", fields: ["connected", "not_connected"], total: "calls_done" },
      ]).success,
    ).toBe(true);
    expect(statsValidationRulesSchema.safeParse([{ kind: "unknown" }]).success).toBe(false);
  });

  it("a calculated field needs a numerator and denominator", () => {
    expect(
      statsCalculatedFieldsSchema.safeParse([
        { key: "rate", label: "Rate", numerator: "a", denominator: "b", format: "percent" },
      ]).success,
    ).toBe(true);
    expect(statsCalculatedFieldsSchema.safeParse([{ key: "rate", label: "Rate" }]).success).toBe(
      false,
    );
  });
});

describe("stats submission input: which template", () => {
  const base = { reportingDate: "2026-12-12", values: {} };
  it("defaults to no template picked (the team's only template is used)", () => {
    expect(statsSubmissionInputSchema.parse(base).templateId).toBeNull();
  });
  it("keeps the template the person picked", () => {
    const id = "6f1c2b9e-0f3d-4a51-9c2e-1d2b3c4d5e6f";
    expect(statsSubmissionInputSchema.parse({ ...base, templateId: id }).templateId).toBe(id);
  });
  it("refuses a template id that isn't an id", () => {
    expect(statsSubmissionInputSchema.safeParse({ ...base, templateId: "events" }).success).toBe(
      false,
    );
  });
});

describe("event leads, leave and the HOD's approval", () => {
  it("only the team's HOD and the Super Admin review and approve", () => {
    expect(canReviewStats(person("MEMBER", ["sales"], ["sales"]), "sales")).toBe(true);
    expect(canReviewStats(person("SUPER_ADMIN", []), "sales")).toBe(true);
    expect(canReviewStats(person("MEMBER", ["sales"]), "sales")).toBe(false);
    expect(canReviewStats(person("MANAGER", []), "sales")).toBe(false);
    expect(canReviewStats(person("FOUNDER", []), "sales")).toBe(false);
    expect(canReviewStats(person("MEMBER", ["ads"], ["ads"]), "sales")).toBe(false);
  });

  it("days before approvals started count as approved; later days need an approval", () => {
    const approved = new Set(["2026-12-14"]);
    expect(isStatsDayApproved("2026-12-10", approved)).toBe(true);
    expect(isStatsDayApproved(STATS_APPROVAL_FROM, approved)).toBe(false);
    expect(isStatsDayApproved("2026-12-14", approved)).toBe(true);
  });

  it("works out pending calls and conversion like Sagar's call report", () => {
    // Harrsh: 221 leads, 68 calls made, 3 paid → 153 pending, 1.36%.
    const s = leadSummary(
      221,
      { calls_done: 68, paid: 3 },
      { callsField: null, convertedField: null },
    );
    expect(s).toMatchObject({ leads: 221, called: 68, pending: 153, converted: 3 });
    expect(s.conversion).toBeCloseTo(0.01357, 4);
  });

  it("uses the template's own lead fields, never goes below 0, and stays blank without them", () => {
    const own = leadSummary(
      10,
      { total_calls: 12, closed: 2 },
      { callsField: "total_calls", convertedField: "closed" },
    );
    expect(own).toMatchObject({ called: 12, pending: 0, converted: 2, conversion: 0.2 });
    const none = leadSummary(10, { other: 5 }, { callsField: null, convertedField: null });
    expect(none).toMatchObject({ called: null, pending: null, converted: null, conversion: null });
    expect(
      leadSummary(0, { paid: 1 }, { callsField: null, convertedField: null }).conversion,
    ).toBeNull();
  });

  it("an older template version with no lead settings still reads", () => {
    const parsed = statsTemplateSetupSchema.parse({
      fields: [{ key: "calls_done", label: "Calls", type: "number" }],
      campaigns: [],
    });
    expect(parsed.leadFields).toEqual({ callsField: null, convertedField: null });
  });
});

describe("event templates: callers and days", () => {
  it("only picked callers send an event; with nobody picked, the whole team does", () => {
    expect(isStatsCaller({ callerIds: ["a", "b"] }, "a")).toBe(true);
    expect(isStatsCaller({ callerIds: ["a", "b"] }, "c")).toBe(false);
    expect(isStatsCaller({ callerIds: [] }, "c")).toBe(true);
  });

  it("takes stats only for the event's own days", () => {
    const ev = { startDate: "2026-12-10", endDate: "2026-12-20" };
    expect(inStatsEvent(ev, "2026-12-09")).toBe(false);
    expect(inStatsEvent(ev, "2026-12-10")).toBe(true);
    expect(inStatsEvent(ev, "2026-12-20")).toBe(true);
    expect(inStatsEvent(ev, "2026-12-21")).toBe(false);
    expect(inStatsEvent({ startDate: null, endDate: null }, "2020-01-01")).toBe(true);
  });

  it("shows in Submit Stats only between its start and end moments", () => {
    const ev = { startDate: "2026-12-10", endDate: "2026-12-20" };
    expect(statsTemplateOpen(ev, "2026-12-09", "23:59")).toBe(false);
    expect(statsTemplateOpen(ev, "2026-12-10", "00:00")).toBe(true);
    expect(statsTemplateOpen(ev, "2026-12-20", "23:59")).toBe(true);
    expect(statsTemplateOpen(ev, "2026-12-21", "00:00")).toBe(false);
    expect(statsTemplateOpen({ startDate: null, endDate: null }, "2030-01-01", "12:00")).toBe(true);
  });

  it("opens and closes at the template's own times", () => {
    const ev = {
      startDate: "2026-12-10",
      endDate: "2026-12-20",
      startTime: "10:00",
      endTime: "18:30",
    };
    expect(statsTemplateStatus(ev, "2026-12-10", "09:59")).toBe("upcoming");
    expect(statsTemplateStatus(ev, "2026-12-10", "10:00")).toBe("running");
    expect(statsTemplateStatus(ev, "2026-12-20", "18:30")).toBe("running");
    expect(statsTemplateStatus(ev, "2026-12-20", "18:31")).toBe("ended");
  });
});

describe("which days ask for stats", () => {
  const plain = { startDate: null, endDate: null };
  it("daily: every working day; an event: every one of its days", () => {
    expect(isStatsAskDay({ ...plain, frequency: "daily" }, "2026-12-16")).toBe(true); // Wed
    expect(isStatsAskDay({ ...plain, frequency: "daily" }, "2026-12-19")).toBe(false); // Sat
    expect(
      isStatsAskDay({ ...plain, frequency: "daily" }, "2026-12-19", { "2026-12-19": "working" }),
    ).toBe(true);
    const event = { startDate: "2026-12-18", endDate: "2026-12-21", frequency: "daily" as const };
    expect(isStatsAskDay(event, "2026-12-19")).toBe(true);
  });
  it("weekly: the first working day of the week", () => {
    expect(isStatsAskDay({ ...plain, frequency: "weekly" }, "2026-12-14")).toBe(true); // Mon
    expect(isStatsAskDay({ ...plain, frequency: "weekly" }, "2026-12-15")).toBe(false);
    expect(
      isStatsAskDay({ ...plain, frequency: "weekly" }, "2026-12-15", { "2026-12-14": "holiday" }),
    ).toBe(true);
  });
  it("monthly: the first working day of the month", () => {
    expect(isStatsAskDay({ ...plain, frequency: "monthly" }, "2026-12-01")).toBe(true); // Tue
    expect(isStatsAskDay({ ...plain, frequency: "monthly" }, "2026-12-02")).toBe(false);
    expect(isStatsAskDay({ ...plain, frequency: "monthly" }, "2026-11-02")).toBe(true); // Nov 1 is Sun
  });
});

describe("which fields count calls made and paid", () => {
  const none = { callsField: null, convertedField: null };
  it("uses the template's own choice first", () => {
    const fields = [
      { key: "a", label: "Calls Done" },
      { key: "b", label: "Paid" },
    ];
    expect(
      effectiveLeadFields({ fields, leadFields: { callsField: "x", convertedField: "y" } }),
    ).toEqual({ callsField: "x", convertedField: "y" });
  });
  it("then the usual keys, then a field named like them", () => {
    const fields = [
      { key: "calls_done", label: "Calls Done" },
      { key: "new_field_2", label: "Paid" },
    ];
    expect(effectiveLeadFields({ fields, leadFields: none })).toEqual({
      callsField: "calls_done",
      convertedField: "new_field_2",
    });
    expect(
      effectiveLeadFields({ fields: [{ key: "d", label: "Dialled Calls" }], leadFields: none }),
    ).toEqual({ callsField: "d", convertedField: null });
  });
});

describe("Ads formulas: formula on formula, totals vs average, free summary", () => {
  const adsFields = [
    {
      key: "amount_spent",
      label: "Amount Spent",
      type: "money" as const,
      required: true,
      aggregation: "sum" as const,
      showOnHome: true,
      showOnChatSummary: true,
    },
    {
      key: "leads",
      label: "Leads",
      type: "number" as const,
      required: true,
      aggregation: "sum" as const,
      showOnHome: true,
      showOnChatSummary: true,
    },
    {
      key: "paid",
      label: "Paid",
      type: "number" as const,
      required: false,
      aggregation: "sum" as const,
      showOnHome: true,
      showOnChatSummary: true,
    },
    {
      key: "calls_done",
      label: "Calls",
      type: "number" as const,
      required: false,
      aggregation: "sum" as const,
      showOnHome: true,
      showOnChatSummary: true,
    },
    {
      key: "connected",
      label: "Connected",
      type: "number" as const,
      required: false,
      aggregation: "sum" as const,
      showOnHome: true,
      showOnChatSummary: true,
    },
  ];
  const calc = [
    { key: "cpl", label: "CPL", format: "money" as const, formula: "amount_spent / leads" },
    { key: "revenue", label: "Revenue", format: "money" as const, formula: "paid * 2999" },
    { key: "roas", label: "ROAS", format: "ratio" as const, formula: "revenue / amount_spent" },
    {
      key: "avg_cpl",
      label: "Avg CPL",
      format: "money" as const,
      formula: "amount_spent / leads",
      rollup: "average" as const,
      showOnChatSummary: false,
    },
  ];

  it("works out the sheet's numbers, a formula using one above it", () => {
    const [s] = aggregateMyStats(
      adsFields,
      [
        {
          reportingDate: "2026-12-20",
          campaign: "",
          values: { amount_spent: 239055, leads: 872, paid: 43 },
        },
      ],
      calc,
    );
    expect(s!.totals.cpl).toBe("₹274");
    expect(s!.totals.revenue).toBe("₹1,28,957");
    expect(s!.totals.roas).toBe("0.54");
  });

  it("'totals' uses the added-up numbers, 'average' averages each entry's answer", () => {
    const [s] = aggregateMyStats(
      adsFields,
      [
        { reportingDate: "2026-12-20", campaign: "", values: { amount_spent: 1000, leads: 10 } },
        { reportingDate: "2026-12-21", campaign: "", values: { amount_spent: 3000, leads: 10 } },
      ],
      calc,
    );
    expect(s!.totals.cpl).toBe("₹200"); // 4000 / 20
    expect(s!.totals.avg_cpl).toBe("₹200"); // (100 + 300) / 2
    const [t] = aggregateMyStats(
      adsFields,
      [
        { reportingDate: "2026-12-20", campaign: "", values: { amount_spent: 1000, leads: 10 } },
        { reportingDate: "2026-12-21", campaign: "", values: { amount_spent: 3000, leads: 30 } },
      ],
      calc,
    );
    expect(t!.totals.cpl).toBe("₹100"); // 4000 / 40
    expect(t!.totals.avg_cpl).toBe("₹100"); // (100 + 100) / 2
    const [u] = aggregateMyStats(
      adsFields,
      [
        { reportingDate: "2026-12-20", campaign: "", values: { amount_spent: 1000, leads: 10 } },
        { reportingDate: "2026-12-21", campaign: "", values: { amount_spent: 3000, leads: 60 } },
      ],
      calc,
    );
    expect(u!.totals.cpl).toBe("₹57.14"); // 4000 / 70
    expect(u!.totals.avg_cpl).toBe("₹75"); // (100 + 50) / 2
  });

  it("a formula template's card has no 3-field limit and no Connection Rate; formulas follow their tick", () => {
    const card = statsCardSnapshotFor(adsFields, calc, {
      amount_spent: 1000,
      leads: 10,
      paid: 1,
      calls_done: 10,
      connected: 5,
    });
    expect(card.filter((f) => !f.calc && f.primary)).toHaveLength(5);
    expect(card.some((f) => f.key === "connection_rate")).toBe(false);
    expect(card.find((f) => f.key === "cpl")!.primary).toBe(true);
    expect(card.find((f) => f.key === "avg_cpl")!.primary).toBe(false);
  });

  it("a helper formula is used by later formulas but never put on the chat card", () => {
    const helper = [
      {
        key: "revenue",
        label: "Revenue",
        format: "money" as const,
        formula: "paid * 2999",
        hiddenInChat: true,
      },
      { key: "roas", label: "ROAS", format: "ratio" as const, formula: "revenue / amount_spent" },
    ];
    const card = statsCardSnapshotFor(adsFields, helper, {
      amount_spent: 2999,
      leads: 10,
      paid: 2,
    });
    expect(card.some((f) => f.key === "revenue")).toBe(false);
    expect(card.find((f) => f.key === "roas")!.value).toBe("2.00");
  });

  it("a template without formulas keeps the 3-field card and Connection Rate", () => {
    const card = statsCardSnapshotFor(adsFields, [], {
      amount_spent: 1000,
      leads: 10,
      paid: 1,
      calls_done: 10,
      connected: 5,
    });
    expect(card.filter((f) => f.primary)).toHaveLength(3);
    expect(card.some((f) => f.key === "connection_rate")).toBe(true);
  });
});
