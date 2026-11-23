/**
 * Old automatic task names (2026-11-13 → 2026-11-23, when "What" could be left empty):
 * "Task for Harsh – 23 Nov", "Task – 5 Jan", "Task for Ravi", "Task". Owner (2026-11-23):
 * on a project task, show the project name instead, so the card says what the work is.
 */
const AUTO_TITLE = /^Task(?: for \S+)?(?: – \d{1,2} [A-Za-z]{3,4})?$/u;

export function isAutoTitle(title: string): boolean {
  return AUTO_TITLE.test(title.trim());
}

/**
 * The title to show: the task's own name, or — for an old automatic name on a project
 * task — "<project> · <main task>" (the main task only when it has a real name).
 */
export function shownTaskTitle(
  title: string,
  project: { name: string; mainTask: string | null } | null,
): string {
  if (!project?.name || !isAutoTitle(title)) return title;
  const main = project.mainTask?.trim();
  return main && !isAutoTitle(main) ? `${project.name} · ${main}` : project.name;
}
