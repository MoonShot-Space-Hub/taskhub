import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import { guideSections } from "./guide";

const keysOf = (who: Parameters<typeof guideSections>[0]) => guideSections(who).map((s) => s.key);

describe("guide sections", () => {
  it("employees see only the everyday parts", () => {
    expect(keysOf({ isHod: false, leader: false, managesPeople: false })).toEqual([
      "start",
      "everyday",
      "talk",
      "knowledge",
    ]);
  });

  it("HODs also see the HOD part", () => {
    expect(keysOf({ isHod: true, leader: false, managesPeople: false })).toContain("hod");
    expect(keysOf({ isHod: true, leader: false, managesPeople: false })).not.toContain("leaders");
  });

  it("people & access only for those who manage people", () => {
    const manager = guideSections({ isHod: false, leader: true, managesPeople: false });
    const admin = guideSections({ isHod: false, leader: true, managesPeople: true });
    expect(manager.find((s) => s.key === "leaders")?.topics).toEqual(["leadersDashboard"]);
    expect(admin.find((s) => s.key === "leaders")?.topics).toContain("leadersPeople");
  });

  it("every topic and section has its words, each topic shown once", () => {
    const all = guideSections({ isHod: true, leader: true, managesPeople: true });
    const topics = all.flatMap((s) => s.topics);
    expect(new Set(topics).size).toBe(topics.length);
    const words = en.guide.topics as Record<
      string,
      { title: string; what: string; steps: string[] }
    >;
    for (const key of topics) {
      expect(words[key]?.title, key).toBeTruthy();
      expect(words[key]?.what, key).toBeTruthy();
      expect(words[key]?.steps.length, key).toBeGreaterThan(0);
    }
    expect(Object.keys(words).sort()).toEqual([...topics].sort());
    for (const s of all)
      expect(en.guide.sections[s.key as keyof typeof en.guide.sections]).toBeTruthy();
  });
});
