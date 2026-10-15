import type { Metadata } from "next";
import { Avatar, Card, PageHeader, displayName } from "@/components/ui";
import { getCurrentTeam, getCurrentUser, getTeamInvites, getTeamMembers } from "@/lib/data";
import { CancelInviteButton, InviteForm, ProfileForm, RemoveMemberButton } from "./team-forms";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage() {
  const user = await getCurrentUser();
  const team = await getCurrentTeam();
  const [members, invites] = await Promise.all([getTeamMembers(team.id), getTeamInvites(team.id)]);
  const isOwner = members.some((m) => m.user_id === user.id && m.role === "owner");

  return (
    <>
      <PageHeader title="Team" description={`People in ${team.name}.`} />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-6">
          <Card>
            <ul className="divide-y divide-border">
              {members.map((m) => (
                <li key={m.user_id} className="flex items-center gap-3 px-5 py-3">
                  <Avatar name={displayName(m.profile)} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {displayName(m.profile)}
                      {m.user_id === user.id && <span className="text-muted"> (you)</span>}
                    </p>
                    <p className="truncate text-xs text-muted">{m.profile.email}</p>
                  </div>
                  <span className="rounded bg-surface-muted px-2 py-0.5 text-xs capitalize text-muted">
                    {m.role}
                  </span>
                  {isOwner && m.user_id !== user.id && (
                    <RemoveMemberButton userId={m.user_id} name={displayName(m.profile)} />
                  )}
                </li>
              ))}
            </ul>
          </Card>

          {invites.length > 0 && (
            <Card>
              <h2 className="border-b border-border px-5 py-3 text-sm font-semibold">
                Pending invites
              </h2>
              <ul className="divide-y divide-border">
                {invites.map((invite) => (
                  <li key={invite.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                    <span className="min-w-0 flex-1 truncate">{invite.email}</span>
                    <CancelInviteButton inviteId={invite.id} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <div className="flex flex-col gap-6">
          <Card className="p-5">
            <h2 className="font-semibold">Invite a teammate</h2>
            <p className="mb-4 mt-1 text-sm text-muted">
              They join automatically when they sign up or log in with this email.
            </p>
            <InviteForm />
          </Card>
          <Card className="p-5">
            <h2 className="mb-4 font-semibold">Your profile</h2>
            <ProfileForm fullName={user.full_name} />
          </Card>
        </div>
      </div>
    </>
  );
}
