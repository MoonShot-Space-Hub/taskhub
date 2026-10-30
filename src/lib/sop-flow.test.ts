import { describe, expect, it } from "vitest";
import { composeSopBody, emptyFlow, parseSopBody } from "./sop-flow";

describe("SOP flow", () => {
  it("writes the stages as headed sections and reads them back", () => {
    const flow = emptyFlow();
    flow.notes = "For reels only.";
    flow.stages.goal = "One reel a day.";
    flow.stages.tool = "CapCut\nCanva";
    flow.stages.deliver = "Send to the HOD.";
    const body = composeSopBody(flow);
    expect(body).toBe(
      "For reels only.\n\n## Goal\nOne reel a day.\n\n## Select tool\nCapCut\nCanva\n\n## Deliver\nSend to the HOD.",
    );
    expect(parseSopBody(body)).toEqual(flow);
  });

  it("leaves older plain SOPs alone", () => {
    expect(parseSopBody("1. Open the sheet\n2. Fill it")).toBeNull();
    expect(parseSopBody("## Something else\ntext")).toBeNull();
  });

  it("does not care about heading case", () => {
    expect(parseSopBody("## verify\nCheck twice")?.stages.verify).toBe("Check twice");
  });
});
