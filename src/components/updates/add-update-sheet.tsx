"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { addUpdateItemAction } from "@/app/(app)/news/actions";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Textarea } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import type { UpdateKind } from "@/lib/updates";
import { Chip } from "./chip";

/** HODs and the Super Admin: add a video link or a number, and pick who sees it. */
export function AddUpdateSheet({
  kind,
  teams,
  onClose,
}: {
  kind: UpdateKind;
  teams: { id: string; name: string }[];
  onClose: () => void;
}) {
  const t = useTranslations("news.add");
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const video = kind === "video";

  function save(form: FormData) {
    const text = (name: string) => String(form.get(name) ?? "");
    startSaving(async () => {
      const result = await addUpdateItemAction({
        kind,
        title: text("title"),
        value: text("value"),
        note: text("note"),
        source: text("source"),
        url: text("url"),
        teamIds,
      });
      if (!result.ok) return setError(t(`errors.${result.error}`));
      toast.success(t("saved"));
      onClose();
    });
  }

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()} title={t(`title.${kind}`)}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save(new FormData(e.currentTarget));
        }}
        className="flex flex-col gap-4"
      >
        {video && (
          <Field label={t("videoLink")}>
            <Input name="url" type="url" required maxLength={2000} placeholder="https://" />
          </Field>
        )}
        <Field label={video ? t("videoTitle") : t("statTitle")}>
          <Input
            name="title"
            required
            maxLength={200}
            placeholder={video ? undefined : t(`titleExample.${kind}`)}
          />
        </Field>
        {!video && (
          <>
            <Field label={t("value")}>
              <Input name="value" required maxLength={40} placeholder={t("valueExample")} />
            </Field>
            <Field label={t("source")} hint={t("sourceHint")}>
              <Input name="source" required maxLength={120} />
            </Field>
            <Field label={t("sourceLink")}>
              <Input name="url" type="url" maxLength={2000} placeholder="https://" />
            </Field>
          </>
        )}
        <Field label={t("note")}>
          <Textarea name="note" maxLength={500} />
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 font-medium">{t("who")}</legend>
          <div className="flex flex-wrap gap-2">
            <Chip on={teamIds.length === 0} onClick={() => setTeamIds([])}>
              {t("everyone")}
            </Chip>
            {teams.map((team) => (
              <Chip
                key={team.id}
                on={teamIds.includes(team.id)}
                onClick={() =>
                  setTeamIds((ids) =>
                    ids.includes(team.id) ? ids.filter((x) => x !== team.id) : [...ids, team.id],
                  )
                }
              >
                {team.name}
              </Chip>
            ))}
          </div>
        </fieldset>
        <ErrorText>{error}</ErrorText>
        <Button type="submit" disabled={saving} block>
          {t("save")}
        </Button>
      </form>
    </Sheet>
  );
}
