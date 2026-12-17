import { describe, expect, it } from "vitest";
import { formatSegments, stripFormatting } from "./chat-format";

describe("formatSegments", () => {
  it("leaves plain text alone", () => {
    expect(formatSegments("hello there")).toEqual(["hello there"]);
  });

  it("reads bold, italic, strike and monospace", () => {
    expect(formatSegments("a *b* _c_ ~d~ ```e```")).toEqual([
      "a ",
      { style: "bold", children: ["b"] },
      " ",
      { style: "italic", children: ["c"] },
      " ",
      { style: "strike", children: ["d"] },
      " ",
      { style: "mono", children: ["e"] },
    ]);
  });

  it("allows formatting inside formatting", () => {
    expect(formatSegments("*_both_*")).toEqual([
      { style: "bold", children: [{ style: "italic", children: ["both"] }] },
    ]);
  });

  it("needs the marker to touch the words, like WhatsApp", () => {
    expect(formatSegments("* not bold*")).toEqual(["* not bold*"]);
    expect(formatSegments("*not bold *")).toEqual(["*not bold *"]);
  });

  it("ignores markers inside a word or a sum", () => {
    expect(formatSegments("2*3*4")).toEqual(["2*3*4"]);
    expect(formatSegments("snake_case_name")).toEqual(["snake_case_name"]);
  });

  it("does not run across lines (except monospace)", () => {
    expect(formatSegments("*a\nb*")).toEqual(["*a\nb*"]);
    expect(formatSegments("```a\nb```")).toEqual([{ style: "mono", children: ["a\nb"] }]);
  });

  it("keeps a lone marker as text", () => {
    expect(formatSegments("5 * 3 = 15")).toEqual(["5 * 3 = 15"]);
    expect(formatSegments("**")).toEqual(["**"]);
  });
});

describe("stripFormatting", () => {
  it("drops the marks and keeps the words", () => {
    expect(stripFormatting("*Done* _today_ ~maybe~")).toEqual("Done today maybe");
  });
});
