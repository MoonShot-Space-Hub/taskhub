"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { attachNoteFileAction, prepareNoteUploadAction } from "@/app/(app)/notes/actions";
import { baseMime, isAllowedMime, pickRecordingType, recordingExt } from "@/lib/chat-files";
import { MAX_NOTE_FILE_BYTES, MAX_RECORDING_SECONDS } from "@/lib/notes";
import { shrinkImage } from "@/lib/shrink-image";
import { createBrowserSupabase } from "@/lib/supabase/client";

export type UploadError = "fileTooBig" | "fileType" | "generic";

/** Puts a photo / PDF / recording into one of my notes. Photos are made smaller first. */
export async function uploadToNote(
  noteId: string,
  input: Blob,
  inputName: string,
  durationSeconds: number | null = null,
): Promise<{ ok: true } | { ok: false; error: UploadError }> {
  let blob = input;
  let name = inputName;
  if (input instanceof File && input.type.startsWith("image/")) {
    ({ blob, name } = await shrinkImage(input));
  }
  const mime = baseMime(blob.type || "application/octet-stream");
  if (!isAllowedMime(mime)) return { ok: false, error: "fileType" };
  if (blob.size > MAX_NOTE_FILE_BYTES) return { ok: false, error: "fileTooBig" };
  try {
    const prepared = await prepareNoteUploadAction(noteId, { name, mime, size: blob.size });
    if (!prepared.ok) {
      return {
        ok: false,
        error:
          prepared.error === "fileTooBig" || prepared.error === "fileType"
            ? prepared.error
            : "generic",
      };
    }
    const { error } = await createBrowserSupabase()
      .storage.from("chat-files")
      .uploadToSignedUrl(prepared.path, prepared.token, blob, { contentType: mime });
    if (error) return { ok: false, error: "generic" };
    const result = await attachNoteFileAction(noteId, {
      path: prepared.path,
      name,
      mime,
      size: blob.size,
      durationSeconds,
    });
    return result.ok ? { ok: true } : { ok: false, error: "generic" };
  } catch {
    return { ok: false, error: "generic" };
  }
}

/** Plain words for an upload problem. */
export function useUploadErrorText() {
  const t = useTranslations("notes");
  const te = useTranslations("errors");
  return (error: UploadError) =>
    error === "fileTooBig" ? t("fileTooBig") : error === "fileType" ? t("fileType") : te("generic");
}

/**
 * Audio recorder: up to 30 minutes, small files (32 kbit/s, M4A where possible).
 * `onDone` gets the recording when it is stopped with "save" (or at 30 minutes).
 */
export function useRecorder(onDone: (blob: Blob, name: string, seconds: number) => void) {
  const t = useTranslations("notes");
  const tm = useTranslations("messages");
  const [recording, setRecording] = useState<{ started: number } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const keepOnStop = useRef(true);
  const startedAt = useRef(0);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error(tm("voiceNotSupported"));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = pickRecordingType();
      const recorder = new MediaRecorder(stream, {
        ...(type ? { mimeType: type } : {}),
        audioBitsPerSecond: 32_000,
      });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        recorderRef.current = null;
        if (!keepOnStop.current) return;
        const seconds = Math.min(
          MAX_RECORDING_SECONDS,
          Math.round((Date.now() - startedAt.current) / 1000),
        );
        const blob = new Blob(chunks, { type: baseMime(recorder.mimeType || "audio/webm") });
        const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
        doneRef.current(blob, `recording-${stamp}.${recordingExt(blob.type)}`, seconds);
      };
      recorder.start(10_000); // a piece every 10 s, so a long recording is never lost at the end
      recorderRef.current = recorder;
      keepOnStop.current = true;
      startedAt.current = Date.now();
      setElapsed(0);
      setRecording({ started: startedAt.current });
    } catch {
      toast.error(tm("micBlocked"));
    }
  }

  function stop(keep: boolean) {
    keepOnStop.current = keep;
    recorderRef.current?.stop();
    setRecording(null);
  }

  // Tick the clock; stop and save by itself at 30 minutes.
  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => {
      const seconds = Math.floor((Date.now() - recording.started) / 1000);
      setElapsed(seconds);
      if (seconds >= MAX_RECORDING_SECONDS) {
        keepOnStop.current = true;
        recorderRef.current?.stop();
        setRecording(null);
        toast.info(t("recordingLimit"));
      }
    }, 500);
    return () => clearInterval(id);
  }, [recording, t]);

  // Leaving the screen while recording: stop the microphone (nothing is saved).
  useEffect(
    () => () => {
      keepOnStop.current = false;
      recorderRef.current?.stop();
    },
    [],
  );

  return { recording: recording !== null, elapsed, start, stop };
}
