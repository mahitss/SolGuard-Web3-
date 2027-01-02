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
    <main className="mx-auto w-full max-w-[720px] px-6 py-12 text-center">
      <h1 className="text-[20px] font-semibold tracking-tight text-[#111111]">
        Something went wrong
      </h1>
      <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
        We encountered an unexpected error. Please try refreshing the page.
      </p>
      <button
        onClick={() => reset()}
        className="mt-6 inline-flex items-center gap-2 rounded-md border border-[#e4e4e7] bg-[#ffffff] px-4 py-2 text-[14px] font-medium text-[#111111] transition-colors hover:bg-[#f4f4f5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20"
      >
        Try again
      </button>
      {process.env.NODE_ENV === 'development' && (
        <pre className="mt-4 text-left text-[11px] text-[#52525b]/60 overflow-x-auto">
          {error.message}
        </pre>
      )}
    </main>
  );
}
