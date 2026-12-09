'use client';

import { useEffect } from 'react';

export default function HistoryError({
  error,
  reset: retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('galat katalog', error.digest);
  }, [error]);

  return (
    <main
      role="alert"
      className="flex min-h-screen items-center justify-center bg-background px-4 py-12 lg:pl-64"
    >
      <div className="w-full max-w-md rounded-xl border border-rose-200 bg-card p-6 text-center shadow-xs">
        <h1 className="text-lg font-semibold text-slate-900">
          Katalog gagal dimuat
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Periksa koneksi Anda, lalu coba lagi.
        </p>
        <button
          type="button"
          onClick={() => retry()}
          className="mt-5 inline-flex items-center justify-center rounded-lg bg-cyan-800 px-4 py-2 text-sm font-medium text-white transition hover:bg-cyan-900"
        >
          Coba lagi
        </button>
      </div>
    </main>
  );
}
