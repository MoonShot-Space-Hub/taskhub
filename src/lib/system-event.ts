/** Group changes stored as system messages ({"e":"added",...}); see src/server/groups.ts. */
export type SystemEvent =
  | { e: "created"; by: string }
  | { e: "added"; by: string; who: string[] }
  | { e: "removed"; by: string; who: string }
  | { e: "left"; who: string }
  | { e: "admin"; by: string; who: string; on: boolean }
  | { e: "renamed"; by: string; title: string }
  | { e: "archived"; by: string }
  | { e: "unarchived"; by: string }
  | { e: "adminsOnly"; by: string; on: boolean }
  | { e: "pinned"; by: string; on: boolean };

export function parseSystemEvent(body: string | null): SystemEvent | null {
  if (!body || !body.startsWith('{"e":')) return null;
  try {
    const v = JSON.parse(body) as SystemEvent;
    return typeof v?.e === "string" ? v : null;
  } catch {
    return null;
  }
}

/** The words for a group change, e.g. "Priya added Sneha, Rahul". */
export function systemEventText(
  event: SystemEvent,
  name: (id: string) => string,
  t: (key: string, values: Record<string, string>) => string,
) {
  switch (event.e) {
    case "created":
      return t("sys.created", { by: name(event.by) });
    case "added":
      return t("sys.added", { by: name(event.by), who: event.who.map(name).join(", ") });
    case "removed":
      return t("sys.removed", { by: name(event.by), who: name(event.who) });
    case "left":
      return t("sys.left", { who: name(event.who) });
    case "admin":
      return t(event.on ? "sys.madeAdmin" : "sys.removedAdmin", {
        by: name(event.by),
        who: name(event.who),
      });
    case "renamed":
      return t("sys.renamed", { by: name(event.by), title: event.title });
    case "archived":
      return t("sys.archived", { by: name(event.by) });
    case "unarchived":
      return t("sys.unarchived", { by: name(event.by) });
    case "adminsOnly":
      return t(event.on ? "sys.adminsOnlyOn" : "sys.adminsOnlyOff", { by: name(event.by) });
    case "pinned":
      return t(event.on ? "sys.pinnedMessage" : "sys.unpinnedMessage", { by: name(event.by) });
  }
}
