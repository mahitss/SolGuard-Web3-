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
import { ApiKeyDialog } from "./ApiKeyDialog";
import { Capabilities } from "./Capabilities";
import { Footer } from "./Footer";
import { Hero } from "./Hero";
import { HowItWorks } from "./HowItWorks";
import { PlansBilling } from "./PlansBilling";
import { Playground, type PlaygroundMode } from "./Playground";
import { RiskReportPanel } from "./RiskReportPanel";
import { StatusBar } from "./StatusBar";
import { useGatewayHealth } from "./useGatewayHealth";

export function Console() {
  const [mode, setMode] = useState<PlaygroundMode>("snapshot");
  const [requestText, setRequestText] = useState(DEFAULT_PRESET.payload);
  const [txBase64, setTxBase64] = useState("");
  const [allowlistText, setAllowlistText] = useState("");
  // Held in React memory only for this tab; never persisted or logged.
  const [apiKey, setApiKey] = useState("");
  const [apiKeyOpen, setApiKeyOpen] = useState(false);
  const [simulateRpc, setSimulateRpc] = useState(false);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<RiskReport | null>(null);
  const [requestError, setRequestError] = useState<ConsoleApiError | null>(
    null,
  );
  const [lastRunAt, setLastRunAt] = useState<string | null>(null);
  const { health, checking, checkHealth } = useGatewayHealth();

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

  const workbenchHealthy =
    health.gateway === "ok" && health.engine === "ok";
  const workbenchOffline =
    health.gateway === "offline" || health.engine === "offline";
  const workbenchPillClass = workbenchHealthy
    ? "bg-emerald-500"
    : workbenchOffline
      ? "bg-red-500"
      : "bg-amber-500";
  const workbenchPillLabel =
    health.gateway === "checking"
      ? "Checking"
      : workbenchHealthy
        ? "Live"
        : "Degraded";

  return (
    <div
      id="top"
      className="flex min-h-screen flex-col bg-[#fafafa] text-[#111111]"
    >
      <StatusBar
        health={health}
        checking={checking}
        onRefresh={checkHealth}
        onOpenApiKey={() => setApiKeyOpen(true)}
        apiKeyOpen={apiKeyOpen}
      />
      <ApiKeyDialog
        open={apiKeyOpen}
        apiKey={apiKey}
        onApiKeyChange={setApiKey}
        onClose={() => setApiKeyOpen(false)}
      />

      <main className="flex flex-1 flex-col">
        <Hero />

        <section
          id="simulator"
          aria-labelledby="simulator-heading"
          className="scroll-mt-24 border-b border-[#e4e4e7] bg-[#fafafa] py-14 sm:scroll-mt-20 sm:py-20"
        >
          <div className="mx-auto w-full max-w-[1280px] px-4 sm:px-6">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#52525b]">
                Interactive Simulator
              </p>
              <h2
                id="simulator-heading"
                className="mt-2 text-balance text-3xl font-semibold tracking-[-0.04em] text-[#111111] sm:text-4xl"
              >
                Evaluate a transaction in the live workbench.
              </h2>
              <p className="mt-3 text-sm leading-6 text-[#52525b] sm:text-base">
                Compose an{" "}
                <code className="font-mono text-[#111111]">
                  EvaluateRequest
                </code>{" "}
                or paste a base64-encoded legacy Solana transaction. The Go
                gateway forwards it to the Rust risk engine and returns a
                deterministic{" "}
                <code className="font-mono text-[#111111]">RiskReport</code> —
                live, never mocked.
              </p>
            </div>

            <div className="mt-8 overflow-hidden rounded-2xl border border-[#e4e4e7] bg-white shadow-[0_24px_70px_rgba(17,17,17,0.08)] sm:mt-10">
              <div className="flex items-center justify-between gap-3 border-b border-[#e4e4e7] bg-[#fafafa] px-3 py-2.5 sm:px-4">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="flex shrink-0 items-center gap-1.5"
                    aria-hidden="true"
                  >
                    <span className="h-2.5 w-2.5 rounded-full border border-[#d4d4d8] bg-white" />
                    <span className="h-2.5 w-2.5 rounded-full border border-[#d4d4d8] bg-white" />
                    <span className="h-2.5 w-2.5 rounded-full border border-[#d4d4d8] bg-white" />
                  </span>
                  <span className="truncate font-mono text-[11px] text-[#52525b]">
                    solguard-console
                  </span>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#e4e4e7] bg-white px-2.5 py-1 text-[10px] font-medium leading-none text-[#52525b]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${workbenchPillClass}`}
                    aria-hidden="true"
                  />
                  {workbenchPillLabel}
                </span>
              </div>

              <div className="flex flex-col gap-2.5 border-b border-[#e4e4e7] bg-white px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
                <p className="min-w-0 text-[11px] leading-5 text-[#52525b]">
                  Requests are sent through{" "}
                  <code className="font-mono text-[#111111]">
                    @solguard/sdk
                  </code>{" "}
                  to{" "}
                  <code className="font-mono text-[#111111]">
                    POST /v1/simulate
                  </code>{" "}
                  or{" "}
                  <code className="font-mono text-[#111111]">
                    POST /v1/decode-evaluate
                  </code>
                  .
                </p>
                <div className="flex min-w-0 items-center gap-2">
                  <label
                    htmlFor="api-key"
                    className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#52525b]"
                  >
                    X-API-Key
                  </label>
                  <input
                    id="api-key"
                    type="password"
                    value={apiKey}
                    onChange={(event) => setApiKey(event.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    autoCapitalize="off"
                    autoCorrect="off"
                    placeholder="Optional · memory only"
                    aria-describedby="api-key-hint"
                    className="h-8 min-w-0 flex-1 rounded-lg border border-[#e4e4e7] bg-white px-2.5 font-mono text-[11px] text-[#111111] placeholder:text-[#a1a1aa] transition-colors duration-150 focus:border-[#111111] focus:outline-none focus:ring-2 focus:ring-[#111111]/10 sm:w-56 sm:flex-none"
                  />
                  <p id="api-key-hint" className="sr-only">
                    Optional. Sent only on POST /v1/simulate and POST
                    /v1/decode-evaluate; never sent to GET /health and never
                    saved in browser storage.
                  </p>
                </div>
              </div>

              <div className="grid gap-4 bg-[#fafafa] p-3 sm:p-4 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] lg:items-stretch">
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
                  endpoint={
                    mode === "raw-tx" ? "/v1/decode-evaluate" : "/v1/simulate"
                  }
                />
              </div>
            </div>
          </div>
        </section>

        <Capabilities />
        <HowItWorks />
        <PlansBilling apiKey={apiKey} />
      </main>

      <Footer />
    </div>
  );
}
