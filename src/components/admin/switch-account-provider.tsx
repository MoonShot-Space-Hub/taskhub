"use client";

import { createContext, use, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { SwitchAccount } from "./switch-account";
import { Sheet } from "@/components/ui/sheet";
import type { SwitchCandidate } from "@/server/impersonation";

const Ctx = createContext<() => void>(() => {});

/**
 * Opens "Switch view" from a button on Home / in Admin → Access & grants (no keyboard
 * shortcut — owner, 2026-11-26). Super Admin only — a no-op when not enabled (owner,
 * 2026-11-25).
 */
export function SwitchAccountProvider({
  enabled,
  candidates,
  children,
}: {
  enabled: boolean;
  candidates: SwitchCandidate[];
  children: ReactNode;
}) {
  const t = useTranslations("impersonation");
  const [open, setOpen] = useState(false);

  return (
    <Ctx value={() => setOpen(true)}>
      {children}
      {enabled && (
        <Sheet open={open} onOpenChange={setOpen} title={t("switchTitle")}>
          <SwitchAccount candidates={candidates} onDone={() => setOpen(false)} />
        </Sheet>
      )}
    </Ctx>
  );
}

/** A button anywhere can open "Switch view" with this. */
export function useSwitchAccountOpen() {
  return use(Ctx);
}
