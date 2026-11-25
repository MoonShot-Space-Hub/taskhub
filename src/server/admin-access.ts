import "server-only";
import { hasAiByLevel } from "@/lib/ai-access";
import { canBeSwitchedTo, type AccessLevel } from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { loadAiAccessAdmin, type AiAccessRow } from "./ai-access";
import { loadDirectory } from "./directory";
import { loadTools } from "./tool-queries";

/**
 * Super Admin's "Access & grants" (owner, 2026-11-24): one screen with everyone's
 * access level, tool access and AI access together, instead of three separate screens
 * (Admin → People, Tools, Admin → AI). Additive — reads the same tables those already
 * do; grants/revokes still go through their existing, unchanged server functions.
 */

export type ToolAccessByPerson = {
  employeeId: string;
  name: string;
  tools: { accessId: string; toolName: string }[];
  pendingCount: number;
};

export type AdminAccessOverview = {
  people: {
    id: string;
    name: string;
    team: string;
    accessLevel: AccessLevel;
    aiByLevel: boolean;
    ai: boolean;
    reports: boolean;
  }[];
  aiRows: (AiAccessRow & { name: string })[];
  aiCandidates: { id: string; name: string }[];
  toolRequests: { id: string; person: string; tool: string; reason: string; requestedAt: string }[];
  toolSuggestions: { id: string; person: string; tool: string; team: string; reason: string }[];
  toolAccessByPerson: ToolAccessByPerson[];
  switchCandidates: { id: string; name: string; team: string }[];
};

export async function loadAdminAccessOverview(
  me: CurrentEmployee,
): Promise<AdminAccessOverview | null> {
  if (me.accessLevel !== "SUPER_ADMIN") return null;

  const [{ teams, people }, aiRows, toolsData] = await Promise.all([
    loadDirectory(),
    loadAiAccessAdmin(me),
    loadTools(me),
  ]);
  const activePeople = people.filter((p) => p.active && !p.isHidden && p.accessLevel !== "SYSTEM");
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? "—";
  const teamName = (id: string) => teams.find((x) => x.id === id)?.name ?? "—";
  const toolName = (id: string) => toolsData.tools.find((x) => x.id === id)?.name ?? "—";
  const myAi = (employeeId: string) => (aiRows ?? []).filter((r) => r.employeeId === employeeId);

  const peopleRows = activePeople
    .map((p) => {
      const byLevel = hasAiByLevel({ accessLevel: p.accessLevel, active: true });
      const granted = myAi(p.id).filter((r) => r.status === "approved");
      return {
        id: p.id,
        name: p.name,
        team: teamName(p.mainTeamId),
        accessLevel: p.accessLevel,
        aiByLevel: byLevel,
        ai: byLevel || granted.some((r) => r.kind === "ai"),
        reports: byLevel || granted.some((r) => r.kind === "reports"),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const toolRequests = toolsData.access
    .filter((a) => a.status === "pending")
    .flatMap((a) => {
      const tool = toolsData.tools.find((x) => x.id === a.toolId);
      return tool
        ? [
            {
              id: a.id,
              person: nameOf(a.employeeId),
              tool: tool.name,
              reason: a.reason,
              requestedAt: a.requestedAt,
            },
          ]
        : [];
    });
  const toolSuggestions = toolsData.tools
    .filter((x) => x.status === "suggested")
    .map((x) => ({
      id: x.id,
      person: nameOf(x.createdBy),
      tool: x.name,
      team: teamName(x.teamId),
      reason: x.reason,
    }));

  const byPerson = new Map<string, ToolAccessByPerson>();
  for (const a of toolsData.access) {
    if (a.status !== "approved" && a.status !== "pending") continue;
    const row = byPerson.get(a.employeeId) ?? {
      employeeId: a.employeeId,
      name: nameOf(a.employeeId),
      tools: [],
      pendingCount: 0,
    };
    if (a.status === "approved") row.tools.push({ accessId: a.id, toolName: toolName(a.toolId) });
    else row.pendingCount += 1;
    byPerson.set(a.employeeId, row);
  }
  const toolAccessByPerson = [...byPerson.values()]
    .filter((r) => r.tools.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    people: peopleRows,
    aiRows: (aiRows ?? []).map((r) => ({ ...r, name: nameOf(r.employeeId) })),
    aiCandidates: activePeople
      .filter((p) => !hasAiByLevel({ accessLevel: p.accessLevel, active: true }))
      .map((p) => ({ id: p.id, name: p.name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    toolRequests,
    toolSuggestions,
    toolAccessByPerson,
    switchCandidates: activePeople
      .filter((p) =>
        canBeSwitchedTo({ accessLevel: p.accessLevel, active: p.active, isHidden: p.isHidden }),
      )
      .map((p) => ({ id: p.id, name: p.name, team: teamName(p.mainTeamId) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}
