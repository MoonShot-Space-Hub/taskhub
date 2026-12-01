"use client";

import { useEffect } from "react";

/**
 * Last resort when even the outer page frame fails. It replaces the root layout, so
 * it has no translations or app styles of its own — plain English, plain styles
 * (the app is English-only).
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <html lang="en">
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "100dvh",
          gap: 16,
          margin: 0,
          padding: 16,
          textAlign: "center",
          background: "#F7F8FA",
          color: "#111827",
        }}
      >
        <p style={{ fontSize: 18, fontWeight: 600 }}>Something went wrong. Please try again.</p>
        <button
          type="button"
          onClick={() => retry()}
          style={{
            minHeight: 48,
            padding: "0 24px",
            borderRadius: 16,
            border: 0,
            background: "#213880",
            color: "#fff",
            fontSize: 16,
            fontWeight: 600,
          }}
        >
          Try again
        </button>
      </body>
    </html>
  );
}
