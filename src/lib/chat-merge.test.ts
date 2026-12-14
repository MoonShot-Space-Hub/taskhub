import { describe, expect, it } from "vitest";
import {
  dropEchoedTemps,
  groupPhotoRuns,
  hasGap,
  hasNewFromOthers,
  mergeMessages,
  messageTickState,
  partitionReceipts,
  receiptStatusOf,
  sortMessages,
} from "./chat-merge";

const m = (id: string, createdAt: string, body = id) => ({ id, createdAt, body });

describe("chat merging", () => {
  it("adds messages missed while the phone was asleep, in time order", () => {
    const screen = [m("a", "2026-10-29T10:00:00Z"), m("b", "2026-10-29T10:01:00Z")];
    const server = [m("b", "2026-10-29T10:01:00Z"), m("c", "2026-10-29T10:05:00Z")];
    expect(mergeMessages(screen, server).map((x) => x.id)).toEqual(["a", "b", "c"]);
  });
  it("the server's copy wins (edits, deletes)", () => {
    const merged = mergeMessages([m("a", "t1", "old")], [m("a", "t1", "edited")]);
    expect(merged[0]!.body).toBe("edited");
  });
  it("keeps messages that are still sending", () => {
    const screen = [m("tmp-1", "2026-10-29T10:09:00Z")];
    const server = [m("a", "2026-10-29T10:00:00Z")];
    expect(mergeMessages(screen, server).map((x) => x.id)).toEqual(["a", "tmp-1"]);
  });
  it("puts a photo that arrived late back in its place", () => {
    const list = [m("text", "2026-10-29T10:02:00Z"), m("photo", "2026-10-29T10:01:00Z")];
    expect(sortMessages(list).map((x) => x.id)).toEqual(["photo", "text"]);
  });
});

describe("hasNewFromOthers", () => {
  const on = [{ id: "a" }];
  it("only counts messages from someone else that are not on screen yet", () => {
    expect(hasNewFromOthers(on, [{ id: "a", senderId: "p2" }], "me")).toBe(false);
    expect(hasNewFromOthers(on, [{ id: "b", senderId: "me" }], "me")).toBe(false);
    expect(hasNewFromOthers(on, [{ id: "c", senderId: null }], "me")).toBe(false);
    expect(hasNewFromOthers(on, [{ id: "d", senderId: "p2" }], "me")).toBe(true);
  });
});

describe("dropEchoedTemps", () => {
  const msg = (id: string, body: string, senderId: string | null = "me") => ({
    id,
    createdAt: "2026-11-23T10:00:00Z",
    body,
    senderId,
    replyTo: null,
  });
  it("my message that came back with its real id replaces the sending copy", () => {
    const screen = [msg("a", "hi", "p2"), msg("tmp-1", "ok")];
    expect(dropEchoedTemps(screen, [msg("r1", "ok")], "me").map((x) => x.id)).toEqual(["a"]);
  });
  it("two same words sent fast: each real one takes one copy", () => {
    const screen = [msg("tmp-1", "ok"), msg("tmp-2", "ok")];
    expect(dropEchoedTemps(screen, [msg("r1", "ok")], "me").map((x) => x.id)).toEqual(["tmp-2"]);
  });
  it("leaves copies alone for messages already on screen or from others", () => {
    const screen = [msg("r0", "ok"), msg("tmp-1", "ok")];
    expect(dropEchoedTemps(screen, [msg("r0", "ok")], "me")).toBe(screen);
    expect(dropEchoedTemps(screen, [msg("x", "ok", "p2")], "me")).toBe(screen);
  });
});

describe("receiptStatusOf", () => {
  const sentAt = "2026-12-04T10:00:00Z";
  it("is read once the recipient's last_read_at reaches the message", () => {
    expect(receiptStatusOf(sentAt, "2026-12-04T10:01:00Z", "2026-12-04T10:00:30Z")).toBe("read");
  });
  it("is delivered when only delivered_up_to_at reaches the message", () => {
    expect(receiptStatusOf(sentAt, null, "2026-12-04T10:00:30Z")).toBe("delivered");
    expect(receiptStatusOf(sentAt, "2026-12-04T09:00:00Z", "2026-12-04T10:00:30Z")).toBe(
      "delivered",
    );
  });
  it("is none when neither has caught up to the message yet", () => {
    expect(receiptStatusOf(sentAt, null, null)).toBe("none");
    expect(receiptStatusOf(sentAt, "2026-12-04T09:00:00Z", "2026-12-04T09:00:00Z")).toBe("none");
  });
});

describe("messageTickState (the one tick shown for a whole message)", () => {
  const sentAt = "2026-12-04T10:00:00Z";
  const read = { a: "2026-12-04T10:05:00Z" };
  const delivered = { a: "2026-12-04T10:01:00Z" };

  it("is 'none' for a message nobody else is tracked for yet (just sent, no recipients loaded)", () => {
    expect(messageTickState(sentAt, [], {}, {})).toBe("none");
  });
  it("is 'sent' (single grey) until every recipient has at least received it", () => {
    expect(messageTickState(sentAt, ["a"], {}, {})).toBe("sent");
    expect(messageTickState(sentAt, ["a"], {}, { a: "2026-12-03T00:00:00Z" })).toBe("sent");
  });
  it("is 'delivered' (double grey) once every recipient has received it, but not all read it", () => {
    expect(messageTickState(sentAt, ["a"], {}, delivered)).toBe("delivered");
    expect(messageTickState(sentAt, ["a", "b"], read, { a: delivered.a, b: delivered.a })).toBe(
      "delivered",
    );
  });
  it("is 'read' (double blue) only once every recipient has read it — one straggler holds it back", () => {
    expect(messageTickState(sentAt, ["a"], read, delivered)).toBe("read");
    expect(messageTickState(sentAt, ["a", "b"], read, { a: delivered.a, b: delivered.a })).toBe(
      "delivered",
    );
  });
  it("excludes the sender from its own 'others' list by construction (caller passes only others)", () => {
    // messageTickState itself trusts whatever "others" it's given — the exclusion of
    // the sender and of tick-observers (Super Admins) happens at the call site.
    expect(messageTickState(sentAt, ["a"], read, delivered)).toBe("read");
  });
});

