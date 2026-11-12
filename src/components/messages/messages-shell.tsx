"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Phones: the chat list OR one chat. Computers: the list on the left and the open
 * chat on the right.
 */
export function MessagesShell({ list, children }: { list: ReactNode; children: ReactNode }) {
  const pathname = usePathname();
  const inChat = pathname !== "/messages";
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[22rem_1fr]">
      <aside className={cn(inChat && "hidden lg:block")}>{list}</aside>
      <section className={cn(!inChat && "hidden lg:block")}>{children}</section>
    </div>
  );
}
