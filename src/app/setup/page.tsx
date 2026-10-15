import { redirect } from "next/navigation";
import { Card } from "@/components/ui";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export default function SetupPage() {
  if (isSupabaseConfigured) redirect("/dashboard");

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-16">
      <Card className="p-6">
        <h1 className="text-lg font-semibold">Connect TaskHub to Supabase</h1>
        <p className="mt-2 text-sm text-muted">
          TaskHub stores teams, projects and tasks in a Supabase database. Add your project keys to
          finish setup.
        </p>
        <ol className="mt-5 list-decimal space-y-2 pl-5 text-sm">
          <li>Create a free project at supabase.com.</li>
          <li>
            In the SQL Editor, run <code className="font-mono">supabase/migrations/0001_init.sql</code>.
          </li>
          <li>
            Copy <code className="font-mono">.env.example</code> to{" "}
            <code className="font-mono">.env.local</code> and fill in the URL and publishable key
            from Project Settings → API.
          </li>
          <li>Restart the dev server.</li>
        </ol>
      </Card>
    </main>
  );
}
