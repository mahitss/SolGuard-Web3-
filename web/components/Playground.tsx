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
  apiKey: string;
  onApiKeyChange: (value: string) => void;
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
  apiKey,
  onApiKeyChange,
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
    "rounded-md px-3 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60";

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-5 rounded-2xl border border-slate-800 bg-slate-900/50 p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-slate-300">
            Evaluate Playground
          </h2>
          <p className="text-xs leading-5 text-slate-500">
            {isRawTx
              ? "Paste a base64-encoded legacy Solana transaction and evaluate it through the gateway."
              : "Edit the request body and validate it locally before sending it to the gateway."}
          </p>
        </div>
        <div
          role="group"
          aria-label="Input mode"
          className="inline-flex shrink-0 rounded-lg border border-slate-800 bg-slate-950/80 p-0.5"
        >
          <button
            type="button"
            aria-pressed={!isRawTx}
            onClick={() => onModeChange("snapshot")}
            className={`${toggleClass} ${
              !isRawTx
                ? "bg-emerald-400/15 text-emerald-200"
                : "text-slate-400 hover:text-white"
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
                ? "bg-emerald-400/15 text-emerald-200"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Raw Base64 Tx
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3">
        <label
          htmlFor="api-key"
          className="flex flex-wrap items-baseline justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400"
        >
          <span>
            API key{" "}
            <span className="font-mono normal-case tracking-normal text-slate-500">
              (X-API-Key)
            </span>
          </span>
          <span className="font-normal normal-case tracking-normal text-slate-500">
            Optional — memory only, never stored.
          </span>
        </label>
        <input
          id="api-key"
          type="password"
          value={apiKey}
          onChange={(event) => onApiKeyChange(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          placeholder="Enter gateway API key if API_KEYS_SHA256 is configured"
          className="w-full rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 font-mono text-[13px] text-slate-200 placeholder:text-slate-600 focus:border-emerald-400/50 focus:outline-none focus:ring-1 focus:ring-emerald-400/20"
        />
        <p className="text-xs leading-5 text-slate-500">
          Sent only on POST /v1/simulate and POST /v1/decode-evaluate; never
          sent to GET /health and never saved in browser storage.
        </p>
      </div>

      {isRawTx ? (
        <div className="flex flex-col gap-4">
          <div className="rounded-xl border border-amber-400/25 bg-amber-400/5 px-4 py-3 text-xs leading-5 text-amber-100/85">
            <p className="font-semibold text-amber-200">Raw wire bytes only</p>
            <p className="mt-1">
              The Rust engine decodes legacy and versioned v0 transaction wire
              bytes into a deterministic snapshot and evaluates it with the
              same risk rules. Without RPC enrichment, raw wire bytes do{" "}
              <span className="font-semibold">not</span>{" "}
              include live SOL balances, CPI calls, or closed-account rent, so
              balance- and CPI-based findings (for example{" "}
              <code className="font-mono text-amber-100">FULL_SOL_DRAIN</code>{" "}
              or{" "}
              <code className="font-mono text-amber-100">UNKNOWN_PROGRAM_CPI</code>
              ) cannot be inferred from a raw transaction alone. Offline v0
              transactions that reference Address Lookup Table accounts return{" "}
              <code className="font-mono text-amber-100">
                unresolved_lookup_account
              </code>
              .
            </p>
            {simulateRpc ? (
              <p className="mt-1.5">
                With{" "}
                <code className="font-mono text-amber-100">simulate_rpc</code>{" "}
                enabled, the engine also fetches pre/post SOL lamport balances
                via{" "}
                <code className="font-mono text-amber-100">getBalance</code>{" "}
                and{" "}
                <code className="font-mono text-amber-100">simulateTransaction</code>{" "}
                on its configured SOLANA_RPC_URL so balance-diff rules can fire
                on real transactions. For v0 transactions, declared Address
                Lookup Tables are resolved via{" "}
                <code className="font-mono text-amber-100">
                  getMultipleAccounts
                </code>{" "}
                first.
              </p>
            ) : (
              <p className="mt-1.5">
                Enable{" "}
                <code className="font-mono text-amber-100">simulate_rpc</code>{" "}
                below to enrich with live RPC simulation (requires
                SOLANA_RPC_URL on the engine).
              </p>
            )}
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/80 focus-within:border-emerald-400/50 focus-within:ring-1 focus-within:ring-emerald-400/20">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/80 px-4 py-2.5">
              <label
                htmlFor="tx-base64"
                className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-300"
              >
                Transaction base64
              </label>
              <span className="font-mono text-[11px] text-slate-500">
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
              className="block h-[13rem] w-full resize-y bg-transparent p-4 font-mono text-[13px] leading-6 text-slate-200 outline-none placeholder:text-slate-600"
            />
          </div>

          <div className="flex flex-col gap-2">
            <label
              htmlFor="decode-allowlist"
              className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500"
            >
              Allowlist{" "}
              <span className="font-normal normal-case tracking-normal text-slate-500">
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
              className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-2.5 font-mono text-[13px] text-slate-200 placeholder:text-slate-600 focus:border-emerald-400/50 focus:outline-none focus:ring-1 focus:ring-emerald-400/20"
            />
            <p className="text-xs leading-5 text-slate-500">
              Used for authority targets, delegate spenders, and allowlisted
              programs. Leave empty to evaluate with no allowlist.
            </p>
          </div>

          <div className="rounded-xl border border-amber-400/25 bg-amber-400/5 px-4 py-3">
            <label
              htmlFor="simulate-rpc"
              className="flex items-center gap-2 cursor-pointer select-none"
            >
              <input
                id="simulate-rpc"
                type="checkbox"
                checked={simulateRpc}
                onChange={(event) => onSimulateRpcChange(event.target.checked)}
                className="rounded border-amber-400/60 bg-slate-950 text-amber-400 focus:ring-amber-400/50"
              />
              <span className="text-sm font-medium text-slate-200">
                Enrich with live RPC simulation (simulate_rpc)
              </span>
            </label>
            <p className="mt-1.5 text-xs leading-5 text-slate-500">
              {simulateRpc
                ? "Requests getBalance + simulateTransaction on the engine's configured SOLANA_RPC_URL to compute pre/post SOL balance diffs. Requires SOLANA_RPC_URL on the engine; otherwise the gateway returns 503 rpc_not_configured."
                : "Offline wire decoding only — no live SOL balances or CPI signals are fetched."}
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">
              Sample payloads
            </p>
            <div className="flex flex-wrap gap-2">
              {SAMPLE_PRESETS.map((preset) => {
                const active = activePreset?.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectPreset(preset)}
                    aria-pressed={active}
                    title={preset.summary}
                    className={`rounded-lg border px-3 py-1.5 text-left text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${
                      active
                        ? "border-emerald-400/60 bg-emerald-400/10 text-emerald-200"
                        : "border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500 hover:text-white"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <p className="text-xs leading-5 text-slate-500">
              {activePreset
                ? activePreset.summary
                : "Templates only — edit the JSON freely before submitting."}
            </p>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/80 focus-within:border-emerald-400/50 focus-within:ring-1 focus-within:ring-emerald-400/20">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/80 px-4 py-2.5">
              <label
                htmlFor="evaluate-request"
                className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-300"
              >
                EvaluateRequest JSON
              </label>
              <div className="flex items-center gap-3 text-[11px] text-slate-500">
                <span className="font-mono">
                  {validation.bytes.toLocaleString()} /{" "}
                  {MAX_REQUEST_BYTES.toLocaleString()} bytes
                </span>
                <button
                  type="button"
                  onClick={onFormat}
                  disabled={validation.value === null}
                  className="rounded border border-slate-700 px-2 py-0.5 text-[11px] font-medium text-slate-300 transition hover:border-slate-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 disabled:cursor-not-allowed disabled:opacity-40"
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
              className="block h-[26rem] w-full resize-y bg-transparent p-4 font-mono text-[13px] leading-6 text-slate-200 outline-none"
            />
          </div>
        </>
      )}

      <div id="request-validation" aria-live="polite" className="min-h-5">
        {activeValidation.error ? (
          <p className="flex items-start gap-2 text-xs leading-5 text-red-300">
            <span aria-hidden="true" className="font-mono font-bold">
              ✕
            </span>
            <span>{activeValidation.error}</span>
          </p>
        ) : (
          <p className="flex items-center gap-2 text-xs leading-5 text-emerald-300">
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

      <div className="flex flex-col gap-3 border-t border-slate-800 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-5 text-slate-500">
          Sends{" "}
          <code className="font-mono text-slate-400">
            {isRawTx ? "POST /v1/decode-evaluate" : "POST /v1/simulate"}
          </code>{" "}
          through <code className="font-mono text-slate-400">@solguard/sdk</code>
          .
        </p>
        <button
          type="submit"
          disabled={loading || activeValidation.value === null}
          className="inline-flex min-w-44 shrink-0 items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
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
