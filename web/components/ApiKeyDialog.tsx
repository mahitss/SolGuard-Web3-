'use client';

import { useEffect } from 'react';

interface ApiKeyDialogProps {
  open: boolean;
  apiKey: string;
  onApiKeyChange: (value: string) => void;
  onClose: () => void;
}

export function ApiKeyDialog({ open, apiKey, onApiKeyChange, onClose }: ApiKeyDialogProps) {
  useEffect(() => {
    if (!open) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-4">
      <div
        className="absolute inset-0 bg-[#070b16]/55 backdrop-blur-sm"
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="api-key-dialog-title"
        aria-describedby="api-key-dialog-description"
        className="relative max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-[0_32px_90px_-24px_rgba(7,11,22,0.5)]"
      >
        <div
          className="h-1 bg-gradient-to-r from-sky-400 via-cyan-300 to-indigo-400"
          aria-hidden="true"
        />
        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#070b16] text-sky-300">
                <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4" aria-hidden="true">
                  <circle cx="8.5" cy="15.5" r="3.5" stroke="currentColor" strokeWidth="1.7" />
                  <path
                    d="M11 13l8-8m-2.5 2.5l2 2M14.5 12l1.5 1.5"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <div className="min-w-0">
                <h2
                  id="api-key-dialog-title"
                  className="text-base font-semibold tracking-[-0.02em] text-[#0b1220]"
                >
                  Gateway API Key
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Optional X-API-Key for protected gateways
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close API key dialog"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors duration-150 hover:bg-slate-50 hover:text-[#0b1220] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/30 sm:h-8 sm:w-8"
            >
              <svg viewBox="0 0 20 20" fill="none" className="h-3.5 w-3.5" aria-hidden="true">
                <path
                  d="M5 5l10 10M15 5L5 15"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>

          <p id="api-key-dialog-description" className="mt-4 text-[13px] leading-6 text-slate-600">
            Sent only on{' '}
            <code className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 font-mono text-[11.5px] text-[#0b1220]">
              POST /v1/simulate
            </code>{' '}
            and{' '}
            <code className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 font-mono text-[11.5px] text-[#0b1220]">
              POST /v1/decode-evaluate
            </code>
            . It is never sent to{' '}
            <code className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 font-mono text-[11.5px] text-[#0b1220]">
              GET /health
            </code>{' '}
            and is never saved to browser storage.
          </p>

          <div className="mt-5 flex flex-col gap-1.5">
            <label
              htmlFor="api-key-dialog-input"
              className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500"
            >
              X-API-Key
            </label>
            <input
              id="api-key-dialog-input"
              type="password"
              value={apiKey}
              onChange={(event) => onApiKeyChange(event.target.value)}
              autoFocus
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              placeholder="Enter gateway API key"
              className="h-12 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-base text-[#0b1220] placeholder:text-slate-400 transition-colors duration-150 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/15 sm:h-10 sm:text-xs"
            />
            <p className="text-[11px] leading-5 text-slate-500">
              Memory only for this tab. Clearing this field removes the key from subsequent
              requests.
            </p>
          </div>

          <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => onApiKeyChange('')}
              disabled={apiKey.length === 0}
              className="sg-btn sg-btn-secondary h-11 px-4 text-xs disabled:opacity-40 sm:h-9 sm:px-3"
            >
              Clear key
            </button>
            <button
              type="button"
              onClick={onClose}
              className="sg-btn sg-btn-primary h-11 px-4 text-xs sm:h-9"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
