import { BottomNav } from "@/components/bottom-nav";
import { getCurrentEmployee } from "@/lib/session";
import { createSessionClient } from "@/lib/supabase/server";

/** Signed-in app: 560px column on desktop, four big bottom buttons. */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  await getCurrentEmployee(); // sends strangers to /sign-in or /not-allowed
  await (await createSessionClient()).rpc("touch_last_seen");

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col">
      <main className="flex-1 px-4 pt-6 pb-28">{children}</main>
      <BottomNav />
    </div>
  );
}
