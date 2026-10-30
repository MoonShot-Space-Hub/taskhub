import { describe, expect, it } from "vitest";
import type { Person } from "./permissions";
import {
  canSetUpTracker,
  canUseTracker,
  cleanValues,
  isOpenStage,
  keyFromLabel,
  type TrackerField,
} from "./trackers";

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
    mainTeamId: teamIds[0] ?? "",
    teamIds,
    leadTeamIds,
  }) as Person;

describe("tracker access", () => {
  it("the team and leaders use it; other teams do not", () => {
    expect(canUseTracker(person("MEMBER", ["sales"]), "sales")).toBe(true);
    expect(canUseTracker(person("MEMBER", ["content"]), "sales")).toBe(false);
    expect(canUseTracker(person("ADMIN", ["admin"]), "sales")).toBe(true);
    expect(canUseTracker({ ...person("MEMBER", ["sales"]), active: false }, "sales")).toBe(false);
  });
  it("only the HOD, Manager and Admins set it up", () => {
    expect(canSetUpTracker(person("MEMBER", ["sales"], ["sales"]), "sales")).toBe(true);
    expect(canSetUpTracker(person("MANAGER", ["management"]), "sales")).toBe(true);
    expect(canSetUpTracker(person("MEMBER", ["sales"]), "sales")).toBe(false);
    expect(canSetUpTracker(person("ADMIN", ["admin"]), "sales")).toBe(false);
  });
});

describe("cleanValues", () => {
  const fields: TrackerField[] = [
    { key: "city", label: "City", type: "text" },
    { key: "value", label: "Value", type: "money" },
    { key: "source", label: "Source", type: "choice", options: ["Ads", "Website"] },
    { key: "next", label: "Next", type: "date" },
    { key: "link", label: "Link", type: "link" },
  ];
  it("keeps known boxes, turns money into numbers and drops empty ones", () => {
    expect(
      cleanValues(fields, { city: " Pune ", value: "₹25,000", source: "Ads", next: "", hack: "x" }),
    ).toEqual({ ok: true, values: { city: "Pune", value: 25000, source: "Ads" } });
  });
  it("refuses wrong choices, dates and links", () => {
    expect(cleanValues(fields, { source: "TV" })).toEqual({ ok: false, field: "source" });
    expect(cleanValues(fields, { next: "tomorrow" })).toEqual({ ok: false, field: "next" });
    expect(cleanValues(fields, { link: "javascript:alert(1)" })).toEqual({
      ok: false,
      field: "link",
    });
    expect(cleanValues(fields, { value: "abc" })).toEqual({ ok: false, field: "value" });
  });
});

describe("tracker helpers", () => {
  it("knows the final columns", () => {
    const tracker = {
      stages: [
        { key: "new", label: "New" },
        { key: "won", label: "Converted", end: "won" as const },
      ],
    };
    expect(isOpenStage(tracker, "new")).toBe(true);
    expect(isOpenStage(tracker, "won")).toBe(false);
  });
  it("makes unique keys from labels", () => {
    expect(keyFromLabel("Next follow-up", [])).toBe("next_follow_up");
    expect(keyFromLabel("City", ["city"])).toBe("city_2");
    expect(keyFromLabel("₹", [])).toBe("box");
  });
});
