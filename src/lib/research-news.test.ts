import { describe, expect, it } from "vitest";
import { isStaleNews, newsDepartments, researchNewsRow, topNews } from "./research-news";

const teams = new Map([
  ["sales", "t-sales"],
  ["social-media", "t-social"],
  ["ads", "t-ads"],
  ["pages", "t-pages"],
  ["content", "t-content"],
]);
const now = new Date("2026-12-15T09:00:00Z");

// Shape of the connector's research_news payload (extra fields are ignored).
const payload = {
  external_id: "3f1c0b8e2a9d4c7b6e5f4a3b2c1d0e9f8a7b6c5d",
  type: "research_news",
  title: "Lead generation challenges in the age of AI search",
  department: "Sales & Lead Generation",
  source: "HubSpot Marketing Blog",
  source_url: "https://blog.hubspot.com/marketing/lead-capture",
  published_at: "2026-12-15T06:00:00Z",
  summary: "Generating leads is the second-biggest challenge marketers face.",
  key_takeaways: ["ignored"],
  priority_score: 85,
};

describe("researchNewsRow", () => {
  it("keeps only what the page shows, for the department's teams", () => {
    expect(researchNewsRow(payload, teams, now)).toEqual({
      external_id: payload.external_id,
      title: payload.title,
      department: "Sales & Lead Generation",
      team_ids: ["t-sales"],
      source: "HubSpot Marketing Blog",
      source_url: payload.source_url,
      published_at: "2026-12-15T06:00:00.000Z",
      summary: payload.summary,
      relevance: 85,
      updated_at: "2026-12-15T09:00:00.000Z",
    });
  });

  it("gives a department to every team it belongs to", () => {
    const row = researchNewsRow({ ...payload, department: "Social Media & Marketing" }, teams, now);
    expect(row.team_ids).toEqual(["t-social", "t-ads", "t-pages", "t-content"]);
  });

  it("an unknown department is for the Super Admin only (no teams)", () => {
    expect(researchNewsRow({ ...payload, department: "Space" }, teams, now).team_ids).toEqual([]);
  });

  it("never dates a story in the future", () => {
    const row = researchNewsRow({ ...payload, published_at: "2026-12-15T10:10:00Z" }, teams, now);
    expect(row.published_at).toBe("2026-12-15T09:00:00.000Z");
  });

  it("drops a subtitle that only repeats the title", () => {
    expect(researchNewsRow({ ...payload, summary: payload.title }, teams, now).summary).toBeNull();
  });

  it("refuses unsafe links, bad ids and missing titles", () => {
    expect(() =>
      researchNewsRow({ ...payload, source_url: "javascript:alert(1)" }, teams, now),
    ).toThrow();
    expect(() => researchNewsRow({ ...payload, external_id: "../../x" }, teams, now)).toThrow();
    expect(() => researchNewsRow({ ...payload, title: "  " }, teams, now)).toThrow();
  });
});

describe("topNews", () => {
  it("keeps the most relevant, newest first on a tie, at most the limit", () => {
    const items = [
      { id: "a", relevance: 40, publishedAt: "2026-12-15T08:00:00Z" },
      { id: "b", relevance: 90, publishedAt: "2026-12-15T01:00:00Z" },
      { id: "c", relevance: 40, publishedAt: "2026-12-15T09:00:00Z" },
      { id: "d", relevance: 10, publishedAt: "2026-12-15T09:30:00Z" },
    ];
    expect(topNews(items, 3).map((i) => i.id)).toEqual(["b", "c", "a"]);
  });

  it("treats a missing or bad relevance as 0", () => {
    expect(researchNewsRow({ ...payload, priority_score: undefined }, teams, now).relevance).toBe(
      0,
    );
    expect(researchNewsRow({ ...payload, priority_score: "x" }, teams, now).relevance).toBe(0);
  });
});

describe("isStaleNews", () => {
  it("keeps 24 hours", () => {
    expect(isStaleNews("2026-12-14T10:00:00Z", now)).toBe(false);
    expect(isStaleNews("2026-12-14T08:59:00Z", now)).toBe(true);
    expect(isStaleNews(null, now)).toBe(false);
  });
});

describe("newsDepartments", () => {
  it("lists departments with most stories first", () => {
    expect(
      newsDepartments([
        { department: "Sales" },
        { department: "AI & Automation" },
        { department: "AI & Automation" },
        { department: "Marketing" },
      ]),
    ).toEqual(["AI & Automation", "Marketing", "Sales"]);
  });
});
