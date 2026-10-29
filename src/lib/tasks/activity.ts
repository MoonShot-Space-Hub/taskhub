/**
 * One Activity timeline inside a task: comments, changes and added files together,
 * oldest first (like a chat, with the comment box at the bottom).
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

export type ActivityFile = {
  id: string;
  name: string;
  addedBy: string;
  createdAt: string;
};

export type ActivityItem =
  | ({ kind: "comment" } & ActivityComment)
  | ({ kind: "change" } & ActivityChange)
  | ({ kind: "file" } & ActivityFile);

export function activityTimeline(
  comments: ActivityComment[],
  history: ActivityChange[],
  files: ActivityFile[] = [],
): ActivityItem[] {
  const items: ActivityItem[] = [
    ...comments.map((c) => ({ kind: "comment" as const, ...c })),
    ...history.map((h) => ({ kind: "change" as const, ...h })),
    ...files.map((f) => ({ kind: "file" as const, ...f })),
  ];
  // Same moment: the change first (e.g. "Blocked" before the note about it).
  const rank = { change: 0, file: 1, comment: 2 };
  return items.sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || rank[a.kind] - rank[b.kind],
  );
}
