import { describe, expect, it } from "vitest";
import {
  canManageLabels,
  approverFor,
  canAssignTo,
  canBeGrantedRoles,
  canBeSwitchedTo,
  canComment,
  canDecideToolAccess,
  canEditPerson,
  canGrantRoles,
  canManagePeople,
  canManageTask,
  canManageTools,
  canPostAnnouncement,
  canRenameTeams,
  isSuperAdmin,
  canRequestTool,
  canSeeLoginDirectly,
  canSeeToolsList,
  canSwitchAccount,
  isToolsKeeper,
  canSeeTask,
  canSetLevel,
  canUpdateTask,
  effectiveLevel,
  grantableLevels,
  groupPowers,
  canSendWhenAdminsOnly,
  canSetAdminsOnly,
  SWITCHABLE_LEVELS,
  type AccessLevel,
  type Directory,
  type Person,
  type TaskFacts,
} from "./permissions";

// Fake people only.
function person(
  id: string,
  accessLevel: AccessLevel,
  teams: string[],
  lead: string[] = [],
): Person {
  return { id, accessLevel, active: true, isHidden: false, teamIds: teams, leadTeamIds: lead };
}

const founder = person("founder", "FOUNDER", ["management"]);
const manager = person("manager", "MANAGER", ["management"]);
const admin = person("admin", "ADMIN", ["admin"]);
const system = { ...person("system", "SYSTEM", ["system"]), isHidden: true };
const lead = person("lead", "MEMBER", ["content"], ["content"]);
const member = person("member", "MEMBER", ["content"]);
const peer = person("peer", "MEMBER", ["content"]);
const salesMember = person("sales", "MEMBER", ["sales"]);
const adsAndSales = person("mitali", "MEMBER", ["ads", "sales"]);
const switchedOff = { ...person("off", "MEMBER", ["content"]), active: false };

const settingsOn = { membersSeeTeamTasks: true };
const settingsOff = { membersSeeTeamTasks: false };

function task(owner: Person, createdBy: Person, teamId = owner.teamIds[0]!): TaskFacts {
  return { ownerId: owner.id, createdById: createdBy.id, teamId, ownerLevel: owner.accessLevel };
}

describe("effectiveLevel", () => {
  it("treats a member who leads a team as LEAD", () => {
    expect(effectiveLevel(lead)).toBe("LEAD");
    expect(effectiveLevel(member)).toBe("MEMBER");
    expect(effectiveLevel(admin)).toBe("ADMIN");
  });
});

describe("canSeeTask", () => {
  const contentTask = task(peer, lead);
  const salesTask = task(salesMember, salesMember);

  it.each([founder, manager, admin, system])("company-wide viewers see every task (%s)", (p) => {
    expect(canSeeTask(p, salesTask, settingsOff)).toBe(true);
  });

  it("member sees own and given tasks", () => {
    expect(canSeeTask(member, task(member, lead), settingsOff)).toBe(true);
    expect(canSeeTask(member, task(salesMember, member), settingsOff)).toBe(true);
  });

  it("member sees team tasks only when the setting is on", () => {
    expect(canSeeTask(member, contentTask, settingsOn)).toBe(true);
    expect(canSeeTask(member, contentTask, settingsOff)).toBe(false);
  });

  it("member never sees another team's tasks", () => {
    expect(canSeeTask(member, salesTask, settingsOn)).toBe(false);
  });

  it("member with an extra team sees that team's tasks", () => {
    expect(canSeeTask(adsAndSales, salesTask, settingsOn)).toBe(true);
  });

  it("lead sees their team's tasks even when the setting is off", () => {
    expect(canSeeTask(lead, contentTask, settingsOff)).toBe(true);
    expect(canSeeTask(lead, salesTask, settingsOff)).toBe(false);
  });

  it("switched-off people see nothing", () => {
    expect(canSeeTask(switchedOff, task(switchedOff, switchedOff), settingsOn)).toBe(false);
  });
});

