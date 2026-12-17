"use client";

import dynamic from "next/dynamic";

/**
 * The SOP / Training rich-text editor (Tiptap + ProseMirror, ~210 KB gzipped) loaded only
 * when an editor is actually shown. Before this, every visit to /sops or /trainings
 * downloaded it, although most people only read there. Same props as `RichTextEditor`;
 * the editor already renders on the client only (`immediatelyRender: false`), so skipping
 * SSR changes nothing on screen. The placeholder keeps the editor's height while it loads.
 */
export const RichTextEditor = dynamic(
  () => import("./rich-text-editor").then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => (
      <div
        aria-busy="true"
        className="min-h-48 animate-pulse rounded-lg border border-line bg-surface"
      />
    ),
  },
);
