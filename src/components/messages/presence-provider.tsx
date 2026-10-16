"use client";

import { createContext, use, useEffect, useState, type ReactNode } from "react";
import { createBrowserSupabase } from "@/lib/supabase/client";

const Ctx = createContext<ReadonlySet<string>>(new Set());

/**
 * Who is online right now (Supabase Realtime presence). Everyone signed in joins one
 * channel with their employee id; nothing is stored. "Last seen" comes from
 * employees.last_seen_at, which the app updates on every page.
 */
export function PresenceProvider({ meId, children }: { meId: string; children: ReactNode }) {
  const [online, setOnline] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    const supabase = createBrowserSupabase();
    const channel = supabase.channel("online", { config: { presence: { key: meId } } });
    channel
      .on("presence", { event: "sync" }, () => {
        setOnline(new Set(Object.keys(channel.presenceState())));
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void channel.track({ at: Date.now() });
      });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [meId]);

  return <Ctx value={online}>{children}</Ctx>;
}

export function useOnline() {
  return use(Ctx);
}