describe("canAssignTo", () => {
  it("founder can assign to anyone visible", () => {
    expect(canAssignTo(founder, manager)).toBe(true);
    expect(canAssignTo(founder, salesMember)).toBe(true);
  });

  it("manager can assign to anyone except founders", () => {
    expect(canAssignTo(manager, admin)).toBe(true);
    expect(canAssignTo(manager, founder)).toBe(false);
  });

  it("admin can assign to members, leads and admins only", () => {
    expect(canAssignTo(admin, member)).toBe(true);
    expect(canAssignTo(admin, lead)).toBe(true);
    expect(canAssignTo(admin, person("admin2", "ADMIN", ["admin"]))).toBe(true);
    expect(canAssignTo(admin, manager)).toBe(false);
    expect(canAssignTo(admin, founder)).toBe(false);
  });

  it("lead can assign to self and members of their teams only", () => {
    expect(canAssignTo(lead, lead)).toBe(true);
    expect(canAssignTo(lead, member)).toBe(true);
    expect(canAssignTo(lead, salesMember)).toBe(false);
    expect(canAssignTo(lead, admin)).toBe(false);
  });

  it("member can assign to self only", () => {
    expect(canAssignTo(member, member)).toBe(true);
    expect(canAssignTo(member, peer)).toBe(false);
    expect(canAssignTo(member, lead)).toBe(false);
  });

  it("nobody can assign to hidden or switched-off people", () => {
    expect(canAssignTo(founder, system)).toBe(false);
    expect(canAssignTo(founder, switchedOff)).toBe(false);
  });
});

describe("canManageTask / canUpdateTask", () => {
  it("founder manages everything", () => {
    expect(canManageTask(founder, task(manager, manager))).toBe(true);
  });

  it("manager manages everything except founders' tasks", () => {
    expect(canManageTask(manager, task(member, lead))).toBe(true);
    expect(canManageTask(manager, task(founder, founder))).toBe(false);
  });

  it("admin manages tasks of members and leads only", () => {
    expect(canManageTask(admin, task(lead, lead))).toBe(true);
    expect(canManageTask(admin, task(manager, founder))).toBe(false);
  });

  it("lead manages tasks in their teams", () => {
    expect(canManageTask(lead, task(member, admin))).toBe(true);
    expect(canManageTask(lead, task(salesMember, salesMember))).toBe(false);
  });

  it("member manages only tasks they created for themselves", () => {
    expect(canManageTask(member, task(member, member))).toBe(true);
    expect(canManageTask(member, task(member, lead))).toBe(false);
  });

  it("owner can always update status and progress", () => {
    expect(canUpdateTask(member, task(member, lead))).toBe(true);
    expect(canUpdateTask(peer, task(member, lead))).toBe(false);
  });

  it("members can comment on their team's read-only tasks", () => {
    expect(canComment(peer, task(member, lead), settingsOn)).toBe(true);
    expect(canUpdateTask(peer, task(member, lead))).toBe(false);
  });
});

describe("people and access", () => {
  it("only founders, admins and the system account manage people", () => {
    expect(canManagePeople(founder)).toBe(true);
    expect(canManagePeople(admin)).toBe(true);
    expect(canManagePeople(system)).toBe(true);
    expect(canManagePeople(manager)).toBe(false);
    expect(canManagePeople(lead)).toBe(false);
    expect(canManagePeople(member)).toBe(false);
  });

  it("admins may grant up to ADMIN, never MANAGER or FOUNDER", () => {
    expect(grantableLevels(admin)).toEqual(["ADMIN", "MEMBER"]);
    expect(canSetLevel(admin, member, "ADMIN")).toBe(true);
    expect(canSetLevel(admin, member, "FOUNDER")).toBe(false);
    expect(canSetLevel(admin, member, "MANAGER")).toBe(false);
  });

  it("admins cannot edit founders or the manager", () => {
    expect(canEditPerson(admin, founder)).toBe(false);
    expect(canEditPerson(admin, manager)).toBe(false);
    expect(canSetLevel(admin, manager, "MEMBER")).toBe(false);
  });

  it("founders may grant any level", () => {
    expect(canSetLevel(founder, member, "MANAGER")).toBe(true);
    expect(canSetLevel(founder, member, "FOUNDER")).toBe(true);
  });

  it("announcements: only people the Super Admin picked (plus the Super Admin)", () => {
    for (const p of [founder, admin, manager, lead, member]) {
      expect(canPostAnnouncement(p, false)).toBe(false);
      expect(canPostAnnouncement(p, true)).toBe(true);
    }
  });
});

