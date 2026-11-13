"use client";

import { Plus, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { addPosterAction, removePosterAction } from "@/app/(app)/admin/announcements/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Select } from "@/components/ui/field";

/** Super Admin: pick who (besides you) may post announcements. */
export function PostersAdmin({
  posters,
  candidates,
}: {
  posters: { id: string; name: string }[];
  candidates: { id: string; name: string }[];
}) {
  const t = useTranslations("announcements");
  const [person, setPerson] = useState(candidates[0]?.id ?? "");
  const [busy, startTransition] = useTransition();

  const run = (action: () => Promise<{ ok: boolean }>, okText: string) =>
    startTransition(async () => {
      const result = await action();
      if (result.ok) toast.success(okText);
      else toast.error(t("failed"));
    });

  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="posters" className="flex flex-col gap-2">
        <h2 id="posters" className="text-lg font-semibold">
          {t("whoPosts")} ({posters.length + 1})
        </h2>
        <Card className="flex items-center gap-3 text-muted">{t("youAlways")}</Card>
        {posters.map((p) => (
          <Card key={p.id} className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">{p.name}</p>
            <Button
              variant="danger"
              size="sm"
              disabled={busy}
              onClick={() => run(() => removePosterAction(p.id), t("removed"))}
            >
              <Undo2 aria-hidden /> {t("remove")}
            </Button>
          </Card>
        ))}
      </section>
      {candidates.length > 0 && (
        <Card className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">{t("add")}</h2>
          <Field label={t("person")}>
            <Select id="poster-person" value={person} onChange={(e) => setPerson(e.target.value)}>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Button
            className="self-start"
            disabled={busy || !person}
            onClick={() => run(() => addPosterAction(person), t("added"))}
          >
            <Plus aria-hidden /> {t("addButton")}
          </Button>
        </Card>
      )}
    </div>
  );
}
