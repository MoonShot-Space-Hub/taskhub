/**
 * When the person last touched the app (tap, key, scroll, mouse). Screens left open
 * on a desk all day use this to check the server less often while nobody is looking
 * at them — each check is a request to the Cloudflare Worker and to the database.
 * Browser-only; on the server everyone counts as active.
 */
let lastActive = Date.now();
let listening = false;

const mark = () => {
  lastActive = Date.now();
};

function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  for (const event of ["pointerdown", "keydown", "wheel", "touchstart", "scroll"]) {
    window.addEventListener(event, mark, { passive: true, capture: true });
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") mark();
  });
}

/** No tap, key or scroll for this long → treat the screen as unattended. */
export const IDLE_AFTER_MS = 5 * 60_000;

/** Has nobody touched the app for `ms`? Starts listening on first use. */
export function isUserIdle(ms: number = IDLE_AFTER_MS): boolean {
  listen();
  return Date.now() - lastActive > ms;
}