describe("approverFor", () => {
  const at = (n: number) => `2026-01-0${n}T00:00:00Z`;
  const entry = (p: Person, mainTeamId: string, reportsTo: string | null, n: number) => ({
    ...p,
    mainTeamId,
    reportsTo,
    createdAt: at(n),
  });

  const directory: Directory = {
    people: [
      entry(founder, "management", null, 1),
      entry(manager, "management", "founder", 2),
      entry(admin, "admin", "manager", 3),
      entry(lead, "content", "manager", 4),
      entry(member, "content", "manager", 5),
      entry(salesMember, "sales", "admin", 6),
    ],
  };

  it("member goes to their team lead", () => {
    expect(approverFor("member", directory)).toBe("lead");
  });

  it("member without a lead goes to reports_to", () => {
    expect(approverFor("sales", directory)).toBe("admin");
  });

  it("lead and admin go to the manager", () => {
    expect(approverFor("lead", directory)).toBe("manager");
    expect(approverFor("admin", directory)).toBe("manager");
  });

  it("manager goes to a founder, founders to nobody", () => {
    expect(approverFor("manager", directory)).toBe("founder");
    expect(approverFor("founder", directory)).toBeNull();
  });
});

describe("Super Admin (above Admin)", () => {
  const superAdmin = person("super", "SUPER_ADMIN", ["management"]);

  it("Super Admin can give work to anyone and manage every task", () => {
    expect(canAssignTo(superAdmin, founder)).toBe(true);
    expect(canManageTask(superAdmin, task(founder, founder))).toBe(true);
  });

  it("Admins and the Manager cannot give work to the Super Admin or change their tasks", () => {
    expect(canAssignTo(founder, superAdmin)).toBe(false);
    expect(canAssignTo(manager, superAdmin)).toBe(false);
    expect(canManageTask(founder, task(superAdmin, superAdmin))).toBe(false);
    expect(canManageTask(manager, task(founder, superAdmin))).toBe(false);
  });

  it("only the Super Admin can make or edit a Super Admin", () => {
    expect(grantableLevels(superAdmin)).toContain("SUPER_ADMIN");
    expect(grantableLevels(founder)).not.toContain("SUPER_ADMIN");
    expect(canEditPerson(founder, superAdmin)).toBe(false);
    expect(canEditPerson(superAdmin, founder)).toBe(true);
    expect(canEditPerson(admin, founder)).toBe(false);
  });

  it("Super Admin manages people and posts announcements", () => {
    expect(canManagePeople(superAdmin)).toBe(true);
    expect(canPostAnnouncement(superAdmin, false)).toBe(true);
    expect(isSuperAdmin(superAdmin)).toBe(true);
    expect(isSuperAdmin(founder)).toBe(false);
  });

  it("only the Super Admin renames a team from Admin → Members (owner, 2026-12-02)", () => {
    expect(canRenameTeams(superAdmin)).toBe(true);
    for (const p of [founder, admin, manager, lead, member]) {
      expect(canRenameTeams(p)).toBe(false);
    }
  });

  it("an Admin's 'need more time' goes to the Super Admin", () => {
    const directory: Directory = {
      people: [
        { ...superAdmin, mainTeamId: "management", reportsTo: null, createdAt: "2026-01-02" },
        { ...founder, mainTeamId: "management", reportsTo: null, createdAt: "2026-01-01" },
        { ...manager, mainTeamId: "management", reportsTo: null, createdAt: "2026-01-03" },
      ],
    };
    expect(approverFor("founder", directory)).toBe("super");
    expect(approverFor("manager", directory)).toBe("founder");
    expect(approverFor("super", directory)).toBeNull();
  });
});

describe("tools & credentials", () => {
  const superAdmin = person("super", "SUPER_ADMIN", ["management"]);
  const aiMember = person("ai", "MEMBER", ["ai"]);
  const aiExtra = person("ai2", "MEMBER", ["content", "ai"]);
  it("AI Automation, the Manager, Admins and the Super Admin see logins without asking", () => {
    for (const p of [aiMember, aiExtra, manager, founder, superAdmin]) {
      expect(canSeeLoginDirectly(p, "ai")).toBe(true);
      expect(canManageTools(p, "ai")).toBe(true);
      expect(canDecideToolAccess(p, "ai")).toBe(true);
    }
  });
  it("HR Admins and HODs of other teams must ask, but still see the list", () => {
    for (const p of [admin, lead]) {
      expect(canSeeLoginDirectly(p, "ai")).toBe(false);
      expect(canDecideToolAccess(p, "ai")).toBe(false);
      expect(canSeeToolsList(p, "ai")).toBe(true);
      expect(canRequestTool(p, "ai")).toBe(true);
    }
  });
  it("a plain Employee no longer sees the list at all (owner, 2026-11-24)", () => {
    expect(canSeeToolsList(member, "ai")).toBe(false);
    expect(canRequestTool(member, "ai")).toBe(false);
  });
  it("switched-off people get nothing", () => {
    const gone = { ...aiMember, active: false };
    expect(isToolsKeeper(gone, "ai")).toBe(false);
    expect(canSeeToolsList(gone, "ai")).toBe(false);
    expect(canRequestTool(gone, "ai")).toBe(false);
  });
  it("without a tools team only leaders are keepers", () => {
    expect(isToolsKeeper(aiMember, null)).toBe(false);
    expect(isToolsKeeper(manager, null)).toBe(true);
  });
});

