import { Sidebar } from "@/components/sidebar";
import { displayName } from "@/components/ui";
import { getCurrentTeam, getCurrentUser, getMyTeams, getProjects } from "@/lib/data";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const [teams, team] = await Promise.all([getMyTeams(), getCurrentTeam()]);
  const projects = await getProjects(team.id);

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar
        userName={displayName(user)}
        userEmail={user.email}
        teams={teams}
        currentTeamId={team.id}
        projects={projects.map(({ id, name, color }) => ({ id, name, color }))}
      />
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8">{children}</main>
    </div>
  );
}
