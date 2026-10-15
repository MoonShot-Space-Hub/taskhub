/** Today's date as YYYY-MM-DD (UTC), for comparing with task due dates. */
export function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

export function completedWithinDays(task: { completed_at: string | null }, days: number) {
  return task.completed_at !== null && Date.now() - new Date(task.completed_at).getTime() <= days * 86_400_000;
}

export function isOverdue(task: { due_date: string | null; status: string }) {
  return task.status !== "done" && task.due_date !== null && task.due_date < todayISO();
}

export function formatDue(date: string | null) {
  if (!date) return "";
  const today = todayISO();
  if (date === today) return "Today";
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  if (date === tomorrow) return "Tomorrow";
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}
