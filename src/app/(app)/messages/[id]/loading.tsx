/** Shown while a chat opens. */
export default function Loading() {
  return (
    <div
      className="flex h-[calc(100dvh-8.5rem)] animate-pulse flex-col gap-3 rounded-2xl border border-line bg-surface p-4 lg:h-[calc(100dvh-5rem)]"
      aria-busy="true"
    >
      <div className="h-6 w-40 rounded-lg bg-sunken" />
      <div className="mt-4 h-10 w-2/3 rounded-2xl bg-sunken" />
      <div className="h-10 w-1/2 self-end rounded-2xl bg-sunken" />
      <div className="h-10 w-3/5 rounded-2xl bg-sunken" />
    </div>
  );
}
