"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Phones: the chat list OR one chat. Computers: the list on the left and the open
 * chat on the right, together exactly one screen high (main's padding = 5.5rem):
 * the list scrolls in its own column and the chat in its own box, so scrolling one
 * never moves the other or the message box.
 */
export function MessagesShell({ list, children }: { list: ReactNode; children: ReactNode }) {
  const pathname = usePathname();
  const inChat = pathname !== "/messages";
  return (
    <div className="grid grid-cols-1 gap-4 lg:h-[calc(100dvh-5.5rem)] lg:grid-cols-[22rem_1fr]">
      <aside
        className={cn(
          "lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pr-1",
          inChat && "hidden lg:block",
        )}
      >
        {list}
      </aside>
      <section className={cn("lg:min-h-0 lg:overflow-y-auto", !inChat && "hidden lg:block")}>
        {children}
      </section>
    </div>
  );
}
