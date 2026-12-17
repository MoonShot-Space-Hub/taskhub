"use client";

import { Archive, Copy, Pencil, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  archiveRecordingAction,
  renameRecordingAction,
  retryTranscriptAction,
} from "@/app/(app)/recordings/actions";
import { Button } from "@/components/ui/button";

/** Copy transcript · Rename · Try again · Remove — for one recording. */
export function RecordingTools({
  recordingId,
  title,
  transcript,
  canRename,
  canManage,
  canRetry,
  refreshWhileWorking,
}: {
  recordingId: string;
  title: string;
  transcript: string;
  canRename: boolean;
  canManage: boolean;
  canRetry: boolean;
  refreshWhileWorking: boolean;
}) {
  const t = useTranslations("recordings");
  const te = useTranslations("errors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [, setTick] = useState(0);

  // Transcript still coming: look again every 20 seconds.
  useEffect(() => {
    if (!refreshWhileWorking) return;
    const id = setInterval(() => {
      router.refresh();
      setTick((n) => n + 1);
    }, 20_000);
    return () => clearInterval(id);
  }, [refreshWhileWorking, router]);

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="secondary"
        size="sm"
        disabled={!transcript}
        onClick={() =>
          void navigator.clipboard
            .writeText(transcript)
            .then(() => toast.success(t("copied")))
            .catch(() => toast.error(te("generic")))
        }
      >
        <Copy /> {t("copy")}
      </Button>
      {canRename && (
        <Button
          variant="secondary"
          size="sm"
          disabled={pending}
          onClick={() => {
            const next = window.prompt(t("renamePrompt"), title);
            if (next === null) return;
            startTransition(async () => {
              const result = await renameRecordingAction(recordingId, next);
              if (!result.ok) toast.error(te("generic"));
            });
          }}
        >
          <Pencil /> {t("rename")}
        </Button>
      )}
      {canRetry && (
        <Button
          variant="secondary"
          size="sm"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await retryTranscriptAction(recordingId);
              if (result.ok) toast.success(t("retrying"));
              else toast.error(te("generic"));
            })
          }
        >
          <RotateCcw /> {t("retry")}
        </Button>
      )}
      {canManage && (
        <Button
          variant="danger"
          size="sm"
          disabled={pending}
          onClick={() => {
            if (!window.confirm(t("removeConfirm"))) return;
            startTransition(async () => {
              const result = await archiveRecordingAction(recordingId);
              if (result.ok) router.push("/recordings");
              else toast.error(te("generic"));
            });
          }}
        >
          <Archive /> {t("remove")}
        </Button>
      )}
    </div>
  );
}
