"use client";

import { ArrowLeftRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { startImpersonationAction } from "@/app/actions/impersonation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";

type Candidate = { id: string; name: string; team: string };

/** Super Admin: switch to view/act as someone else, fully, until switching back. */
export function SwitchAccount({ candidates }: { candidates: Candidate[] }) {
  const t = useTranslations("impersonation");
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const matches = candidates
    .filter((c) => c.name.toLowerCase().includes(search.trim().toLowerCase()))
    .slice(0, 30);
  const confirming = candidates.find((c) => c.id === confirmId) ?? null;

  if (confirming) {
    return (
      <div className="flex flex-col gap-3 rounded-2xl border border-haldi/40 bg-haldi/10 p-4">
        <p>{t("confirm", { name: confirming.name })}</p>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await startImpersonationAction(confirming.id);
                if (result.ok) {
                  toast.success(t("switched", { name: confirming.name }));
                  router.push("/");
                  router.refresh();
                } else {
                  toast.error(t(`errors.${result.error ?? "generic"}`));
                  setConfirmId(null);
                }
              })
            }
          >
            <ArrowLeftRight aria-hidden /> {t("switchButton")}
          </Button>
          <Button variant="ghost" onClick={() => setConfirmId(null)}>
            {t("cancel")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={t("searchPeople")}
        aria-label={t("searchPeople")}
      />
      {search.trim() && (
        <ul className="max-h-72 overflow-y-auto rounded-2xl border border-line">
          {matches.length === 0 && <li className="px-4 py-3 text-muted">{t("nobodyFound")}</li>}
          {matches.map((c) => (
            <li key={c.id} className="border-b border-line last:border-0">
              <button
                type="button"
                onClick={() => setConfirmId(c.id)}
                className="flex min-h-14 w-full items-center justify-between gap-2 px-4 py-2 text-left hover:bg-sunken"
              >
                <span className="font-medium">{c.name}</span>
                <span className="text-sm text-muted">{c.team}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