describe("groups", () => {
  const custom = (myRole: "admin" | "member" | null) =>
    ({ kind: "group", systemKey: null, teamId: null, myRole }) as const;
  it("admins-only groups: admins and leaders send, members only read", () => {
    expect(canSendWhenAdminsOnly(member, custom("admin"))).toBe(true);
    expect(canSendWhenAdminsOnly(member, custom("member"))).toBe(false);
    expect(canSendWhenAdminsOnly(manager, custom("member"))).toBe(true);
    expect(canSendWhenAdminsOnly(manager, custom(null))).toBe(false);
    expect(canSetAdminsOnly(member, custom("admin"))).toBe(true);
    expect(canSetAdminsOnly(member, custom("member"))).toBe(false);
    const dm = { kind: "dm", systemKey: null, teamId: null, myRole: "member" } as const;
    expect(canSetAdminsOnly(manager, dm)).toBe(false);
  });
  it("a group's admin and leaders manage it; members only leave", () => {
    expect(groupPowers(member, custom("admin")).manageMembers).toBe(true);
    expect(groupPowers(member, custom("member")).manageMembers).toBe(false);
    expect(groupPowers(member, custom("member")).leave).toBe(true);
    expect(groupPowers(manager, custom(null)).manageMembers).toBe(true);
    expect(groupPowers(founder, custom(null)).rename).toBe(true);
  });
  it("HODs manage groups they are in and their team's group (guests only)", () => {
    expect(groupPowers(lead, custom("member")).manageMembers).toBe(true);
    const team = { kind: "team", systemKey: null, teamId: "content", myRole: "member" } as const;
    expect(groupPowers(lead, team)).toMatchObject({
      manageMembers: true,
      guestsOnly: true,
      makeAdmin: true,
      leave: false,
    });
    expect(groupPowers(member, team).manageMembers).toBe(false);
    expect(groupPowers(member, team).makeAdmin).toBe(false);
  });
  it("only leaders add guests to All HODs; nobody leaves it", () => {
    const hods = { kind: "group", systemKey: "hods", teamId: null, myRole: "member" } as const;
    expect(groupPowers(lead, hods).manageMembers).toBe(false);
    expect(groupPowers(lead, hods).makeAdmin).toBe(false);
    expect(groupPowers(manager, hods).manageMembers).toBe(true);
    expect(groupPowers(manager, hods).makeAdmin).toBe(true);
    expect(groupPowers(manager, hods).leave).toBe(false);
  });
  it("make admin works the same everywhere now — team groups and All HODs included (owner, 2026-12-02)", () => {
    const team = { kind: "team", systemKey: null, teamId: "content", myRole: "member" } as const;
    const hods = { kind: "group", systemKey: "hods", teamId: null, myRole: "member" } as const;
    const superAdmin = person("super", "SUPER_ADMIN", ["management"]);
    for (const p of [manager, founder, superAdmin]) {
      expect(groupPowers(p, team).makeAdmin).toBe(true);
      expect(groupPowers(p, hods).makeAdmin).toBe(true);
    }
    // A plain Employee still can't, in either kind.
    expect(groupPowers(member, team).makeAdmin).toBe(false);
    expect(groupPowers(member, hods).makeAdmin).toBe(false);
  });
  it("Manager, Admin and Super Admin archive a custom group; nobody else can (owner, 2026-11-24)", () => {
    const superAdmin = person("super", "SUPER_ADMIN", ["management"]);
    for (const p of [manager, founder, superAdmin]) {
      expect(groupPowers(p, custom(null)).archive).toBe(true);
    }
    for (const p of [admin, lead, member]) {
      expect(groupPowers(p, custom("admin")).archive).toBe(false);
    }
  });
  it("HR Admins also rename a custom group, but don't manage members or archive it", () => {
    expect(groupPowers(admin, custom(null)).rename).toBe(true);
    expect(groupPowers(admin, custom(null)).manageMembers).toBe(false);
    expect(groupPowers(admin, custom(null)).archive).toBe(false);
  });
  it('team groups and All HODs are never archivable, and only the Super Admin can rename them (owner, 2026-12-02: "Super Admin only")', () => {
    const team = { kind: "team", systemKey: null, teamId: "content", myRole: "admin" } as const;
    const hods = { kind: "group", systemKey: "hods", teamId: null, myRole: "admin" } as const;
    const superAdmin = person("super", "SUPER_ADMIN", ["management"]);
    for (const p of [manager, founder, superAdmin]) {
      expect(groupPowers(p, team).archive).toBe(false);
      expect(groupPowers(p, hods).archive).toBe(false);
    }
    for (const p of [manager, founder]) {
      expect(groupPowers(p, team).rename).toBe(false);
      expect(groupPowers(p, hods).rename).toBe(false);
    }
    expect(groupPowers(superAdmin, team).rename).toBe(true);
    expect(groupPowers(superAdmin, hods).rename).toBe(true);
  });
  it("the AI & Automation team runs announcements like a WhatsApp admin, but never leaves or archives it (owner, 2026-11-30)", () => {
    const announcement = {
      kind: "announcement",
      systemKey: null,
      teamId: null,
      myRole: "member",
    } as const;
    const aiMember = person("ai", "MEMBER", ["ai"]);
    const aiLead = person("ai-lead", "MEMBER", ["ai"], ["ai"]);
    for (const p of [aiMember, aiLead, manager, founder]) {
      expect(groupPowers(p, announcement, "ai")).toMatchObject({
        manageMembers: true,
        guestsOnly: true,
        rename: true,
        makeAdmin: true,
        leave: false,
        archive: false,
      });
    }
    expect(groupPowers(member, announcement, "ai").rename).toBe(false);
    expect(groupPowers(admin, announcement, "ai").rename).toBe(false);
    expect(groupPowers(aiMember, announcement, null).rename).toBe(false);
    expect(groupPowers(aiMember, announcement).rename).toBe(false);
  });
});

