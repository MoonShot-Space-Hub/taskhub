/**
 * The "How to use MV Connect" guide: which topics each person sees, in which section.
 * Everyone gets the everyday topics; HOD topics go to HODs and leaders; leader topics
 * to people with the company view (people & access only to those who manage people).
 * The words live in messages/en.json under guide.topics.<key>.
 */

export type GuideSection = { key: string; topics: string[] };

export function guideSections(who: {
  isHod: boolean;
  leader: boolean;
  managesPeople: boolean;
}): GuideSection[] {
  return [
    { key: "start", topics: ["screens", "home", "goodToKnow"] },
    {
      key: "everyday",
      topics: [
        "addTask",
        "smartFill",
        "myTasks",
        "updateTask",
        "moreTime",
        "askTeam",
        "labels",
        "inbox",
        "calendar",
        "reminders",
        "routine",
      ],
    },
    { key: "talk", topics: ["messages", "meetings"] },
    {
      key: "knowledge",
      topics: [
        "notes",
        "projects",
        "trackers",
        "docs",
        "tools",
        "trainings",
        "assistant",
        "aiReports",
        "me",
      ],
    },
    ...(who.isHod || who.leader
      ? [{ key: "hod", topics: ["hodTeam", "hodApprovals", "hodSetup"] }]
      : []),
    ...(who.leader
      ? [
          {
            key: "leaders",
            topics: ["leadersDashboard", ...(who.managesPeople ? ["leadersPeople"] : [])],
          },
        ]
      : []),
  ];
}
