import { describe, expect, it } from "vitest";
import {
  calendarUrl,
  canAddUpdates,
  canRemoveUpdate,
  parseIndicators,
  parseTrends,
  readUpdateTab,
  seesNews,
  trendLink,
} from "./updates";

describe("who sees and adds", () => {
  it("hides headlines from people only in Sales or Trading", () => {
    expect(seesNews(false, ["sales"])).toBe(false);
    expect(seesNews(false, ["trading-sales", "sales"])).toBe(false);
    expect(seesNews(false, ["sales", "management"])).toBe(true);
    expect(seesNews(true, ["sales"])).toBe(true);
  });

  it("lets HODs and the Super Admin add, and only the adder or Super Admin remove", () => {
    const member = { id: "m", active: true, accessLevel: "MEMBER", leadTeamIds: [] };
    const hod = { ...member, id: "h", leadTeamIds: ["t"] };
    const boss = { ...member, id: "s", accessLevel: "SUPER_ADMIN" };
    expect([member, hod, boss].map(canAddUpdates)).toEqual([false, true, true]);
    expect(canAddUpdates({ ...boss, active: false })).toBe(false);
    expect([member, hod, boss].map((p) => canRemoveUpdate(p, "h"))).toEqual([false, true, true]);
  });

  it("opens on the calendar unless a real tab is named", () => {
    expect(readUpdateTab("news")).toBe("news");
    expect(readUpdateTab(["news"])).toBe("calendar");
    expect(readUpdateTab(undefined)).toBe("calendar");
  });
});

describe("parseIndicators", () => {
  const row = (id: string, date: string, value: number | null) => ({
    indicator: { id },
    date,
    value,
  });
  it("takes the newest real figure and the one before", () => {
    const reply = [
      {},
      [
        row("FP.CPI.TOTL.ZG", "2024", 4.95),
        row("FP.CPI.TOTL.ZG", "2025", 2.4),
        row("FP.CPI.TOTL.ZG", "2026", null),
        row("SP.POP.TOTL", "2025", 1463865525),
      ],
    ];
    expect(parseIndicators(reply)).toEqual([
      { key: "inflation", year: "2025", value: 2.4, previous: { year: "2024", value: 4.95 } },
      { key: "population", year: "2025", value: 1463865525, previous: null },
    ]);
  });
  it("gives nothing for a broken reply", () => {
    expect(parseIndicators([{ message: "error" }])).toEqual([]);
    expect(parseIndicators(null)).toEqual([]);
  });
});

describe("parseTrends", () => {
  it("reads terms and counts, biggest first, without repeats", () => {
    const xml = `<item><title>nifty &amp; sensex</title><ht:approx_traffic>500+</ht:approx_traffic></item>
      <item><title><![CDATA[निवेशक]]></title><ht:approx_traffic>2,000+</ht:approx_traffic></item>
      <item><title>Nifty &#38; Sensex</title></item><item><title></title></item>`;
    expect(parseTrends(xml)).toEqual([
      { term: "निवेशक", searches: "2,000+" },
      { term: "nifty & sensex", searches: "500+" },
    ]);
  });
  it("gives nothing for a page that is not the feed", () => {
    expect(parseTrends("<html>Too many requests</html>")).toEqual([]);
  });
  it("links safely", () => {
    expect(trendLink("a&b=c")).toContain("q=a%26b%3Dc");
  });
});

it("the calendar asks for India only when picked", () => {
  expect(decodeURIComponent(calendarUrl("india", true))).toContain('"countryFilter":"in"');
  expect(decodeURIComponent(calendarUrl("all", false))).toContain('"colorTheme":"light"');
});
