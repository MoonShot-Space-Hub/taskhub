/**
 * Inbox (Version 1.3): the bell list with simple filters. Every stored alert falls in
 * one group, so "All" = the sum of the groups.
 */

export const INBOX_FILTERS = [
  "all",
  "unread",
  "mentions",
  "approvals",
  "assigned",
  "updates",
] as const;
export type InboxFilter = (typeof INBOX_FILTERS)[number];

export type InboxGroup = "mentions" | "approvals" | "assigned" | "updates";

/** Things someone is waiting for me to decide. */
const APPROVALS = new Set([
  "more_time_asked",
  "request_received",
  "tool_access_requested",
  "tool_suggested",
  "ai_access_requested",
]);
const ASSIGNED = new Set([
  "task_assigned",
  "tasks_imported",
  "due_changed",
  "meeting_invite",
  "training_invite",
  "training_assigned",
  "training_assigned_due",
  "training_due",
  "stats_due",
  "stats_ask",
  "added_to_group",
  "tracker_assigned",
]);
const MENTIONS = new Set(["mention", "reply"]);

export function inboxGroup(kind: string): InboxGroup {
  if (MENTIONS.has(kind)) return "mentions";
  if (APPROVALS.has(kind)) return "approvals";
  if (ASSIGNED.has(kind)) return "assigned";
  return "updates";
}

export function matchesInbox(item: { kind: string; read: boolean }, filter: InboxFilter): boolean {
  if (filter === "all") return true;
  if (filter === "unread") return !item.read;
  return inboxGroup(item.kind) === filter;
}
