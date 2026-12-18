"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Back arrows go back to where the person came from, and Esc does the same (owner,
 * 2026-12-18: "after clicking on escape button... it should go back from where it
 * came"). Works for every link or button marked `data-back-link`:
 * - a back link's click goes one step back in the browser history, as long as this
 *   tab has moved between pages in the app; otherwise (opened straight from a link
 *   or after a reload) it follows its own `href` to the parent page;
 * - Esc presses the page's back link, unless a pop-up or menu is open (Esc closes
 *   that first) or the person is typing in a box.
 */
export function BackNav() {
  const pathname = usePathname();
  const router = useRouter();
  const visits = useRef(0);

  useEffect(() => {
    visits.current += 1;
  }, [pathname]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const link = (e.target as HTMLElement | null)?.closest<HTMLAnchorElement>(
        "a[data-back-link]",
      );
      if (!link || visits.current < 2) return;
      e.preventDefault();
      router.back();
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const target = e.target;
      if (
        target instanceof Element &&
        target.closest("input, textarea, select, [contenteditable='true']")
      )
        return;
      if (document.querySelector("[role='dialog'], [role='alertdialog'], [role='menu']")) return;
      const back = document.querySelector<HTMLElement>("[data-back-link]");
      if (!back) return;
      e.preventDefault();
      back.click();
    }
    document.addEventListener("click", onClick, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [router]);

  return null;
}
