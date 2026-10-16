/** Shown at once while a screen loads, so taps never feel stuck. */
export default function Loading() {
  return (
    <div className="flex animate-pulse flex-col gap-4" aria-busy="true" aria-live="polite">
      <div className="h-8 w-56 rounded-xl bg-sunken" />
      <div className="grid grid-cols-3 gap-3">
        <div className="h-24 rounded-2xl bg-sunken" />
        <div className="h-24 rounded-2xl bg-sunken" />
        <div className="h-24 rounded-2xl bg-sunken" />
      </div>
      <div className="h-64 rounded-2xl bg-sunken" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
