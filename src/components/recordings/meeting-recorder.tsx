"use client";

import { CloudUpload, Mic, Square } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  attachRecordingPartAction,
  finishRecordingAction,
  prepareRecordingPartAction,
  startRecordingAction,
} from "@/app/(app)/recordings/actions";
import { Input } from "@/components/ui/field";
import { baseMime, pickRecordingType } from "@/lib/chat-files";
import { MAX_MEETING_SECONDS, PART_SECONDS, clock } from "@/lib/recordings";
import { uploadPrepared } from "@/lib/upload";
import { cn } from "@/lib/utils";
import { allPieces, removePiece, savePiece, type StoredPiece } from "./recording-store";

/**
 * Big one-tap meeting recorder (owner, 2026-12-17). Records in 5-minute pieces; every
 * 10 seconds the piece so far is saved on the phone, and each finished piece is
 * uploaded and transcribed straight away. Anything not yet uploaded (no signal, app
 * closed) stays on the phone and is sent the next time MV Connect opens.
 */
export function MeetingRecorder() {
  const t = useTranslations("recordings");
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [state, setState] = useState<"idle" | "starting" | "recording" | "saving">("idle");
  const [elapsed, setElapsed] = useState(0);
  const [waiting, setWaiting] = useState(0);
  const [finishedId, setFinishedId] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState(false);

  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const recordingId = useRef<string | null>(null);
  const partNo = useRef(0);
  const startedAt = useRef(0);
  const stopping = useRef(false);
  const wakeLock = useRef<{ release(): Promise<void> } | null>(null);
  const uploading = useRef(false);
  const listener = useRef<{ ctx: AudioContext; analyser: AnalyserNode } | null>(null);
  const lastSoundAt = useRef(0);
  const lastReminder = useRef(0);
  const titleRef = useRef(title);
  useEffect(() => {
    titleRef.current = title;
  });

  // ---- Upload whatever is waiting on the phone, oldest first -------------------
  const drain = useCallback(async () => {
    if (uploading.current) return;
    uploading.current = true;
    try {
      for (;;) {
        const pieces = await allPieces();
        const ready = pieces.filter(
          (p) => p.complete || p.recordingId !== recordingId.current, // left over from before
        );
        setWaiting(pieces.length);
        const piece = ready[0];
        if (!piece) break;
        if (!(await uploadPiece(piece))) break; // no signal: try again in a little while
        await removePiece(piece.key);
      }
      setWaiting((await allPieces()).length);
    } finally {
      uploading.current = false;
    }
  }, []);

  useEffect(() => {
    void drain();
    const id = setInterval(() => void drain(), 20_000);
    const online = () => void drain();
    window.addEventListener("online", online);
    return () => {
      clearInterval(id);
      window.removeEventListener("online", online);
    };
  }, [drain]);

  // ---- Keep the screen awake while recording (phones stop the mic when asleep) ---
  async function keepAwake() {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> };
      };
      wakeLock.current = (await nav.wakeLock?.request("screen")) ?? null;
    } catch {
      wakeLock.current = null;
    }
  }
  useEffect(() => {
    const again = () => {
      if (document.visibilityState === "visible" && recorder.current) void keepAwake();
    };
    document.addEventListener("visibilitychange", again);
    return () => document.removeEventListener("visibilitychange", again);
  }, []);

  // ---- Warn before leaving while recording or while pieces are still on the phone
  useEffect(() => {
    if (state !== "recording" && state !== "saving") return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [state]);

  // ---- One piece: a fresh MediaRecorder on the same microphone -------------------
  function recordPiece() {
    const mic = stream.current;
    const id = recordingId.current;
    if (!mic || !id) return;
    const type = pickRecordingType();
    const rec = new MediaRecorder(mic, {
      ...(type ? { mimeType: type } : {}),
      audioBitsPerSecond: 48_000,
    });
    const no = partNo.current;
    const pieceStart = Date.now();
    const chunks: Blob[] = [];
    const piece = (complete: boolean, last = false): StoredPiece => ({
      key: `${id}:${no}`,
      recordingId: id,
      partNo: no,
      mime: baseMime(rec.mimeType || type || "audio/webm"),
      startedAt: pieceStart,
      seconds: Math.round((Date.now() - pieceStart) / 1000),
      blob: new Blob(chunks, { type: baseMime(rec.mimeType || type || "audio/webm") }),
      complete,
      last,
      title: last ? titleRef.current : undefined,
    });
    rec.ondataavailable = (e) => {
      if (!e.data.size) return;
      chunks.push(e.data);
      if (rec.state === "recording") void savePiece(piece(false)).catch(() => undefined);
    };
    rec.onstop = () => {
      const last = stopping.current;
      void savePiece(piece(true, last))
        .catch(() => toast.error(t("phoneStorageFull")))
        .then(() => {
          if (last) setLastSaved(true);
          return drain();
        });
      if (!last) {
        partNo.current += 1;
        recordPiece();
      } else {
        mic.getTracks().forEach((track) => track.stop());
        stream.current = null;
        recorder.current = null;
        void wakeLock.current?.release().catch(() => undefined);
        wakeLock.current = null;
      }
    };
    rec.start(10_000);
    recorder.current = rec;
    // Start the next piece after 5 minutes.
    setTimeout(() => {
      if (recorder.current === rec && rec.state === "recording") rec.stop();
    }, PART_SECONDS * 1000);
  }

  /** Listens to the microphone level, to notice a recording nobody is using. */
  function listen(mic: MediaStream | null) {
    lastSoundAt.current = Date.now();
    if (!mic || typeof AudioContext === "undefined") return;
    try {
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      ctx.createMediaStreamSource(mic).connect(analyser);
      listener.current = { ctx, analyser };
      if (ctx.state !== "running") void ctx.resume().catch(() => undefined);
    } catch {
      listener.current = null;
    }
  }

  async function start() {
    if (state !== "idle") return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error(t("notSupported"));
      return;
    }
    setState("starting");
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      setState("idle");
      toast.error(t("micBlocked"));
      return;
    }
    const result = await startRecordingAction(titleRef.current).catch(() => null);
    if (!result?.ok) {
      stream.current?.getTracks().forEach((track) => track.stop());
      stream.current = null;
      setState("idle");
      toast.error(t("couldNotStart"));
      return;
    }
    recordingId.current = result.id;
    listen(stream.current);
    partNo.current = 0;
    stopping.current = false;
    startedAt.current = Date.now();
    setElapsed(0);
    setFinishedId(null);
    setLastSaved(false);
    await keepAwake();
    recordPiece();
    setState("recording");
    lastReminder.current = Date.now();
    void remind(t("reminderStart"));
  }

  function stop() {
    if (state !== "recording") return;
    stopping.current = true;
    void listener.current?.ctx.close().catch(() => undefined);
    listener.current = null;
    void clearReminder();
    recorder.current?.stop();
    setFinishedId(recordingId.current);
    setState("saving");
  }

  // Clock + the 3-hour limit.
  useEffect(() => {
    if (state !== "recording") return;
    const id = setInterval(() => {
      const seconds = Math.floor((Date.now() - startedAt.current) / 1000);
      setElapsed(seconds);
      if (seconds >= MAX_MEETING_SECONDS) {
        toast.info(t("limitReached"));
        stop();
        return;
      }
      // Anything above a whisper counts as sound.
      if (soundLevel(listener.current) > SOUND_LEVEL) lastSoundAt.current = Date.now();
      if (Date.now() - lastSoundAt.current > SILENCE_STOP_MS) {
        // Forgotten or pressed by mistake: stop and save after 10 quiet minutes.
        toast.info(t("silenceStopped"));
        stop();
        void clearReminder().then(() => remind(t("silenceStopped"), true));
        return;
      }
      if (Date.now() - lastReminder.current >= REMIND_EVERY_MS) {
        lastReminder.current = Date.now();
        void remind(t("reminder", { time: clock(seconds) }));
      }
    }, 500);
    return () => clearInterval(id);
  });

  // When every piece of the finished recording is on the server, go back to idle.
  useEffect(() => {
    if (state !== "saving" || !lastSaved || !finishedId) return;
    const id = setInterval(async () => {
      const left = (await allPieces()).filter((p) => p.recordingId === finishedId);
      if (left.length > 0) return;
      setState("idle");
      setLastSaved(false);
      setTitle("");
      recordingId.current = null;
      toast.success(t("saved"));
      router.refresh();
    }, 1000);
    return () => clearInterval(id);
  }, [state, lastSaved, finishedId, router, t]);

  const recording = state === "recording";
  return (
    <section className="flex flex-col items-center gap-4 rounded-3xl border border-line bg-surface p-5 shadow-xs">
      {!recording && state !== "saving" && (
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={200}
          placeholder={t("titlePlaceholder")}
          aria-label={t("titlePlaceholder")}
          className="w-full"
        />
      )}
      <button
        type="button"
        onClick={() => (recording ? stop() : void start())}
        disabled={state === "starting" || state === "saving"}
        aria-label={recording ? t("stop") : t("start")}
        className={cn(
          "flex size-36 flex-col items-center justify-center gap-1 rounded-full font-bold text-white shadow-lg transition active:scale-95 disabled:opacity-60",
          recording ? "animate-pulse bg-red" : "bg-red hover:brightness-110",
        )}
      >
        {recording ? (
          <Square className="size-12 fill-white" aria-hidden />
        ) : (
          <Mic className="size-14" aria-hidden />
        )}
        <span className="text-sm">{recording ? t("stop") : t("start")}</span>
      </button>
      <p className="text-center text-2xl font-bold tabular-nums" aria-live="polite">
        {recording ? clock(elapsed) : state === "saving" ? t("saving") : t("tapToRecord")}
      </p>
      {recording && (
        <p className="text-center text-sm text-muted">
          {t("recordingHint", { max: MAX_MEETING_SECONDS / 3600 })}
        </p>
      )}
      {waiting > 0 && (
        <p className="flex items-center gap-2 text-sm text-muted">
          <CloudUpload className="size-4" aria-hidden />
          {t("piecesWaiting", { count: waiting })}
        </p>
      )}
      {finishedId && state === "idle" && (
        <Link href={`/recordings/${finishedId}`} className="font-semibold text-ink underline">
          {t("openLast")}
        </Link>
      )}
    </section>
  );
}

