"use client";

import { FileText } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createAiReportAction } from "@/app/(app)/reports/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Select } from "@/components/ui/field";
import { REPORT_PERIODS, type ReportScope } from "@/lib/ai-reports";

/** Pick whose work and which period; the AI writes the report (takes a few seconds). */
export function ReportForm({
  scopes,
  teams,
}: {
  scopes: ReportScope[];
  teams: { id: string; name: string }[];
}) {
  const t = useTranslations("reports");
  const router = useRouter();
  const [scope, setScope] = useState<ReportScope>("me");
  const [teamId, setTeamId] = useState(teams[0]?.id ?? "");
  const [period, setPeriod] = useState<string>("last7");
  const [busy, startTransition] = useTransition();

  const write = () =>
    startTransition(async () => {
      const result = await createAiReportAction({ scope, teamId, period });
      if (result.ok) {
        toast.success(t("ready"));
        router.refresh();
      } else toast.error(t(`errors.${result.error}`));
    });

  return (
    <Card className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t("whose")}>
          <Select
            id="report-scope"
            value={scope}
            onChange={(e) => setScope(e.target.value as ReportScope)}
          >
            {scopes.map((s) => (
              <option key={s} value={s}>
                {t(`scope.${s}`)}
              </option>
            ))}
          </Select>
        </Field>
        {scope === "team" && (
          <Field label={t("team")}>
            <Select id="report-team" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label={t("period")}>
          <Select id="report-period" value={period} onChange={(e) => setPeriod(e.target.value)}>
            {REPORT_PERIODS.map((p) => (
              <option key={p} value={p}>
                {t(`periods.${p}`)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Button onClick={write} disabled={busy} className="self-start">
        <FileText aria-hidden /> {busy ? t("writing") : t("write")}
      </Button>
      <p className="text-sm text-muted">{t("hint")}</p>
    </Card>
  );
}