describe("labels", () => {
  it("HODs, managers and admins make labels; employees do not", () => {
    expect(canManageLabels(lead)).toBe(true);
    expect(canManageLabels(manager)).toBe(true);
    expect(canManageLabels(admin)).toBe(true);
    expect(canManageLabels(founder)).toBe(true);
    expect(canManageLabels(member)).toBe(false);
    expect(canManageLabels({ ...lead, active: false })).toBe(false);
  });
});

describe("switch view (owner, 2026-11-24)", () => {
  const superAdmin = person("super", "SUPER_ADMIN", ["management"]);
  const system = { ...person("system", "SYSTEM", ["system"]), isHidden: true };
  it("only the Super Admin may switch", () => {
    for (const p of [founder, manager, admin, lead, member]) {
      expect(canSwitchAccount(p)).toBe(false);
    }
    expect(canSwitchAccount(superAdmin)).toBe(true);
    expect(canSwitchAccount({ ...superAdmin, active: false })).toBe(false);
  });
  it("may switch to any other active, non-hidden person — never a Super Admin or SYSTEM", () => {
    for (const p of [founder, manager, admin, lead, member]) {
      expect(canBeSwitchedTo(p)).toBe(true);
    }
    expect(canBeSwitchedTo(superAdmin)).toBe(false);
    expect(canBeSwitchedTo(system)).toBe(false);
    expect(canBeSwitchedTo({ ...member, active: false })).toBe(false);
    expect(canBeSwitchedTo({ ...member, isHidden: true })).toBe(false);
  });
});

describe("multiple roles for one person (owner, 2026-11-25)", () => {
  const superAdmin = person("super", "SUPER_ADMIN", ["management"]);
  it("only the Super Admin may grant extra roles", () => {
    for (const p of [founder, manager, admin, lead, member]) {
      expect(canGrantRoles(p)).toBe(false);
    }
    expect(canGrantRoles(superAdmin)).toBe(true);
  });
  it("never lets Super Admin itself be a switchable level", () => {
    expect(SWITCHABLE_LEVELS).not.toContain("SUPER_ADMIN");
    expect(SWITCHABLE_LEVELS).not.toContain("SYSTEM");
  });
  it("who may be granted extra roles is the same as who may be switched to", () => {
    expect(canBeGrantedRoles).toBe(canBeSwitchedTo);
  });
});
