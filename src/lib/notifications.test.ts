import { describe, expect, it } from "vitest";
import { planAlerts, safeLink, type Alert } from "./notifications";

const base: Omit<Alert, "to"> = {
  kind: "comment",
  link: "/tasks?task=1",
  params: { from: "Asha" },
};

describe("planAlerts", () => {
  it("never tells people about their own action", () => {
    expect(planAlerts("me", [{ ...base, to: "me" }])).toEqual([]);
  });

  it("sends one alert when the owner also gave the task", () => {
    const out = planAlerts("me", [
      { ...base, to: "owner" },
      { ...base, to: "owner" },
    ]);
    expect(out).toHaveLength(1);
  });

  it("keeps chat messages out of the bell list but rings the phone", () => {
    const [dm] = planAlerts("me", [{ ...base, kind: "new_message", to: "you" }]);
    const [task] = planAlerts("me", [{ ...base, kind: "task_assigned", to: "you" }]);
    expect(dm?.store).toBe(false);
    expect(task?.store).toBe(true);
  });

  it("shortens long text to one line", () => {
    const [a] = planAlerts("me", [
      { ...base, to: "you", params: { text: `line one\nline two ${"x".repeat(300)}` } },
    ]);
    expect(a?.params.text).not.toContain("\n");
    expect(a?.params.text?.length).toBeLessThanOrEqual(140);
  });
});

describe("safeLink", () => {
  it("allows app paths only", () => {
    expect(safeLink("/tasks?task=1")).toBe("/tasks?task=1");
    expect(safeLink("https://evil.example")).toBe("/");
    expect(safeLink("//evil.example")).toBe("/");
    expect(safeLink("/\\evil.example")).toBe("/");
  });
});
