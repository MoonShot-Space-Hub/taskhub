import { redirect } from "next/navigation";
import { BottomNav, SideNav } from "@/components/bottom-nav";
import { getCurrentEmployee } from "@/lib/session";
import { createSessionClient } from "@/lib/supabase/server";

/**
 * Signed-in app. Phones: one column with four big bottom buttons.
 * Computers: side menu on the left and a wide content area.
 */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const me = await getCurrentEmployee(); // sends strangers to /sign-in or /not-allowed
  // People with a starting password must choose their own before using the app.
  if (me.mustChangePassword) redirect("/change-password");
  await (await createSessionClient()).rpc("touch_last_seen");

  return (
    <div className="flex min-h-dvh">
      <SideNav name={me.name} email={me.email} />
      <div className="flex min-w-0 flex-1 flex-col">
        <main className="mx-auto w-full max-w-[560px] flex-1 px-4 pt-6 pb-28 lg:max-w-5xl lg:px-10 lg:pt-10 lg:pb-12">
          {children}
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
