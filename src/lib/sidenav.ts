/** Cookie that remembers whether someone chose to keep the computer side menu open.
 *  By default (owner, 2026-12-21) it stays folded to round icons and opens over the
 *  page while the pointer is on it; "pinned" keeps it open. */
export const SIDENAV_COOKIE = "taskhub_sidenav";

export const isSideNavCollapsed = (value: string | undefined) => value !== "pinned";
