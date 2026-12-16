/** What people get told about. Texts live in messages/*.json under "notify". */
export const ALERT_KINDS = [
  "task_assigned",
  "tasks_imported",
  "due_changed",
  "comment",
  "task_done",
  "task_blocked",
  "task_on_hold",
  "task_cancelled",
  "more_time_asked",
  "more_time_approved",
  "more_time_declined",
  "request_received",
  "request_accepted",
  "request_declined",
  "added_to_group",
  "removed_from_group",
  "new_message",
  "group_message",
  "news_digest",
  "mention",
  "reply",
  "announcement",
  "reminder",
  "meeting_invite",
  "training_invite",
  "training_assigned",
  "training_assigned_due",
  "training_updated",
  "training_due",
  "stats_due",
  "stats_ask",
  "meeting_cancelled",
  "meeting_soon",
  "routine_morning",
  "routine_evening",
  "tool_suggested",
  "tool_suggestion_approved",
  "tool_suggestion_declined",
  "tool_access_requested",
  "tool_access_approved",
  "tool_access_declined",
  "tool_access_revoked",
  "tool_change_passwords",
  "tool_renewal",
  "tool_renewal_2d",
  "tool_renewal_1d",
  "tool_renewal_evening",
  "tool_renewal_today",
  "tracker_assigned",
  "automation",
  "ai_access_requested",
  "ai_access_approved",
  "ai_access_declined",
  "ai_access_revoked",
  "test",
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

/**
 * Chat messages ring the phone but do not fill the bell list (Messages has its own count).
 * Replies to me and @mentions do go to the Inbox (Version 1.3).
 */
const PUSH_ONLY: ReadonlySet<AlertKind> = new Set([
  "new_message",
  "group_message",
  "meeting_soon",
  "routine_morning",
  "routine_evening",
]);

export type Alert = {
  to: string;
  kind: AlertKind;
  /** In-app path opened by tapping, e.g. /tasks?task=<id>. */
  link: string;
  /** Words filled into the text: from, task, code, date, note, text, team, group. */
  params: Record<string, string>;
  /** Alerts with the same tag replace each other on the phone (e.g. one chat). */
  tag?: string;
};

/**
 * Nobody is told about their own action, and one person gets one alert of a kind
 * per change (e.g. the owner who also created the task gets one comment alert).
 */
export function planAlerts(actorId: string, alerts: Alert[]) {
  const seen = new Set<string>();
  const out: (Alert & { store: boolean })[] = [];
  for (const a of alerts) {
    if (!a.to || a.to === actorId) continue;
    const key = `${a.to}:${a.kind}:${a.link}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      ...a,
      params: Object.fromEntries(
        Object.entries(a.params).map(([k, v]) => [k, oneLine(v, k === "text" ? 140 : 100)]),
      ),
      store: !PUSH_ONLY.has(a.kind),
    });
  }
  return out;
}

function oneLine(text: string, max: number) {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

export const taskLink = (taskId: string) => `/tasks?task=${taskId}`;

/** Only in-app paths, never another website. */
export function safeLink(link: string) {
  return link.startsWith("/") && !link.startsWith("//") && !link.startsWith("/\\") ? link : "/";
}
