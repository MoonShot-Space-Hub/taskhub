"use client";

import { Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { revokeToolAccessAction } from "@/app/(app)/tools/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ToolAccessByPerson as ToolAccessByPersonRow } from "@/server/admin-access";

/** Super Admin: everyone with a live tool login, across every tool, with "Take back". */
export function ToolAccessByPerson({
  rows,
  empty,
}: {
  rows: ToolAccessByPersonRow[];
  empty: string;
}) {
  const t = useTranslations("adminAccess");
  const te = useTranslations("errors");
  const [pending, startTransition] = useTransition();
  const [confirmId, setConfirmId] = useState<string | null>(null);

  if (rows.length === 0) return <Card className="text-muted">{empty}</Card>;

  return (
    <ul className="flex flex-col gap-2">
      {rows.map((r) => (
        <Card key={r.employeeId} className="flex flex-col gap-2">
          <p className="font-semibold [overflow-wrap:anywhere]">
            {r.name}
            {r.pendingCount > 0 && (
              <span className="ml-2 text-sm font-normal text-muted">
                {t("pendingCount", { count: r.pendingCount })}
              </span>
            )}
          </p>
          <ul className="flex flex-col gap-1.5">
            {r.tools.map((x) => (
              <li
                key={x.accessId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sunken px-3 py-2"
              >
                <span>{x.toolName}</span>
                {confirmId === x.accessId ? (
                  <span className="flex items-center gap-2">
                    <span className="text-sm text-muted">{t("revokeConfirm")}</span>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={pending}
                      onClick={() =>
                        startTransition(async () => {
                          const result = await revokeToolAccessAction(x.accessId);
                          setConfirmId(null);
                          if (result.ok) toast.success(t("revoked"));
                          else toast.error(te(`tool.${result.error ?? "generic"}`));
                        })
                      }
                    >
                      <Undo2 aria-hidden /> {t("revoke")}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setConfirmId(null)}>
                      {t("cancel")}
                    </Button>
                  </span>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    onClick={() => setConfirmId(x.accessId)}
                  >
                    <Undo2 aria-hidden /> {t("revoke")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </ul>
  );
}
