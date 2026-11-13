"use client";

import { GraduationCap } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { MeetingSheet } from "@/components/planner/meeting-sheet";
import { Button } from "@/components/ui/button";

/** Super Admin: schedule a training for one or more departments. */
export function NewTrainingButton() {
  const t = useTranslations("trainings");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <GraduationCap aria-hidden /> {t("new")}
      </Button>
      {open && <MeetingSheet kind="training" onClose={() => setOpen(false)} />}
    </>
  );
}
