import { describe, expect, it } from "vitest";
import { newsDepartments, researchNewsRow } from "./research-news";

// Shape of the connector's own example payload (docs/example_payloads/research_news.json).
const payload = {
  external_id: "3f1c0b8e2a9d4c7b6e5f4a3b2c1d0e9f8a7b6c5d",
  type: "research_news",
  title: "AI video editor adds automatic subtitles",
  department: "Video Editing & Creative",
  department_id: null,
  category: "AI Video",
  source: "Example Vendor Blog",
  source_url: "https://example.com/blog/ai-video-subtitles",
  published_at: "2026-11-17T09:00:00Z",
  summary: "The editor now generates subtitles automatically.",
  key_takeaways: ["Automatic subtitles", "  ", "Highlight clips"],
  why_it_matters: "Could cut manual editing time.",
  priority_score: 85,
  confidence: "medium",
  ai_generated: true,
  content_notice: null,
  status: "new",
  created_via: "mv-research-connector",
};

describe("researchNewsRow", () => {
  it("keeps the shown fields and the whole payload", () => {
    const row = researchNewsRow(payload, new Date("2026-12-15T00:00:00Z"));
    expect(row).toMatchObject({
      external_id: payload.external_id,
      department: "Video Editing & Creative",
      published_at: "2026-11-17T09:00:00Z",
      key_takeaways: ["Automatic subtitles", "Highlight clips"],
      priority_score: 85,
      ai_generated: true,
      content_notice: null,
      updated_at: "2026-12-15T00:00:00.000Z",
    });
    expect(row.payload).toBe(payload);
  });

  it("accepts plain news without AI fields", () => {
    const row = researchNewsRow({
      external_id: "abcdef123456",
      title: "RBI keeps repo rate unchanged",
      department: "Stock Market Research & Trading Education",
      source: "RBI Press Releases",
      source_url: "https://rbi.org.in/x",
    });
    expect(row).toMatchObject({
      summary: null,
      key_takeaways: [],
      priority_score: 0,
      ai_generated: false,
      published_at: null,
    });
  });

  it("refuses unsafe links, bad ids and missing titles", () => {
    expect(() => researchNewsRow({ ...payload, source_url: "javascript:alert(1)" })).toThrow();
    expect(() => researchNewsRow({ ...payload, external_id: "../../x" })).toThrow();
    expect(() => researchNewsRow({ ...payload, title: "  " })).toThrow();
    expect(() => researchNewsRow({ ...payload, priority_score: 140 })).toThrow();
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
