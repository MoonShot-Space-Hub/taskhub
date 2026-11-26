import "server-only";
import type { AccessLevel } from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { loadDirectory } from "./directory";
import { switchCandidatesFrom, type SwitchCandidate } from "./impersonation";
import { loadTools } from "./tool-queries";

/**
 * Super Admin's "Access & grants" (owner, 2026-11-24): one screen with everyone's
 * access level and tool access together, instead of two separate screens (Admin →
 * People, Tools). Additive — reads the same tables those already do; grants/revokes
 * still go through their existing, unchanged server functions. AI access is gone from
 * here too now — there's no AI feature left to grant access to (owner, 2026-11-26).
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
  }[];
  toolRequests: { id: string; person: string; tool: string; reason: string; requestedAt: string }[];
  toolSuggestions: { id: string; person: string; tool: string; team: string; reason: string }[];
  toolAccessByPerson: ToolAccessByPerson[];
  switchCandidates: SwitchCandidate[];
};

export async function loadAdminAccessOverview(
  me: CurrentEmployee,
): Promise<AdminAccessOverview | null> {
  if (me.accessLevel !== "SUPER_ADMIN") return null;

  const [{ teams, people }, toolsData] = await Promise.all([loadDirectory(), loadTools(me)]);
  const activePeople = people.filter((p) => p.active && !p.isHidden && p.accessLevel !== "SYSTEM");
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? "—";
  const teamName = (id: string) => teams.find((x) => x.id === id)?.name ?? "—";
  const toolName = (id: string) => toolsData.tools.find((x) => x.id === id)?.name ?? "—";

  const peopleRows = activePeople
    .map((p) => ({
      id: p.id,
      name: p.name,
      team: teamName(p.mainTeamId),
      accessLevel: p.accessLevel,
    }))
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
    toolRequests,
    toolSuggestions,
    toolAccessByPerson,
    switchCandidates: switchCandidatesFrom(people, teams),
  };
}
