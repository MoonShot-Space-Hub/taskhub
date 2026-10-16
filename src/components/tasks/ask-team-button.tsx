"use client";

import { Send } from "lucide-react";
import { useTaskSheet } from "./task-sheet-provider";

export function AskTeamButton({ label }: { label: string }) {
  const { openAskTeam } = useTaskSheet();
  return (
    <button
      type="button"
      onClick={openAskTeam}
      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-surface px-4 font-semibold hover:bg-sunken"
    >
      <Send className="size-5" aria-hidden />
      {label}
    </button>
  );
}
