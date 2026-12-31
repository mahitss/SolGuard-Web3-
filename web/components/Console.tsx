"use client";

import { useMemo, useState } from "react";
import type { RiskReport, SolGuardClient } from "@solguard/sdk";
import {
  getGatewayClient,
  toConsoleApiError,
  type ConsoleApiError,
} from "../lib/gateway";
import {
  DEFAULT_PRESET,
  SAMPLE_PRESETS,
  type SamplePreset,
} from "../lib/samples";
import {
  validateDecodeRequest,
  validateRequestJson,
} from "../lib/validate";
import { PlansBilling } from "./PlansBilling";
import { Playground, type PlaygroundMode } from "./Playground";
import { RiskReportPanel } from "./RiskReportPanel";

export function Console() {
  const [mode, setMode] = useState<PlaygroundMode>("snapshot");
  const [requestText, setRequestText] = useState(DEFAULT_PRESET.payload);
  const [txBase64, setTxBase64] = useState("");
  const [allowlistText, setAllowlistText] = useState("");
  // Held in React memory only for this tab; never persisted or logged.
  const [apiKey, setApiKey] = useState("");
  const [simulateRpc, setSimulateRpc] = useState(false);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<RiskReport | null>(null);
  const [requestError, setRequestError] = useState<ConsoleApiError | null>(
    null,
  );
  const [lastRunAt, setLastRunAt] = useState<string | null>(null);

  const validation = useMemo(
    () => validateRequestJson(requestText),
    [requestText],
  );

  const decodeValidation = useMemo(
    () => validateDecodeRequest(txBase64, allowlistText, simulateRpc),
    [txBase64, allowlistText, simulateRpc],
  );

  const activePreset = useMemo<SamplePreset | null>(() => {
    const match = SAMPLE_PRESETS.find(
      (preset) => preset.payload === requestText,
    );
    return match ?? null;
  }, [requestText]);

  function clearResult() {
    setReport(null);
    setRequestError(null);
    setLastRunAt(null);
  }

  function handleModeChange(nextMode: PlaygroundMode) {
    if (nextMode === mode) {
      return;
    }
    setMode(nextMode);
    clearResult();
  }

  function handleSelectPreset(preset: SamplePreset) {
    setRequestText(preset.payload);
    clearResult();
  }

  function handleFormat() {
    if (validation.value === null) {
      return;
    }
    setRequestText(JSON.stringify(validation.value, null, 2));
  }

  async function handleSubmit() {
    if (loading) {
      return;
    }

    let submit: (client: SolGuardClient) => Promise<RiskReport>;
    if (mode === "raw-tx") {
      const payload = decodeValidation.value;
      if (payload === null) {
        return;
      }
      submit = (client) => client.decodeEvaluate(payload);
    } else {
      const payload = validation.value;
      if (payload === null) {
        return;
      }
      submit = (client) => client.simulate(payload);
    }

    setLoading(true);
    clearResult();

    const { client, configError } = getGatewayClient(apiKey);
    if (!client) {
      setRequestError(
        configError ?? {
          status: 0,
          code: "invalid_base_url",
          message: "Gateway client could not be configured.",
        },
      );
      setLoading(false);
      return;
    }

    try {
      const nextReport = await submit(client);
      setReport(nextReport);
      setLastRunAt(new Date().toLocaleTimeString());
    } catch (error) {
      setReport(null);
      setRequestError(toConsoleApiError(error));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-5 px-3 py-5 sm:px-6 sm:py-6">
      <section className="flex min-w-0 flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0 max-w-3xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#666666]">
            Developer Console
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-[-0.03em] text-[#111111] sm:text-[30px] sm:leading-tight">
            Simulate before you sign.
          </h1>
          <p className="mt-2 max-w-2xl text-[13px] leading-5 text-[#666666]">
            Compose an{" "}
            <code className="font-mono text-[#444444]">EvaluateRequest</code>,
            or paste a base64-encoded legacy Solana transaction. The Go gateway
            forwards it to the Rust risk engine and returns a deterministic{" "}
            <code className="font-mono text-[#444444]">RiskReport</code> —
            live, never mocked.
          </p>
        </div>

        <div className="flex w-full min-w-0 flex-col gap-1.5 md:w-auto md:shrink-0">
          <div className="flex items-center justify-between gap-3 md:justify-start">
            <label
              htmlFor="api-key"
              className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#666666]"
            >
              API key{" "}
              <span className="font-mono normal-case tracking-normal text-[#8a8a8a]">
                X-API-Key
              </span>
            </label>
            <span className="text-[10.5px] text-[#8a8a8a]">
              Memory only · never stored
            </span>
          </div>
          <input
            id="api-key"
            type="password"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            placeholder="Optional gateway API key"
            aria-describedby="api-key-hint"
            className="h-9 w-full rounded-md border border-[#e5e7eb] bg-white px-2.5 font-mono text-xs text-[#111111] placeholder:text-[#9ca3af] transition-colors duration-150 focus:border-[#111111] focus:outline-none focus:ring-2 focus:ring-[#111111]/10 md:w-64"
          />
          <p id="api-key-hint" className="sr-only">
            Optional. Sent only on POST /v1/simulate and POST
            /v1/decode-evaluate; never sent to GET /health and never saved in
            browser storage.
          </p>
        </div>
      </section>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] lg:items-stretch">
        <Playground
          mode={mode}
          onModeChange={handleModeChange}
          requestText={requestText}
          onRequestTextChange={setRequestText}
          validation={validation}
          activePreset={activePreset}
          onSelectPreset={handleSelectPreset}
          onFormat={handleFormat}
          txBase64={txBase64}
          onTxBase64Change={setTxBase64}
          allowlistText={allowlistText}
          onAllowlistTextChange={setAllowlistText}
          decodeValidation={decodeValidation}
          simulateRpc={simulateRpc}
          onSimulateRpcChange={setSimulateRpc}
          onSubmit={handleSubmit}
          loading={loading}
        />
        <RiskReportPanel
          report={report}
          error={requestError}
          loading={loading}
          lastRunAt={lastRunAt}
          endpoint={mode === "raw-tx" ? "/v1/decode-evaluate" : "/v1/simulate"}
        />
      </div>

      <PlansBilling apiKey={apiKey} />

      <footer className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-[#e5e7eb] pt-4 text-[11px] leading-5 text-[#8a8a8a]">
        <span>SolGuard Console</span>
        <span aria-hidden="true">·</span>
        <span>Gateway</span>
        <code className="font-mono text-[#666666]">POST /v1/simulate</code>
        <span aria-hidden="true">·</span>
        <code className="font-mono text-[#666666]">
          POST /v1/decode-evaluate
        </code>
        <span aria-hidden="true">·</span>
        <code className="font-mono text-[#666666]">GET /health</code>
      </footer>
    </main>
  );
}
