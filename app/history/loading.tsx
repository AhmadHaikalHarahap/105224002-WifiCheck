export default function HistoryLoading() {
  return (
    <main
      aria-busy="true"
      className="min-h-screen bg-background px-4 py-6 sm:px-6 lg:pl-72 lg:pr-8"
    >
      <span className="sr-only">Memuat katalog…</span>
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="space-y-2 animate-pulse">
          <div className="h-7 w-56 rounded-lg bg-slate-200" />
          <div className="h-4 w-96 max-w-full rounded bg-slate-200" />
        </div>

        <div className="h-14 w-full rounded-xl bg-slate-200 animate-pulse" />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-36 rounded-xl border border-card-border bg-card p-5 shadow-xs animate-pulse"
            >
              <div className="h-5 w-2/3 rounded bg-slate-200" />
              <div className="mt-3 h-4 w-1/2 rounded bg-slate-200" />
              <div className="mt-6 h-4 w-1/3 rounded bg-slate-200" />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
