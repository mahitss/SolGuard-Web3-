'use client';

import { useEffect, useState } from 'react';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [didReset, setDidReset] = useState(false);

  useEffect(() => {
    if (!didReset) {
      setDidReset(true);
      reset();
    }
  }, [didReset, reset]);

  return (
    <main
      aria-label="Application error"
      className="flex min-h-screen items-center justify-center bg-[#070b16] px-5 py-16 text-white"
    >
      <div className="w-full max-w-[560px] rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center shadow-[0_32px_90px_-32px_rgba(0,0,0,0.6)] sm:p-10">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-400/25 bg-rose-400/10 text-rose-300">
          <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" aria-hidden="true">
            <path
              d="M12 8v5M12 16.5h.01M10.3 4.6L3.6 16.2A1.9 1.9 0 0 0 5.3 19h13.4a1.9 1.9 0 0 0 1.7-2.8L13.7 4.6a1.9 1.9 0 0 0-3.4 0z"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <h1 className="mt-6 text-2xl font-semibold tracking-[-0.03em] text-white">
          Something went wrong
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-400">
          We encountered an unexpected error. Please try refreshing the page.
        </p>
        <button
          type="button"
          onClick={() => reset()}
          className="mt-7 inline-flex h-10 items-center justify-center rounded-xl bg-white px-5 text-sm font-semibold text-[#070b16] transition-colors hover:bg-sky-100"
        >
          Try again
        </button>
        {process.env.NODE_ENV === 'development' && (
          <pre className="mt-5 overflow-x-auto rounded-xl border border-white/10 bg-black/30 p-3 text-left font-mono text-[11px] leading-5 text-slate-400">
            {error.message}
          </pre>
        )}
      </div>
    </main>
  );
}
