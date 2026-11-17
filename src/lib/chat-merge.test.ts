import { describe, expect, it } from "vitest";
import { hasNewFromOthers, mergeMessages, sortMessages } from "./chat-merge";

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
