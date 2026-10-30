/**
 * One Activity timeline inside a task: comments and changes (including labels and
 * files, which the database records as history) together, oldest first (like a chat,
 * with the comment box at the bottom).
 */

export type ActivityComment = {
  id: string;
  authorId: string | null;
  body: string;
  createdAt: string;
};

export type ActivityChange = {
  id: number;
  actorId: string | null;
  actorLabel: string;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  createdAt: string;
};

export type ActivityItem =
  ({ kind: "comment" } & ActivityComment) | ({ kind: "change" } & ActivityChange);

export function activityTimeline(
  comments: ActivityComment[],
  history: ActivityChange[],
): ActivityItem[] {
  const items: ActivityItem[] = [
    ...comments.map((c) => ({ kind: "comment" as const, ...c })),
    ...history.map((h) => ({ kind: "change" as const, ...h })),
  ];
  return items.sort(
    (a, b) =>
      a.createdAt.localeCompare(b.createdAt) ||
      // Same moment: the change first (e.g. "Blocked" before the note about it).
      (a.kind === b.kind ? 0 : a.kind === "change" ? -1 : 1),
  );
}
