/** Shown at once while Tasks loads, shaped like the real screen. */
export default function Loading() {
  return (
    <div className="flex animate-pulse flex-col gap-4" aria-busy="true">
      <div className="flex items-center justify-between">
        <div className="h-8 w-32 rounded-xl bg-sunken" />
        <div className="h-11 w-48 rounded-xl bg-sunken" />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div className="h-12 rounded-xl bg-sunken" />
        <div className="h-12 rounded-xl bg-sunken" />
        <div className="h-12 rounded-xl bg-sunken" />
      </div>
      <div className="h-11 w-full rounded-full bg-sunken" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col gap-2 rounded-2xl border border-line p-3">
          <div className="h-5 w-32 rounded bg-sunken" />
          <div className="h-14 rounded-xl bg-sunken" />
          <div className="h-14 rounded-xl bg-sunken" />
        </div>
      ))}
    </div>
  );
}
