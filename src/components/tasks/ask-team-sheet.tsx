"use client";

import { Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { askAnotherTeamAction } from "@/app/(app)/messages/actions";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { istDate } from "@/lib/dates";
import { useTaskSheet } from "./task-sheet-provider";

/** "Ask another team": goes to that team's HOD (or the manager). */
export function AskTeamSheet({ onClose }: { onClose: () => void }) {
  const t = useTranslations("askTeam");
  const te = useTranslations("errors");
  const { askTeams } = useTaskSheet();
  const [teamId, setTeamId] = useState("");
  const [message, setMessage] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await askAnotherTeamAction(teamId, message, dueDate || null);
      if (result.ok) {
        toast.success(t("sent"));
        onClose();
      } else {
        setError(te(`chat.${result.error}`));
      }
    });
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("title")}
      description={t("hint")}
    >
      <form onSubmit={submit} className="flex flex-col gap-5">
        <Field label={t("team")}>
          <Select required value={teamId} onChange={(e) => setTeamId(e.target.value)}>
            <option value="" disabled>
              —
            </option>
            {askTeams.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("what")}>
          <Textarea
            required
            maxLength={1000}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </Field>
        <Field label={t("byWhen")}>
          <Input
            type="date"
            min={istDate()}
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </Field>
        {error && <ErrorText>{error}</ErrorText>}
        <Button type="submit" size="lg" block disabled={pending || !teamId || !message.trim()}>
          <Send /> {t("send")}
        </Button>
      </form>
    </Sheet>
  );
}
