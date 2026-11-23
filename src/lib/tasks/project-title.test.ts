import { describe, expect, it } from "vitest";
import { isAutoTitle, shownTaskTitle } from "./project-title";

describe("isAutoTitle", () => {
  it("knows the old automatic names", () => {
    expect(isAutoTitle("Task for Harsh – 23 Nov")).toBe(true);
    expect(isAutoTitle("Task – 5 Jan")).toBe(true);
    expect(isAutoTitle("Task for Ravi")).toBe(true);
    expect(isAutoTitle("Task")).toBe(true);
    expect(isAutoTitle("Sept")).toBe(false);
  });
  it("leaves real names alone", () => {
    expect(isAutoTitle("Task for Harsh: reel script")).toBe(false);
    expect(isAutoTitle("Reel script for the Diwali offer")).toBe(false);
    expect(isAutoTitle("Tasks for Harsh – 23 Nov")).toBe(false);
  });
});

describe("shownTaskTitle", () => {
  const project = { name: "Diwali campaign", mainTask: "Reel shoot" };
  it("shows the project and main task instead of an automatic name", () => {
    expect(shownTaskTitle("Task for Harsh – 23 Nov", project)).toBe("Diwali campaign · Reel shoot");
  });
  it("shows only the project when the main task has an automatic name too", () => {
    expect(
      shownTaskTitle("Task for Harsh – 23 Nov", { name: "Diwali campaign", mainTask: "Task" }),
    ).toBe("Diwali campaign");
  });
  it("keeps real names, and automatic names without a project", () => {
    expect(shownTaskTitle("Edit the reel", project)).toBe("Edit the reel");
    expect(shownTaskTitle("Task for Harsh – 23 Nov", null)).toBe("Task for Harsh – 23 Nov");
  });
});
