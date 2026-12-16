"use client";

/**
 * The short "pop" played when a new message or alert arrives while MV Connect is open,
 * like WhatsApp's in-app sound. Made here with the Web Audio API (two soft notes), so
 * there is no audio file to download and nothing copied from another app.
 *
 * When the app is closed or in the background, the phone/computer itself plays its own
 * notification sound for the push alert (public/sw.js) — browsers do not let a website
 * choose that sound.
 *
 * On/off per device in Me → Phone alerts ("Alert sound"); on by default.
 */

const KEY = "mv-alert-sound";
/** Never more than one sound in this window (a message and its alert arrive together). */
const GAP_MS = 1500;

let ctx: AudioContext | null = null;
let lastPlayed = 0;

export function alertSoundOn(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setAlertSoundOn(on: boolean) {
  try {
    window.localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // Private mode without storage: the sound just stays on for this visit.
  }
}

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  return ctx;
}

/**
 * Browsers keep sound off until the person has tapped or typed on the page once.
 * Call this once at start-up: the first tap/key quietly wakes the sound up.
 */
export function unlockAlertSound() {
  if (typeof window === "undefined") return () => {};
  const wake = () => {
    const c = audio();
    if (c && c.state === "suspended") void c.resume().catch(() => {});
  };
  window.addEventListener("pointerdown", wake, { passive: true });
  window.addEventListener("keydown", wake);
  return () => {
    window.removeEventListener("pointerdown", wake);
    window.removeEventListener("keydown", wake);
  };
}

/** One soft note: a quick rise in volume, then a fast fade, like a water drop. */
function note(c: AudioContext, freq: number, start: number, length: number, peak: number) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, start);
  // A small upward bend gives the "pop" feel.
  osc.frequency.exponentialRampToValueAtTime(freq * 1.12, start + length * 0.6);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(c.destination);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

/**
 * Play the alert sound, if it is on, the page is in front, and no sound played just now.
 * `force` (the Me screen's "Play" button) skips the on/visible/gap checks.
 */
export function playAlertSound({ force = false }: { force?: boolean } = {}) {
  if (!force) {
    if (!alertSoundOn()) return;
    if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
    const now = Date.now();
    if (now - lastPlayed < GAP_MS) return;
    lastPlayed = now;
  }
  const c = audio();
  if (!c) return;
  if (c.state === "suspended") void c.resume().catch(() => {});
  const t = c.currentTime + 0.01;
  note(c, 880, t, 0.09, 0.18);
  note(c, 1318.5, t + 0.085, 0.16, 0.14);
}
