import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { Button, Card } from "@/components/ui";
import { getCurrentUser, getMyTeams } from "@/lib/data";
import { CreateTeamForm } from "./create-team-form";

export const metadata: Metadata = { title: "Create your team" };

export default async function OnboardingPage() {
  const user = await getCurrentUser();
  const teams = await getMyTeams();
  if (teams.length > 0) redirect("/dashboard");

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md p-6">
        <h1 className="text-lg font-semibold">
          Welcome{user.full_name ? `, ${user.full_name.split(" ")[0]}` : ""}!
        </h1>
        <p className="mb-5 mt-1 text-sm text-muted">
          Create a team to start tracking projects. Waiting for an invite instead? Ask a teammate to
          invite <span className="font-medium text-foreground">{user.email}</span>, then reload
          this page.
        </p>
        <CreateTeamForm />
        <form action={signOut} className="mt-4 text-center">
          <Button type="submit" variant="ghost">
            Log out
          </Button>
        </form>
      </Card>
    </main>
  );
}