describe("partitionReceipts (per-recipient detail for Message info)", () => {
  const sentAt = "2026-12-04T10:00:00Z";
  it("splits every other member into read / delivered-not-read / awaiting", () => {
    const readAt = { alice: "2026-12-04T10:05:00Z" };
    const deliveredAt = { alice: "2026-12-04T10:01:00Z", bob: "2026-12-04T10:01:00Z" };
    const result = partitionReceipts(sentAt, ["alice", "bob", "carol"], readAt, deliveredAt);
    expect(result).toEqual({ read: ["alice"], delivered: ["bob"], awaiting: ["carol"] });
  });
  it("is empty everywhere for a chat with no other tracked members", () => {
    expect(partitionReceipts(sentAt, [], {}, {})).toEqual({
      read: [],
      delivered: [],
      awaiting: [],
    });
  });
});

describe("hasGap", () => {
  const at = (id: string, minute: number) => ({
    id,
    createdAt: `2026-11-23T10:${String(minute).padStart(2, "0")}:00Z`,
  });
  it("a full page after the newest on screen, sharing nothing, is a gap", () => {
    expect(hasGap([at("a", 1)], [at("x", 5), at("y", 6)], 2)).toBe(true);
  });
  it("no gap when the page overlaps, is not full, or the screen is empty", () => {
    expect(hasGap([at("a", 1)], [at("a", 1), at("y", 6)], 2)).toBe(false);
    expect(hasGap([at("a", 1)], [at("y", 6)], 2)).toBe(false);
    expect(hasGap([at("tmp-1", 1)], [at("x", 5), at("y", 6)], 2)).toBe(false);
  });
});

describe("groupPhotoRuns", () => {
  const photo = (id: string, senderId: string, minute: number, second = 0, body = "") => ({
    id,
    senderId,
    body,
    createdAt: `2026-12-14T10:${String(minute).padStart(2, "0")}:${String(second).padStart(2, "0")}Z`,
    file: { mime: "image/jpeg" },
  });
  const text = (id: string, senderId: string, minute: number, body = "hi") => ({
    id,
    senderId,
    body,
    createdAt: `2026-12-14T10:${String(minute).padStart(2, "0")}:00Z`,
    file: null,
  });

  it("a single photo is not a group", () => {
    const { runs, hidden } = groupPhotoRuns([photo("a", "u1", 0)]);
    expect(runs.size).toBe(0);
    expect(hidden.size).toBe(0);
  });

  it("2+ consecutive photos from the same sender, close together, become one run", () => {
    const messages = [photo("a", "u1", 0, 0), photo("b", "u1", 0, 5), photo("c", "u1", 0, 10)];
    const { runs, hidden } = groupPhotoRuns(messages);
    expect([...runs.keys()]).toEqual(["a"]);
    expect(runs.get("a")!.map((m) => m.id)).toEqual(["a", "b", "c"]);
    expect(hidden.has("b")).toBe(true);
    expect(hidden.has("c")).toBe(true);
    expect(hidden.has("a")).toBe(false);
  });

  it("a different sender in between breaks the run", () => {
    const messages = [photo("a", "u1", 0, 0), photo("x", "u2", 0, 5), photo("b", "u1", 0, 10)];
    const { runs, hidden } = groupPhotoRuns(messages);
    expect(runs.size).toBe(0);
    expect(hidden.size).toBe(0);
  });

  it("a caption on the second photo ends the run there (it was sent on its own)", () => {
    const messages = [
      photo("a", "u1", 0, 0),
      photo("b", "u1", 0, 5),
      photo("c", "u1", 0, 10, "check this one"),
    ];
    const { runs, hidden } = groupPhotoRuns(messages);
    expect(runs.get("a")!.map((m) => m.id)).toEqual(["a", "b"]);
    expect(hidden.has("c")).toBe(false);
  });

  it("a big gap between photos is treated as a separate, later send", () => {
    const messages = [photo("a", "u1", 0, 0), photo("b", "u1", 5, 0)];
    const { runs, hidden } = groupPhotoRuns(messages);
    expect(runs.size).toBe(0);
    expect(hidden.size).toBe(0);
  });

  it("a text message in between keeps the photos apart", () => {
    const messages = [photo("a", "u1", 0, 0), text("t", "u1", 0), photo("b", "u1", 0, 10)];
    const { runs, hidden } = groupPhotoRuns(messages);
    expect(runs.size).toBe(0);
    expect(hidden.size).toBe(0);
  });

  it("a deleted photo never joins or starts a run", () => {
    const messages = [
      { ...photo("a", "u1", 0, 0), deleted: true },
      photo("b", "u1", 0, 5),
      photo("c", "u1", 0, 10),
    ];
    const { runs, hidden } = groupPhotoRuns(messages);
    expect([...runs.keys()]).toEqual(["b"]);
    expect(hidden.has("a")).toBe(false);
  });
});
