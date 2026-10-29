/**
 * Which live changes should reload the screen that is open right now.
 * Changes that don't matter here only mark the screen "stale": other screens load fresh
 * data when they are opened, and this one catches up when the person comes back to the app.
 */

export type LiveChange = {
  table: string;
  /** For messages: the chat the new message belongs to. */
  conversationId?: string | null;
};

const startsWithAny = (path: string, prefixes: string[]) =>
  prefixes.some((p) => path === p || path.startsWith(`${p}/`));

/** The chat open on this screen (`/messages/<id>` or its info page), if any. */
export function openChatId(pathname: string): string | null {
  const m = /^\/messages\/([0-9a-f-]{36})(?:\/|$)/i.exec(pathname);
  return m ? m[1]!.toLowerCase() : null;
}

export function isRelevant(pathname: string, change: LiveChange): boolean {
  switch (change.table) {
    case "tasks":
    case "approvals":
      return pathname === "/" || startsWithAny(pathname, ["/tasks", "/me/calendar"]);
    case "tool_access":
      return pathname === "/" || startsWithAny(pathname, ["/tools"]);
    case "meeting_attendees":
      return (
        pathname === "/" ||
        startsWithAny(pathname, ["/tasks/calendar", "/me/calendar", "/meetings"])
      );
    case "messages":
      // The open chat shows its own new messages already; reloading it would only flicker.
      // Any other new message changes the unread counts shown on every screen.
      return !change.conversationId || change.conversationId.toLowerCase() !== openChatId(pathname);
    default:
      // Alerts (the bell is on every screen) and anything unknown.
      return true;
  }
}