/** Upload one piece, record it on the server, then ask for its transcript. */
async function uploadPiece(piece: StoredPiece): Promise<boolean> {
  try {
    if (piece.blob.size === 0) return true; // nothing recorded in it
    const meta = { partNo: piece.partNo, mime: piece.mime, size: piece.blob.size };
    const prepared = await prepareRecordingPartAction(piece.recordingId, meta);
    if (!prepared.ok) return prepared.error === "notFound"; // recording gone: drop it
    const { error } = await uploadPrepared(prepared, piece.blob, piece.mime);
    if (error) return false;
    const attached = await attachRecordingPartAction(piece.recordingId, {
      ...meta,
      path: prepared.path,
      durationSeconds: Math.min(PART_SECONDS * 2, Math.max(0, piece.seconds)),
    });
    if (!attached.ok) return false;
    if (piece.last || !piece.complete) {
      await finishRecordingAction(piece.recordingId, piece.last ? (piece.title ?? null) : null);
    }
    // Transcribe now (a plain request: server actions run one at a time, and this one
    // takes a while); if it fails the 5-minute timer does it.
    void fetch("/api/recordings/transcribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ partId: attached.partId }),
    }).catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}

/** Remind every 5 minutes that the phone is recording (owner: "people often forget"). */
const REMIND_EVERY_MS = 5 * 60 * 1000;
/** Stop and save after 10 minutes without any sound (pressed by mistake / forgotten). */
const SILENCE_STOP_MS = 10 * 60 * 1000;
const SOUND_LEVEL = 0.01;
const REMINDER_TAG = "mv-recording";

function soundLevel(listener: { ctx: AudioContext; analyser: AnalyserNode } | null): number {
  // Can't listen (no audio access, or the phone paused it): never treat as silence,
  // so a real meeting is never stopped by mistake.
  if (!listener || listener.ctx.state !== "running") return 1;
  const { analyser } = listener;
  const data = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(data);
  let sum = 0;
  for (const v of data) sum += v * v;
  return Math.sqrt(sum / data.length);
}

/** Buzz + a notification (shows even with the screen off or another app open). */
async function remind(body: string, finished = false) {
  try {
    navigator.vibrate?.(finished ? [400] : [300, 150, 300]);
  } catch {
    // no vibration on this device
  }
  try {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.showNotification("MV Connect", {
      body,
      tag: REMINDER_TAG,
      // renotify: buzz again for each reminder, not just replace silently.
      ...({ renotify: true } as object),
      requireInteraction: !finished,
      icon: "/icons/icon-192.png?v=2",
      data: { url: "/recordings" },
    });
  } catch {
    // notifications not available: the buzz and the screen still show it
  }
}

async function clearReminder() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    for (const n of (await reg?.getNotifications({ tag: REMINDER_TAG })) ?? []) n.close();
  } catch {
    // nothing to clear
  }
}
