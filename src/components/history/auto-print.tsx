"use client";

import { useEffect } from "react";

/** Opens "Print / Save as PDF" once the report is on screen; a button to do it again. */
export function AutoPrint({ label }: { label: string }) {
  useEffect(() => {
    const id = setTimeout(() => window.print(), 400);
    return () => clearTimeout(id);
  }, []);
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="mb-4 min-h-11 rounded-xl bg-black px-4 font-semibold text-white print:hidden"
    >
      {label}
    </button>
  );
}
