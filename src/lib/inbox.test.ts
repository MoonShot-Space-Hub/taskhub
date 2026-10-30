import { describe, expect, it } from "vitest";
import { ALERT_KINDS } from "./notifications";
import { inboxGroup, matchesInbox } from "./inbox";

describe("inbox", () => {
  it("sorts alerts into groups", () => {
    expect(inboxGroup("mention")).toBe("mentions");
    expect(inboxGroup("reply")).toBe("mentions");
    expect(inboxGroup("more_time_asked")).toBe("approvals");
    expect(inboxGroup("request_received")).toBe("approvals");
    expect(inboxGroup("task_assigned")).toBe("assigned");
    expect(inboxGroup("comment")).toBe("updates");
    expect(inboxGroup("something_new")).toBe("updates");
  });

  it("puts every alert kind in exactly one group", () => {
    for (const kind of ALERT_KINDS) {
      const groups = (["mentions", "approvals", "assigned", "updates"] as const).filter((f) =>
        matchesInbox({ kind, read: true }, f),
      );
      expect(groups).toHaveLength(1);
    }
  });

  it("filters unread", () => {
    expect(matchesInbox({ kind: "comment", read: false }, "unread")).toBe(true);
    expect(matchesInbox({ kind: "comment", read: true }, "unread")).toBe(false);
    expect(matchesInbox({ kind: "comment", read: true }, "all")).toBe(true);
  });
});
