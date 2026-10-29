# Change log

Plain-words list of what changed in each version. Newest first.

## Version 1.1 — fixes (2026-10-29)

- **Projects:** a sub task's status now follows the normal task rules (who may change it,
  history, alerts). "Blocked" asks for the reason. "Not started" is no longer offered once work
  has begun.
- **Chat:** an open chat catches up after the phone wakes or the internet comes back; "Load
  earlier messages" (100 at a time) instead of a hidden 200-message limit; messages always in
  time order; a clear message if the chat could not load; the clock no longer redraws the chat
  every second when idle.
- **Long lists:** tasks, history, unread counts and tool logs are read page by page, so nothing
  silently stops at 1,000 rows.
- **Morning / evening summaries:** marked "sent" only after they were sent; a failed or stuck
  run is tried again on the next timer tick.
- **Live refresh:** at most once every 5 seconds, and only on screens that show the change; the
  open chat no longer reloads for its own new messages.
- **Phones:** small buttons, chat message actions and tag remove buttons are at least 44px.

## Version 1 — first release (2026-10)

Tasks, approvals, dashboards, messages, notes, routine, meetings, calendar, projects, tools and
credentials, alerts and the installable app.
