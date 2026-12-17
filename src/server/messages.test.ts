import { beforeEach, describe, expect, it, vi } from "vitest";

const notifyMock = vi.fn().mockResolvedValue(undefined);
vi.mock("./notify", () => ({ notify: (...args: unknown[]) => notifyMock(...args) }));

let mutedRows: { employee_id: string }[] = [];
let teamName: string | null = "Sales";
vi.mock("@/lib/supabase/admin", () => ({
  createServiceClient: () => ({
    from(table: string) {
      if (table === "conversation_members") {
        return { select: () => ({ eq: () => ({ gt: async () => ({ data: mutedRows }) }) }) };
      }
      if (table === "teams") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: teamName ? { name: teamName } : null }),
            }),
          }),
        };
      }
      throw new Error(`messages.test.ts: unexpected table "${table}"`);
    },
  }),
}));

const { alertChat, conversationGroupName } = await import("./messages");

const actor = { id: "actor-1", name: "Vishal" } as never;

describe("conversationGroupName", () => {
  it("is null for a DM — there's no group to name", async () => {
    const db = { from: () => ({}) } as never;
    const name = await conversationGroupName(db, { kind: "dm", title: null, team_id: null });
    expect(name).toBeNull();
  });

  it("uses the team's own name for a team chat, not its stored title", async () => {
    teamName = "Sales";
    const db = {
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { name: "Sales" } }) }) }),
      }),
    } as never;
    const name = await conversationGroupName(db, {
      kind: "team",
      title: "old stale title",
      team_id: "team-1",
    });
    expect(name).toBe("Sales");
  });

  it("falls back to the conversation's own title if the team lookup finds nothing", async () => {
    const db = {
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }),
      }),
    } as never;
    const name = await conversationGroupName(db, { kind: "team", title: "Sales", team_id: "gone" });
    expect(name).toBe("Sales");
  });

  it("uses the conversation's own title for a custom group, 'All HODs' or an announcement", async () => {
    const db = { from: () => ({}) } as never;
    for (const kind of ["group", "hods", "announcement"]) {
      const name = await conversationGroupName(db, {
        kind,
        title: "MV announcements",
        team_id: null,
      });
      expect(name).toBe("MV announcements");
    }
  });
});

describe("alertChat — naming the group in mention/reply alerts", () => {
  beforeEach(() => {
    notifyMock.mockClear();
    mutedRows = [];
  });

  it("names the group on a mention alert", async () => {
    await alertChat(
      actor,
      "group",
      "conv-1",
      "please check this",
      ["actor-1", "member-2"],
      ["member-2"],
      null,
      "Sales",
    );

    const alerts = notifyMock.mock.calls[0]![2] as {
      kind: string;
      params: Record<string, string>;
    }[];
    const mention = alerts.find((a) => a.kind === "mention");
    expect(mention?.params.group).toBe("Sales");
  });

  it("names the group on a reply alert", async () => {
    await alertChat(
      actor,
      "group",
      "conv-1",
      "sure thing",
      ["actor-1", "member-2"],
      [],
      { sender_id: "member-2" },
      "Sales",
    );

    const alerts = notifyMock.mock.calls[0]![2] as {
      kind: string;
      params: Record<string, string>;
    }[];
    const reply = alerts.find((a) => a.kind === "reply");
    expect(reply?.params.group).toBe("Sales");
  });

  it("in a group chat rings only the people mentioned or replied to", async () => {
    await alertChat(
      actor,
      "team",
      "conv-1",
      "hello team",
      ["actor-1", "member-2", "member-3", "member-4"],
      ["member-3"],
      { sender_id: "member-2" },
      "Sales",
    );

    const alerts = notifyMock.mock.calls[0]![2] as { to: string; kind: string }[];
    const byPerson = (to: string) => alerts.filter((a) => a.to === to).map((a) => a.kind);
    expect(byPerson("member-2")).toEqual(["reply"]);
    expect(byPerson("member-3")).toEqual(["mention"]);
    expect(byPerson("member-4")).toEqual([]);
  });

  it("gives every direct message its own phone alert (a new tag each time)", async () => {
    await alertChat(actor, "dm", "conv-1", "one", ["actor-1", "member-2"], [], null, null);
    await new Promise((r) => setTimeout(r, 2));
    await alertChat(actor, "dm", "conv-1", "two", ["actor-1", "member-2"], [], null, null);
    const tagOf = (call: number) =>
      (notifyMock.mock.calls[call]![2] as { to: string; tag?: string }[]).find(
        (a) => a.to === "member-2",
      )?.tag;
    expect(tagOf(0)).toMatch(/^chat-conv-1-/);
    expect(tagOf(0)).not.toBe(tagOf(1));
  });

  it("leaves group out of the shared new_message/announcement alerts (they're for everyone, not a mention)", async () => {
    await alertChat(actor, "dm", "conv-1", "hi", ["actor-1", "member-2"], [], null, null);

    const alerts = notifyMock.mock.calls[0]![2] as {
      kind: string;
      params: Record<string, string>;
    }[];
    const dm = alerts.find((a) => a.kind === "new_message");
    expect(dm?.params.group).toBeUndefined();
  });
});
