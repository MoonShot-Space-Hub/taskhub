"use client";

import { useEffect } from "react";

/**
 * The liquid-glass surfaces' soft cursor-follow glow (owner, 2026-11-27: "the arrow...
 * getting the water effect... keep that minimal"). One listener for the whole app; it
 * only ever sets `--mx`/`--my` on the `.glass` element currently under the pointer, which
 * the "glass" utility (globals.css) reads to position the glow. Skipped entirely for a
 * touch device or "reduce motion" — this never reaches a phone either way, since a
 * touchscreen has no hover-capable pointer to track.
 */
export function GlassCursor() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    let frame = 0;
    let lastTarget: HTMLElement | null = null;

    const onMove = (e: PointerEvent) => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const el = (e.target as HTMLElement | null)?.closest<HTMLElement>(".glass") ?? null;
        if (el !== lastTarget) {
          lastTarget?.style.removeProperty("--mx");
          lastTarget?.style.removeProperty("--my");
          lastTarget = el;
        }
        if (!el) return;
        const rect = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${((e.clientX - rect.left) / rect.width) * 100}%`);
        el.style.setProperty("--my", `${((e.clientY - rect.top) / rect.height) * 100}%`);
      });
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (frame) cancelAnimationFrame(frame);
      lastTarget?.style.removeProperty("--mx");
      lastTarget?.style.removeProperty("--my");
    };
  }, []);

  return null;
}
