/**
 * Add task without "What needs to be done?" (owner, 2026-11-13): the task gets a name
 * from who does it and when, e.g. "Task for Priya – 20 Nov". It can be renamed later.
 */
export function autoTaskTitle(ownerName: string | null, dueDate: string | null): string {
  const first = (ownerName ?? "").trim().split(/\s+/)[0] ?? "";
  const when = dueDate
    ? new Date(`${dueDate}T00:00:00Z`).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      })
    : "";
  return [first ? `Task for ${first}` : "Task", when].filter(Boolean).join(" – ");
}
