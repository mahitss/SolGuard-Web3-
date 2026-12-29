import type { FormEvent } from "react";
import {
  MAX_REQUEST_BYTES,
  SAMPLE_PRESETS,
  type SamplePreset,
} from "../lib/samples";
import type { RequestValidation } from "../lib/validate";
import { Spinner } from "./Spinner";

interface PlaygroundProps {
  requestText: string;
  onRequestTextChange: (value: string) => void;
  validation: RequestValidation;
  activePreset: SamplePreset | null;
  onSelectPreset: (preset: SamplePreset) => void;
  onFormat: () => void;
  onSubmit: () => void | Promise<void>;
  loading: boolean;
}

export function Playground({
  requestText,
  onRequestTextChange,
  validation,
  activePreset,
  onSelectPreset,
  onFormat,
  onSubmit,
  loading,
}: PlaygroundProps) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || validation.value === null) {
      return;
    }
    void onSubmit();
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-5 rounded-2xl border border-slate-800 bg-slate-900/50 p-5 sm:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-slate-300">
          Evaluate Playground
        </h2>
        <p className="text-xs leading-5 text-slate-500">
          Edit the request body and validate it locally before sending it to
          the gateway.
        </p>
      </div>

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

      <div id="request-validation" aria-live="polite" className="min-h-5">
        {validation.error ? (
          <p className="flex items-start gap-2 text-xs leading-5 text-red-300">
            <span aria-hidden="true" className="font-mono font-bold">
              ✕
            </span>
            <span>{validation.error}</span>
          </p>
        ) : (
          <p className="flex items-center gap-2 text-xs leading-5 text-emerald-300">
            <span aria-hidden="true" className="font-mono font-bold">
              ✓
            </span>
            <span>Valid JSON object · ready to send</span>
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3 border-t border-slate-800 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-5 text-slate-500">
          Sends{" "}
          <code className="font-mono text-slate-400">POST /v1/simulate</code>{" "}
          through <code className="font-mono text-slate-400">@solguard/sdk</code>
          .
        </p>
        <button
          type="submit"
          disabled={loading || validation.value === null}
          className="inline-flex min-w-44 shrink-0 items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
        >
          {loading ? (
            <>
              <Spinner className="h-4 w-4" />
              Simulating…
            </>
          ) : (
            <>
              Run simulation
              <span aria-hidden="true">→</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
