import { describe, expect, it } from "vitest";
import {
  canRenameRecording,
  clock,
  joinTranscript,
  looksLikeJunk,
  transcriptState,
  vocabularyPrompt,
} from "./recordings";

describe("meeting recordings", () => {
  it("formats times", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(65)).toBe("1:05");
    expect(clock(3725)).toBe("1:02:05");
  });

  it("joins pieces in order with start times, skipping empty ones", () => {
    const text = joinTranscript([
      { partNo: 1, status: "done", transcript: "second", durationSeconds: 300 },
      { partNo: 0, status: "done", transcript: " first ", durationSeconds: 300 },
      { partNo: 2, status: "done", transcript: "", durationSeconds: 300 },
      { partNo: 3, status: "done", transcript: "fourth", durationSeconds: 120 },
    ]);
    expect(text).toBe("[0:00] first\n\n[5:00] second\n\n[15:00] fourth");
  });

  it("works out the transcript state", () => {
    expect(transcriptState([])).toBe("empty");
    expect(transcriptState([{ status: "done" }, { status: "done" }])).toBe("done");
    expect(transcriptState([{ status: "done" }, { status: "waiting" }])).toBe("working");
    expect(transcriptState([{ status: "done" }, { status: "failed" }])).toBe("partial");
  });

  it("keeps the vocabulary prompt short and without repeats", () => {
    const prompt = vocabularyPrompt([
      "Vishal",
      "Vishal",
      ...Array.from({ length: 100 }, (_, i) => `Person ${i}`),
    ]);
    expect(prompt.length).toBeLessThan(420);
    expect(prompt.match(/Vishal/g)).toHaveLength(1);
    expect(prompt).toContain("MV Connect");
  });

  it("spots Whisper junk", () => {
    expect(looksLikeJunk("", 300)).toBe(true);
    expect(looksLikeJunk("", 5)).toBe(false);
    expect(looksLikeJunk("Thank you. ".repeat(30), 300)).toBe(true);
    expect(looksLikeJunk("Meeting in English, Hindi and Hinglish. Names: Vishal.", 300)).toBe(true);
    expect(looksLikeJunk("Sir ne bola ki AV team kal tak video edit karke bhej de.", 300)).toBe(
      false,
    );
  });

  it("lets the recorder, the department's HOD and the Super Admin rename", () => {
    const av = ["team-av"];
    const person = (id: string, accessLevel: string, leadTeamIds: string[] = []) => ({
      id,
      accessLevel,
      leadTeamIds,
    });
    expect(canRenameRecording(person("rec", "MEMBER"), "rec", av)).toBe(true);
    expect(canRenameRecording(person("hod", "MEMBER", ["team-av"]), "rec", av)).toBe(true);
    expect(canRenameRecording(person("boss", "SUPER_ADMIN"), "rec", av)).toBe(true);
    expect(canRenameRecording(person("other-hod", "MEMBER", ["team-sales"]), "rec", av)).toBe(
      false,
    );
    expect(canRenameRecording(person("colleague", "MEMBER"), "rec", av)).toBe(false);
  });
});
