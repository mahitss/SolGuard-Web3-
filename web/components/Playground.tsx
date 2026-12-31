import type { FormEvent } from "react";
import {
  MAX_REQUEST_BYTES,
  SAMPLE_PRESETS,
  type SamplePreset,
} from "../lib/samples";
import type {
  DecodeRequestValidation,
  RequestValidation,
} from "../lib/validate";
import { Spinner } from "./Spinner";

export type PlaygroundMode = "snapshot" | "raw-tx";

interface PlaygroundProps {
  mode: PlaygroundMode;
  onModeChange: (mode: PlaygroundMode) => void;
  requestText: string;
  onRequestTextChange: (value: string) => void;
  validation: RequestValidation;
  activePreset: SamplePreset | null;
  onSelectPreset: (preset: SamplePreset) => void;
  onFormat: () => void;
  txBase64: string;
  onTxBase64Change: (value: string) => void;
  allowlistText: string;
  onAllowlistTextChange: (value: string) => void;
  decodeValidation: DecodeRequestValidation;
  simulateRpc: boolean;
  onSimulateRpcChange: (value: boolean) => void;
  onSubmit: () => void | Promise<void>;
  loading: boolean;
}

export function Playground({
  mode,
  onModeChange,
  requestText,
  onRequestTextChange,
  validation,
  activePreset,
  onSelectPreset,
  onFormat,
  txBase64,
  onTxBase64Change,
  allowlistText,
  onAllowlistTextChange,
  decodeValidation,
  simulateRpc,
  onSimulateRpcChange,
  onSubmit,
  loading,
}: PlaygroundProps) {
  const isRawTx = mode === "raw-tx";
  const activeValidation = isRawTx ? decodeValidation : validation;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || activeValidation.value === null) {
      return;
    }
    void onSubmit();
  }

  const toggleClass =
    "rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20";

  return (
    <form
      onSubmit={handleSubmit}
      className="flex min-w-0 flex-col gap-4 rounded-xl border border-[#e5e7eb] bg-white p-4 shadow-[0_1px_2px_rgba(17,17,17,0.04)] sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#666666]">
            Evaluate Playground
          </h2>
          <p className="mt-1 text-xs leading-5 text-[#8a8a8a]">
            {isRawTx
              ? "Paste a base64-encoded legacy Solana transaction and evaluate it through the gateway."
              : "Edit the request body and validate it locally before sending it to the gateway."}
          </p>
        </div>
        <div
          role="group"
          aria-label="Input mode"
          className="inline-flex shrink-0 rounded-lg border border-[#e5e7eb] bg-[#f3f4f6] p-0.5"
        >
          <button
            type="button"
            aria-pressed={!isRawTx}
            onClick={() => onModeChange("snapshot")}
            className={`${toggleClass} ${
              !isRawTx
                ? "bg-white text-[#111111] shadow-[0_1px_2px_rgba(17,17,17,0.08)]"
                : "text-[#666666] hover:text-[#111111]"
            }`}
          >
            Snapshot JSON
          </button>
          <button
            type="button"
            aria-pressed={isRawTx}
            onClick={() => onModeChange("raw-tx")}
            className={`${toggleClass} ${
              isRawTx
                ? "bg-white text-[#111111] shadow-[0_1px_2px_rgba(17,17,17,0.08)]"
                : "text-[#666666] hover:text-[#111111]"
            }`}
          >
            Raw Base64 Tx
          </button>
        </div>
      </div>

      {isRawTx ? (
        <div className="flex min-w-0 flex-col gap-3.5">
          <div className="rounded-lg border border-[#e5e7eb] bg-[#fafafa] px-3.5 py-3 text-xs leading-5 text-[#555555]">
            <p className="font-semibold text-[#111111]">Raw wire bytes only</p>
            <p className="mt-1">
              The Rust engine decodes legacy and versioned v0 transaction wire
              bytes into a deterministic snapshot and evaluates it with the
              same risk rules. Without RPC enrichment, raw wire bytes do{" "}
              <span className="font-semibold text-[#111111]">not</span> include
              live SOL balances, CPI calls, or closed-account rent, so balance-
              and CPI-based findings (for example{" "}
              <code className="font-mono text-[#333333]">FULL_SOL_DRAIN</code>{" "}
              or{" "}
              <code className="font-mono text-[#333333]">
                UNKNOWN_PROGRAM_CPI
              </code>
              ) cannot be inferred from a raw transaction alone. Offline v0
              transactions that reference Address Lookup Table accounts return{" "}
              <code className="font-mono text-[#333333]">
                unresolved_lookup_account
              </code>
              .
            </p>
            {simulateRpc ? (
              <p className="mt-1.5">
                With{" "}
                <code className="font-mono text-[#333333]">simulate_rpc</code>{" "}
                enabled, the engine also fetches pre/post SOL lamport balances
                via{" "}
                <code className="font-mono text-[#333333]">getBalance</code>{" "}
                and{" "}
                <code className="font-mono text-[#333333]">
                  simulateTransaction
                </code>{" "}
                on its configured SOLANA_RPC_URL so balance-diff rules can fire
                on real transactions. For v0 transactions, declared Address
                Lookup Tables are resolved via{" "}
                <code className="font-mono text-[#333333]">
                  getMultipleAccounts
                </code>{" "}
                first.
              </p>
            ) : (
              <p className="mt-1.5">
                Enable{" "}
                <code className="font-mono text-[#333333]">simulate_rpc</code>{" "}
                below to enrich with live RPC simulation (requires
                SOLANA_RPC_URL on the engine).
              </p>
            )}
          </div>

          <div className="overflow-hidden rounded-lg border border-[#e5e7eb] bg-white transition-colors duration-150 focus-within:border-[#111111] focus-within:ring-2 focus-within:ring-[#111111]/10">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e7eb] bg-[#fafafa] px-3 py-2">
              <label
                htmlFor="tx-base64"
                className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#555555]"
              >
                Transaction base64
              </label>
              <span className="font-mono text-[11px] tabular-nums text-[#8a8a8a]">
                {decodeValidation.bytes.toLocaleString()} /{" "}
                {MAX_REQUEST_BYTES.toLocaleString()} bytes
              </span>
            </div>
            <textarea
              id="tx-base64"
              value={txBase64}
              onChange={(event) => onTxBase64Change(event.target.value)}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              placeholder="Paste a base64-encoded legacy Solana transaction…"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              wrap="off"
              rows={8}
              aria-invalid={decodeValidation.error !== null}
              aria-describedby="request-validation"
              className="block h-[12rem] w-full resize-y bg-white p-3 font-mono text-[12.5px] leading-5 text-[#111111] outline-none placeholder:text-[#9ca3af]"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="decode-allowlist"
              className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#666666]"
            >
              Allowlist{" "}
              <span className="font-normal normal-case tracking-normal text-[#8a8a8a]">
                (optional, comma-separated addresses)
              </span>
            </label>
            <input
              id="decode-allowlist"
              type="text"
              value={allowlistText}
              onChange={(event) => onAllowlistTextChange(event.target.value)}
              placeholder="11111111111111111111111111111111, TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              className="h-9 w-full rounded-md border border-[#e5e7eb] bg-white px-2.5 font-mono text-xs text-[#111111] placeholder:text-[#9ca3af] transition-colors duration-150 focus:border-[#111111] focus:outline-none focus:ring-2 focus:ring-[#111111]/10"
            />
            <p className="text-[11px] leading-5 text-[#8a8a8a]">
              Used for authority targets, delegate spenders, and allowlisted
              programs. Leave empty to evaluate with no allowlist.
            </p>
          </div>

          <div className="rounded-lg border border-[#e5e7eb] bg-[#fafafa] px-3.5 py-3">
            <label
              htmlFor="simulate-rpc"
              className="flex cursor-pointer select-none items-center gap-2"
            >
              <input
                id="simulate-rpc"
                type="checkbox"
                checked={simulateRpc}
                onChange={(event) => onSimulateRpcChange(event.target.checked)}
                className="h-4 w-4 rounded border-[#c7cbd1] accent-[#111111] focus:ring-[#111111]/20"
              />
              <span className="text-[13px] font-medium text-[#111111]">
                Enrich with live RPC simulation (simulate_rpc)
              </span>
            </label>
            <p className="mt-1.5 text-xs leading-5 text-[#666666]">
              {simulateRpc
                ? "Requests getBalance + simulateTransaction on the engine's configured SOLANA_RPC_URL to compute pre/post SOL balance diffs. Requires SOLANA_RPC_URL on the engine; otherwise the gateway returns 503 rpc_not_configured."
                : "Offline wire decoding only — no live SOL balances or CPI signals are fetched."}
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#666666]">
              Sample payloads
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SAMPLE_PRESETS.map((preset) => {
                const active = activePreset?.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectPreset(preset)}
                    aria-pressed={active}
                    title={preset.summary}
                    className={`max-w-full rounded-full border px-3 py-1 text-left text-[11px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20 ${
                      active
                        ? "border-[#111111] bg-[#111111] text-white"
                        : "border-[#e5e7eb] bg-white text-[#444444] hover:border-[#c7cbd1] hover:bg-[#fafafa] hover:text-[#111111]"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] leading-5 text-[#8a8a8a]">
              {activePreset
                ? activePreset.summary
                : "Templates only — edit the JSON freely before submitting."}
            </p>
          </div>

          <div className="overflow-hidden rounded-lg border border-[#e5e7eb] bg-white transition-colors duration-150 focus-within:border-[#111111] focus-within:ring-2 focus-within:ring-[#111111]/10">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e7eb] bg-[#fafafa] px-3 py-2">
              <label
                htmlFor="evaluate-request"
                className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#555555]"
              >
                EvaluateRequest JSON
              </label>
              <div className="flex items-center gap-2.5 text-[11px] text-[#8a8a8a]">
                <span className="font-mono tabular-nums">
                  {validation.bytes.toLocaleString()} /{" "}
                  {MAX_REQUEST_BYTES.toLocaleString()} bytes
                </span>
                <button
                  type="button"
                  onClick={onFormat}
                  disabled={validation.value === null}
                  className="rounded border border-[#e5e7eb] bg-white px-2 py-0.5 text-[11px] font-medium text-[#555555] transition-colors duration-150 hover:border-[#c7cbd1] hover:text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Format
                </button>
              </div>
            </div>
            <textarea
              id="evaluate-request"
              value={requestText}
              onChange={(event) => onRequestTextChange(event.target.value)}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              wrap="off"
              rows={22}
              aria-invalid={validation.error !== null}
              aria-describedby="request-validation"
              className="block h-[19rem] w-full resize-y bg-white p-3 font-mono text-[12.5px] leading-5 text-[#111111] outline-none sm:h-[21rem]"
            />
          </div>
        </>
      )}

      <div id="request-validation" aria-live="polite" className="min-h-5">
        {activeValidation.error ? (
          <p className="flex items-start gap-2 text-xs leading-5 text-[#111111]">
            <span aria-hidden="true" className="font-mono font-bold">
              ✕
            </span>
            <span>{activeValidation.error}</span>
          </p>
        ) : (
          <p className="flex items-center gap-2 text-xs leading-5 text-[#666666]">
            <span aria-hidden="true" className="font-mono font-bold">
              ✓
            </span>
            <span>
              {isRawTx
                ? "Ready to send to POST /v1/decode-evaluate"
                : "Valid JSON object · ready to send"}
            </span>
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3 border-t border-[#f0f0f0] pt-3.5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[11px] leading-5 text-[#8a8a8a]">
          Sends{" "}
          <code className="font-mono text-[#666666]">
            {isRawTx ? "POST /v1/decode-evaluate" : "POST /v1/simulate"}
          </code>{" "}
          through{" "}
          <code className="font-mono text-[#666666]">@solguard/sdk</code>.
        </p>
        <button
          type="submit"
          disabled={loading || activeValidation.value === null}
          className="inline-flex h-10 min-w-44 shrink-0 items-center justify-center gap-2 rounded-md bg-[#111111] px-4 text-[13px] font-semibold text-white transition-colors duration-150 hover:bg-[#2a2a2a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-not-allowed disabled:bg-[#e5e7eb] disabled:text-[#8a8a8a]"
        >
          {loading ? (
            <>
              <Spinner className="h-4 w-4" />
              {isRawTx ? "Decoding…" : "Simulating…"}
            </>
          ) : (
            <>
              {isRawTx ? "Decode & evaluate" : "Run simulation"}
              <span aria-hidden="true">→</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
