"use client";

import { Archive, Copy, Download, MessageCircle, Pencil, RotateCcw, Share2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  archiveRecordingAction,
  renameRecordingAction,
  retryTranscriptAction,
  shareRecordingAction,
} from "@/app/(app)/recordings/actions";
import { ChatPickerSheet } from "@/components/messages/chat-extras";
import { Button } from "@/components/ui/button";
import { recordingExt } from "@/lib/chat-files";
import { makeZip } from "@/lib/zip";

type Piece = { id: string; partNo: number; mime: string };

/**
 * One recording's buttons (owner, 2026-12-18): share into a chat, share outside
 * (WhatsApp etc.), download everything as one zip, copy the transcript; plus rename,
 * try again and remove for the recorder.
 */
export function RecordingTools({
  recordingId,
  title,
  fileTitle,
  transcript,
  pieces,
  canRename,
  canManage,
  canRetry,
  transcribing,
}: {
  recordingId: string;
  title: string;
  /** Name for downloaded files: title or date. */
  fileTitle: string;
  transcript: string;
  pieces: Piece[];
  canRename: boolean;
  canManage: boolean;
  canRetry: boolean;
  transcribing: boolean;
}) {
  const t = useTranslations("recordings");
  const te = useTranslations("errors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState<"zip" | "share" | null>(null);

  // Transcript still coming: check quietly every 20 s (no page reload) and reload the
  // page once, when it is ready.
  useEffect(() => {
    if (!transcribing) return;
    const id = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      const res = await fetch(`/api/recordings/status?id=${recordingId}`, { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<{ state: string }>) : null))
        .catch(() => null);
      if (res && res.state !== "working") {
        clearInterval(id);
        router.refresh();
      }
    }, 20_000);
    return () => clearInterval(id);
  }, [transcribing, recordingId, router]);

  const safeName =
    fileTitle
      .replace(/[^\p{L}\p{N} _.-]+/gu, "")
      .trim()
      .slice(0, 60) || "meeting";

  /** The transcript + every audio piece, as files. */
  async function collectFiles(): Promise<File[]> {
    const files: File[] = [
      new File(
        [`${title || fileTitle}\n\n${transcript || t("transcriptNone")}\n`],
        `${safeName} - transcript.txt`,
        { type: "text/plain" },
      ),
    ];
    for (const piece of pieces) {
      const res = await fetch(`/api/recordings/audio?part=${piece.id}`, { cache: "no-store" });
      if (!res.ok) throw new Error("audio");
      const ext = recordingExt(piece.mime);
      // Android's share sheet accepts audio/x-m4a, not audio/mp4.
      const type = ext === "m4a" ? "audio/x-m4a" : piece.mime;
      files.push(
        new File([await res.arrayBuffer()], `${safeName} - part ${piece.partNo + 1}.${ext}`, {
          type,
        }),
      );
    }
    return files;
  }

  async function downloadAll() {
    setBusy("zip");
    try {
      const files = await collectFiles();
      const entries = await Promise.all(
        files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })),
      );
      const url = URL.createObjectURL(makeZip(entries));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${safeName}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      toast.error(te("generic"));
    } finally {
      setBusy(null);
    }
  }

  async function shareOutside() {
    setBusy("share");
    try {
      const text = `${title || fileTitle}\n\n${transcript}`.slice(0, 60_000);
      if (navigator.share) {
        const files = await collectFiles().catch(() => [] as File[]);
        if (files.length && navigator.canShare?.({ files })) {
          await navigator.share({ title: title || fileTitle, files });
        } else {
          await navigator.share({ title: title || fileTitle, text });
        }
      } else {
        await navigator.clipboard.writeText(text);
        toast.success(t("copied"));
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        toast.error(te("generic"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" size="sm" onClick={() => setPicking(true)}>
        <MessageCircle /> {t("shareChat")}
      </Button>
      <Button
        variant="secondary"
        size="sm"
        disabled={busy !== null}
        onClick={() => void shareOutside()}
      >
        <Share2 /> {busy === "share" ? t("preparing") : t("share")}
      </Button>
      <Button
        variant="secondary"
        size="sm"
        disabled={busy !== null}
        onClick={() => void downloadAll()}
      >
        <Download /> {busy === "zip" ? t("preparing") : t("downloadAll")}
      </Button>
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
      {picking && (
        <ChatPickerSheet
          title={t("shareChat")}
          doneText={t("sharedChat")}
          onSend={(chatIds) => shareRecordingAction(recordingId, chatIds)}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}
