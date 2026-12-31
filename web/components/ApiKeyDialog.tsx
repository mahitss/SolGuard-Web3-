"use client";

import { useEffect } from "react";

interface ApiKeyDialogProps {
  open: boolean;
  apiKey: string;
  onApiKeyChange: (value: string) => void;
  onClose: () => void;
}

export function ApiKeyDialog({
  open,
  apiKey,
  onApiKeyChange,
  onClose,
}: ApiKeyDialogProps) {
  useEffect(() => {
    if (!open) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-[#111111]/25"
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="api-key-dialog-title"
        aria-describedby="api-key-dialog-description"
        className="relative w-full max-w-md rounded-2xl border border-[#e4e4e7] bg-white p-5 shadow-[0_24px_80px_rgba(17,17,17,0.18)] sm:p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#e4e4e7] bg-[#fafafa] text-[#111111]">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                className="h-4 w-4"
                aria-hidden="true"
              >
                <circle
                  cx="8.5"
                  cy="15.5"
                  r="3.5"
                  stroke="currentColor"
                  strokeWidth="1.7"
                />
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
                className="text-base font-semibold tracking-[-0.02em] text-[#111111]"
              >
                Gateway API Key
              </h2>
              <p className="mt-0.5 text-[11px] text-[#52525b]">
                Optional X-API-Key for protected gateways
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close API key dialog"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#e4e4e7] bg-white text-[#52525b] transition-colors duration-150 hover:bg-[#fafafa] hover:text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20"
          >
            <svg
              viewBox="0 0 20 20"
              fill="none"
              className="h-3.5 w-3.5"
              aria-hidden="true"
            >
              <path
                d="M5 5l10 10M15 5L5 15"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        <p
          id="api-key-dialog-description"
          className="mt-4 text-[13px] leading-6 text-[#52525b]"
        >
          Sent only on{" "}
          <code className="font-mono text-[#111111]">POST /v1/simulate</code>{" "}
          and{" "}
          <code className="font-mono text-[#111111]">
            POST /v1/decode-evaluate
          </code>
          . It is never sent to{" "}
          <code className="font-mono text-[#111111]">GET /health</code> and is
          never saved to browser storage.
        </p>

        <div className="mt-5 flex flex-col gap-1.5">
          <label
            htmlFor="api-key-dialog-input"
            className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#52525b]"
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
            className="h-10 w-full rounded-lg border border-[#e4e4e7] bg-white px-3 font-mono text-xs text-[#111111] placeholder:text-[#52525b]/50 transition-colors duration-150 focus:border-[#111111] focus:outline-none focus:ring-2 focus:ring-[#111111]/10"
          />
          <p className="text-[11px] leading-5 text-[#52525b]/70">
            Memory only for this tab. Clearing this field removes the key from
            subsequent requests.
          </p>
        </div>

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-[#e4e4e7] pt-4">
          <button
            type="button"
            onClick={() => onApiKeyChange("")}
            disabled={apiKey.length === 0}
            className="inline-flex h-9 items-center justify-center rounded-lg border border-[#e4e4e7] bg-white px-3 text-xs font-medium text-[#52525b] transition-colors duration-150 hover:bg-[#fafafa] hover:text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Clear key
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center justify-center rounded-lg bg-[#111111] px-4 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[#27272a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-white"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
