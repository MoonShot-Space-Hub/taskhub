import { describe, expect, it } from "vitest";
import { activityTimeline, type ActivityChange } from "./activity";

const change = (over: Partial<ActivityChange>): ActivityChange => ({
  id: 1,
  actorId: "a",
  actorLabel: "",
  field: "status",
  oldValue: null,
  newValue: null,
  createdAt: "2026-10-29T10:00:00Z",
  ...over,
});

describe("activityTimeline", () => {
  it("mixes comments and changes, oldest first", () => {
    const items = activityTimeline(
      [{ id: "c1", authorId: "a", body: "hi", createdAt: "2026-10-29T10:00:00Z" }],
      [
        change({ id: 2, field: "status", createdAt: "2026-10-29T11:00:00Z" }),
        change({ id: 1, field: "created", createdAt: "2026-10-29T09:00:00Z" }),
      ],
    );
    expect(items.map((i) => (i.kind === "change" ? i.field : i.id))).toEqual([
      "created",
      "c1",
      "status",
    ]);
  });
  it("shows a change before a comment made at the same moment", () => {
    const at = "2026-10-29T10:00:00Z";
    const items = activityTimeline(
      [{ id: "c", authorId: null, body: "why", createdAt: at }],
      [change({ createdAt: at })],
    );
    expect(items.map((i) => i.kind)).toEqual(["change", "comment"]);
  });
  it("includes added files", () => {
    const items = activityTimeline(
      [],
      [change({ createdAt: "2026-10-29T09:00:00Z" })],
      [{ id: "f", name: "brief.pdf", addedBy: "a", createdAt: "2026-10-29T12:00:00Z" }],
    );
    expect(items.map((i) => i.kind)).toEqual(["change", "file"]);
  });
});
