import { describe, expect, it } from "vitest";
import { isRelevant, openChatId } from "./live-relevance";

const chat = "0b0a6f1e-2c3d-4e5f-8a9b-0c1d2e3f4a5b";
const other = "1b0a6f1e-2c3d-4e5f-8a9b-0c1d2e3f4a5b";

describe("openChatId", () => {
  it("finds the chat on the chat and info pages", () => {
    expect(openChatId(`/messages/${chat}`)).toBe(chat);
    expect(openChatId(`/messages/${chat}/info`)).toBe(chat);
  });
  it("is null elsewhere", () => {
    expect(openChatId("/messages")).toBeNull();
    expect(openChatId("/messages/starred")).toBeNull();
    expect(openChatId("/tasks")).toBeNull();
  });
});

describe("isRelevant", () => {
  it("reloads task screens for task changes only", () => {
    expect(isRelevant("/", { table: "tasks" })).toBe(true);
    expect(isRelevant("/tasks/projects", { table: "tasks" })).toBe(true);
    expect(isRelevant("/me/calendar", { table: "approvals" })).toBe(true);
    expect(isRelevant("/notes", { table: "tasks" })).toBe(false);
    expect(isRelevant("/tasksx", { table: "tasks" })).toBe(false);
  });
  it("reloads the tools page for tool access changes", () => {
    expect(isRelevant("/tools", { table: "tool_access" })).toBe(true);
    expect(isRelevant("/tasks", { table: "tool_access" })).toBe(false);
  });
  it("skips new messages in the open chat but not in other chats", () => {
    expect(isRelevant(`/messages/${chat}`, { table: "messages", conversationId: chat })).toBe(
      false,
    );
    expect(isRelevant(`/messages/${chat}`, { table: "messages", conversationId: other })).toBe(
      true,
    );
    expect(isRelevant("/messages", { table: "messages", conversationId: chat })).toBe(true);
  });
  it("always reloads for alerts", () => {
    expect(isRelevant("/notes", { table: "notifications" })).toBe(true);
  });
});
