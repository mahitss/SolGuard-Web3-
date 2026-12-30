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
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <section className="flex max-w-3xl flex-col gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-emerald-400">
          Developer Console
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
          Simulate before you sign.
        </h1>
        <p className="text-sm leading-6 text-slate-400 sm:text-base">
          Compose an{" "}
          <code className="font-mono text-slate-300">EvaluateRequest</code>,
          or paste a base64-encoded legacy Solana transaction, send it through
          the Go gateway to the Rust risk engine, and inspect the deterministic{" "}
          <code className="font-mono text-slate-300">RiskReport</code>. Results
          come only from the live gateway — nothing is mocked.
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-start">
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
          apiKey={apiKey}
          onApiKeyChange={setApiKey}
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

      <footer className="border-t border-slate-800 pt-5 text-xs leading-5 text-slate-500">
        SolGuard Console · Gateway{" "}
        <code className="font-mono text-slate-400">POST /v1/simulate</code> ·{" "}
        <code className="font-mono text-slate-400">
          POST /v1/decode-evaluate
        </code>{" "}
        · <code className="font-mono text-slate-400">GET /health</code>
      </footer>
    </main>
  );
}
