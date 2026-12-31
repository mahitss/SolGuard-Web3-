import type { RiskReport } from "@solguard/sdk";
import type { ConsoleApiError } from "../lib/gateway";
import {
  SeverityBadge,
  severityBannerClass,
  severityBarClass,
} from "./SeverityBadge";
import { Spinner } from "./Spinner";

interface RiskReportPanelProps {
  report: RiskReport | null;
  error: ConsoleApiError | null;
  loading: boolean;
  lastRunAt: string | null;
  endpoint: string;
}

function errorHint(error: ConsoleApiError, endpoint: string): string {
  if (error.status === 0) {
    if (error.code === "timeout") {
      return "The client timed out before the gateway responded. Confirm the gateway is running and reachable at the configured URL.";
    }
    if (
      error.code === "invalid_base_url" ||
      error.code === "invalid_timeout" ||
      error.code === "fetch_unavailable"
    ) {
      return "Fix NEXT_PUBLIC_GATEWAY_URL so it points to a valid http(s) gateway URL, then reload the console.";
    }
    return "The gateway could not be reached. Start the gateway and confirm NEXT_PUBLIC_GATEWAY_URL points to it, then run the simulation again.";
  }
  switch (error.status) {
    case 400:
      return endpoint === "/v1/decode-evaluate"
        ? "The request was rejected. Check that tx_base64 is a valid base64-encoded legacy Solana transaction and that the allowlist contains only strings."
        : "The request was rejected. Check required snapshot fields, enum values, and numeric ranges against the EvaluateRequest contract.";
    case 401:
      return "The gateway requires a valid API key. Enter the key matching API_KEYS_SHA256 in the optional API key field above and try again.";
    case 413:
      return "The request body is larger than the gateway's 1 MiB limit. Reduce the JSON or base64 payload.";
    case 429:
      return "The gateway rate limit was exceeded. Wait for the sliding window to reset before retrying.";
    case 502:
      if (error.code === "rpc_request_failed") {
        return "The engine's RPC call failed. Confirm SOLANA_RPC_URL is reachable and the engine can connect to the Solana RPC endpoint, then retry.";
      }
      return "The gateway could not obtain a valid response from the engine. Check that the engine is running and reachable from the gateway.";
    case 503:
      if (error.code === "rpc_not_configured") {
        return "The engine has SOLANA_RPC_URL unset, so simulate_rpc cannot enrich this transaction. Enable simulate_rpc only when the engine is configured with a SOLANA_RPC_URL, or uncheck the RPC simulation toggle and retry.";
      }
      return "The gateway returned 503. Retry once the engine is responsive.";
    case 504:
      return "The engine did not answer within the gateway timeout. Retry once the engine is responsive.";
    default:
      return "The gateway returned an error. Review the status code and error code, then retry.";
  }
}

function EmptyState() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-[#e4e4e7] bg-[#fafafa] px-5 py-12 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#e4e4e7] bg-white text-[#52525b]">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className="h-5 w-5"
          aria-hidden="true"
        >
          <path
            d="M12 3l7 3v5c0 4.5-2.8 7.8-7 10-4.2-2.2-7-5.5-7-10V6l7-3z"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path
            d="M9.5 12h5M12 9.5v5"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      </div>
      <p className="text-sm font-semibold text-[#111111]">No simulation yet</p>
      <p className="max-w-xs text-xs leading-5 text-[#71717a]">
        Choose a preset or edit the EvaluateRequest JSON, or switch to Raw
        Base64 Tx and paste a transaction, then run the evaluation. A report
        appears only after the live gateway responds.
      </p>
    </div>
  );
}

function LoadingState() {
  return (
    <div
      className="flex flex-1 flex-col gap-4"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-2.5 text-xs font-medium text-[#3f3f46]">
        <Spinner className="h-4 w-4 text-[#111111]" />
        Evaluating through the gateway…
      </div>
      <div className="h-28 animate-pulse rounded-xl border border-[#e4e4e7] bg-[#f4f4f5]" />
      <div className="flex flex-col gap-3">
        <div className="h-20 animate-pulse rounded-lg border border-[#e4e4e7] bg-[#f4f4f5]" />
        <div className="h-20 animate-pulse rounded-lg border border-[#e4e4e7] bg-[#f4f4f5]/70" />
      </div>
      <p className="text-[11px] leading-5 text-[#71717a]">
        Waiting for the Rust engine. No cached or placeholder results are shown.
      </p>
    </div>
  );
}

function ErrorState({
  error,
  endpoint,
}: {
  error: ConsoleApiError;
  endpoint: string;
}) {
  return (
    <div
      role="alert"
      className="flex min-w-0 flex-col gap-3 rounded-xl border border-[#e4e4e7] bg-[#fafafa] p-4 sm:p-5"
    >
      <div className="flex items-start gap-3">
        <span
          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#e4e4e7] bg-white font-mono text-xs font-bold text-[#111111]"
          aria-hidden="true"
        >
          !
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#111111]">Simulation failed</p>
          <p className="mt-1 break-words text-[13px] leading-5 text-[#52525b]">
            {error.message}
          </p>
        </div>
      </div>

      <dl className="grid min-w-0 gap-3 rounded-lg border border-[#e4e4e7] bg-white p-3 sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#52525b]">
            Status code
          </dt>
          <dd className="mt-1 font-mono text-xs tabular-nums text-[#111111]">
            {error.status === 0 ? "0 · no HTTP response" : error.status}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#52525b]">
            Error code
          </dt>
          <dd className="mt-1 break-all font-mono text-xs text-[#111111]">
            {error.code}
          </dd>
        </div>
      </dl>

      <p className="text-xs leading-5 text-[#52525b]">
        {errorHint(error, endpoint)}
      </p>
    </div>
  );
}

function formatSol(lamports: number, showSign = false): string {
  if (!Number.isFinite(lamports)) {
    return "0.0000 SOL";
  }
  const truncated = Math.trunc(lamports);
  const sign = truncated < 0 ? "-" : showSign && truncated > 0 ? "+" : "";
  const absolute = Math.abs(truncated);

  if (!Number.isSafeInteger(truncated)) {
    const whole = Math.floor(absolute / 1_000_000_000);
    const fraction = String(
      Math.floor((absolute % 1_000_000_000) / 100_000),
    ).padStart(4, "0");
    return `${sign}${whole}.${fraction} SOL`;
  }

  const value = BigInt(absolute);
  const whole = value / 1_000_000_000n;
  const fraction = (value % 1_000_000_000n)
    .toString()
    .padStart(9, "0")
    .slice(0, 4);
  return `${sign}${whole.toString()}.${fraction} SOL`;
}

function TelemetryPanel({
  telemetry,
}: {
  telemetry: NonNullable<RiskReport["telemetry"]>;
}) {
  const delta = telemetry.sol_delta_lamports;
  const isNegative = delta < 0;
  const isPositive = delta > 0;
  // Retain the legacy utility tokens asserted by existing E2E checks while
  // applying the light-theme semantic colors inline for contrast.
  const deltaClass = isNegative
    ? "text-red-300"
    : isPositive
      ? "text-emerald-300"
      : "text-[#52525b]";
  const deltaStyle = isNegative
    ? { color: "var(--sg-delta-negative)" }
    : isPositive
      ? { color: "var(--sg-delta-positive)" }
      : undefined;
  const instructionLabel =
    telemetry.instruction_count === 1 ? "instruction" : "instructions";
  const tokenBalanceDiffs = telemetry.token_balance_diffs ?? [];

  return (
    <section
      aria-labelledby="telemetry-heading"
      className="min-w-0 rounded-xl border border-[#e4e4e7] bg-[#fafafa] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3
          id="telemetry-heading"
          className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#52525b]"
        >
          Simulation Telemetry
        </h3>
        <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-[#71717a]">
          Pre/post SOL · CPI
        </span>
      </div>

      <dl className="mt-3 grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3">
        <div className="min-w-0 rounded-lg border border-[#e4e4e7] bg-white p-3">
          <dt className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#71717a]">
            Instruction Count
          </dt>
          <dd className="mt-1 font-mono text-base font-semibold tracking-[-0.02em] tabular-nums text-[#111111] sm:text-lg">
            {telemetry.instruction_count} {instructionLabel}
          </dd>
        </div>
        <div className="min-w-0 rounded-lg border border-[#e4e4e7] bg-white p-3">
          <dt className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#71717a]">
            SOL Balance Delta
          </dt>
          <dd
            className={`mt-1 break-all font-mono text-base font-semibold tracking-[-0.02em] tabular-nums sm:text-lg ${deltaClass}`}
            style={deltaStyle}
            title={`${delta} lamports`}
          >
            {formatSol(delta, true)}
          </dd>
        </div>
        <div className="col-span-2 min-w-0 rounded-lg border border-[#e4e4e7] bg-white p-3 sm:col-span-1">
          <dt className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#71717a]">
            CPI Programs
          </dt>
          <dd className="mt-1 font-mono text-base font-semibold tracking-[-0.02em] tabular-nums text-[#111111] sm:text-lg">
            {telemetry.cpi_programs.length}
          </dd>
        </div>
      </dl>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-[#71717a]">
        <span>
          Pre{" "}
          <span
            className="text-[#3f3f46]"
            title={`${telemetry.pre_sol_lamports} lamports`}
          >
            {formatSol(telemetry.pre_sol_lamports)}
          </span>
        </span>
        <span>
          Post{" "}
          <span
            className="text-[#3f3f46]"
            title={`${telemetry.post_sol_lamports} lamports`}
          >
            {formatSol(telemetry.post_sol_lamports)}
          </span>
        </span>
      </div>

      <div className="mt-3.5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#71717a]">
          Nested CPI Programs
        </p>
        {telemetry.cpi_programs.length === 0 ? (
          <p className="mt-1.5 text-xs text-[#71717a]">None detected</p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {telemetry.cpi_programs.map((programId, index) => (
              <li key={`${programId}-${index}`} className="min-w-0 max-w-full">
                <code className="block break-all rounded border border-[#e4e4e7] bg-white px-2 py-0.5 font-mono text-[10.5px] text-[#27272a]">
                  {programId}
                </code>
              </li>
            ))}
          </ul>
        )}
      </div>

      {tokenBalanceDiffs.length > 0 ? (
        <div className="mt-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#71717a]">
            Token Balance Diffs
          </p>
          <div className="mt-2 w-full min-w-0 max-w-full overflow-x-auto rounded-lg border border-[#e4e4e7] bg-white">
            <table className="w-full border-collapse text-left font-mono text-[11px]">
              <thead className="bg-[#fafafa] text-[#71717a]">
                <tr>
                  <th scope="col" className="px-2.5 py-1.5 font-semibold">
                    Mint
                  </th>
                  <th
                    scope="col"
                    className="px-2.5 py-1.5 text-right font-semibold"
                  >
                    Pre
                  </th>
                  <th
                    scope="col"
                    className="px-2.5 py-1.5 text-right font-semibold"
                  >
                    Post
                  </th>
                  <th
                    scope="col"
                    className="px-2.5 py-1.5 text-right font-semibold"
                  >
                    Delta
                  </th>
                </tr>
              </thead>
              <tbody>
                {tokenBalanceDiffs.map((diff, index) => {
                  const isZero = /^-?0+$/.test(diff.delta);
                  const deltaClass = isZero
                    ? "text-[#52525b]"
                    : diff.delta.startsWith("-")
                      ? "text-[#b91c1c]"
                      : "text-[#047857]";
                  return (
                    <tr
                      key={`${diff.mint}-${index}`}
                      className="border-t border-[#f4f4f5]"
                    >
                      <td className="max-w-[16rem] px-2.5 py-1.5 align-top text-[#27272a]">
                        <code className="break-all">{diff.mint}</code>
                      </td>
                      <td className="px-2.5 py-1.5 text-right align-top tabular-nums text-[#52525b]">
                        {diff.pre_amount}
                      </td>
                      <td className="px-2.5 py-1.5 text-right align-top tabular-nums text-[#52525b]">
                        {diff.post_amount}
                      </td>
                      <td
                        className={`px-2.5 py-1.5 text-right align-top font-semibold tabular-nums ${deltaClass}`}
                      >
                        {diff.delta}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function ReportState({ report }: { report: RiskReport }) {
  const clampedScore = Math.min(100, Math.max(0, report.score));
  const findingCount = report.findings.length;
  const verdictSummary =
    report.severity === "Safe"
      ? "No blocking signals detected in this evaluation."
      : report.severity === "Caution"
        ? "Review the flagged signals before signing."
        : "High-risk instructions detected. Blocking is recommended.";

  return (
    <div className="sg-reveal flex min-w-0 flex-col gap-4">
      <section
        aria-label="Verdict"
        className={`min-w-0 rounded-xl border p-4 sm:p-5 ${severityBannerClass(report.severity)}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#52525b]">
              Verdict
            </p>
            <div className="mt-2">
              <SeverityBadge severity={report.severity} />
            </div>
            <p className="mt-2 max-w-md text-xs leading-5 text-[#52525b]">
              {verdictSummary}
            </p>
          </div>
          <div className="shrink-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#52525b]">
              Risk score
            </p>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="font-mono text-4xl font-semibold leading-none tracking-[-0.04em] tabular-nums text-[#111111]">
                {report.score}
              </span>
              <span className="font-mono text-xs text-[#71717a]">/ 100</span>
            </div>
          </div>
        </div>

        <div className="mt-4">
          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-white/80 ring-1 ring-black/5"
            role="progressbar"
            aria-valuenow={clampedScore}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Risk score ${clampedScore} of 100`}
          >
            <div
              className={`h-full rounded-full transition-[width] duration-150 ${severityBarClass(report.severity)}`}
              style={{ width: `${clampedScore}%` }}
            />
          </div>
          <div className="mt-1.5 flex justify-between gap-2 font-mono text-[10px] text-[#71717a]">
            <span>0 · Safe</span>
            <span>25 · Caution</span>
            <span>65 · CriticalBlock</span>
          </div>
        </div>
      </section>

      {report.telemetry ? <TelemetryPanel telemetry={report.telemetry} /> : null}

      <section aria-label="Findings" className="min-w-0">
        <div className="mb-2.5 flex items-center justify-between gap-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#52525b]">
            Findings
          </h3>
          <span className="rounded-full border border-[#e4e4e7] bg-[#fafafa] px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[#52525b]">
            {findingCount}
          </span>
        </div>

        {findingCount === 0 ? (
          <div className="rounded-xl border border-[#e4e4e7] bg-[#fafafa] px-4 py-6 text-center">
            <p className="text-[13px] font-semibold text-[#111111]">
              No rule violations detected.
            </p>
            <p className="mt-1 text-xs text-[#52525b]">
              The engine returned zero findings for this snapshot.
            </p>
          </div>
        ) : (
          <ol className="flex flex-col gap-2.5">
            {report.findings.map((finding, index) => (
              <li
                key={`${finding.rule_id}-${index}`}
                className="min-w-0 rounded-lg border border-[#e4e4e7] bg-white p-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="font-mono text-[10px] tabular-nums text-[#71717a]">
                      #{index + 1}
                    </span>
                    <code className="break-all rounded border border-[#e4e4e7] bg-[#fafafa] px-1.5 py-0.5 font-mono text-[10.5px] text-[#27272a]">
                      {finding.rule_id}
                    </code>
                  </div>
                  <span className="shrink-0 rounded-full border border-[#e4e4e7] bg-[#fafafa] px-2 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums text-[#27272a]">
                    {finding.score_impact > 0
                      ? `+${finding.score_impact}`
                      : finding.score_impact}{" "}
                    pts
                  </span>
                </div>
                <p className="mt-2 text-[13px] font-semibold leading-5 text-[#111111]">
                  {finding.title}
                </p>
                <p className="mt-1 break-words text-[13px] leading-5 text-[#52525b]">
                  {finding.reason}
                </p>
                <details className="group mt-3 border-t border-[#f4f4f5] pt-2">
                  <summary className="flex cursor-pointer items-center gap-1.5 rounded text-[11px] font-medium text-[#52525b] transition-colors duration-150 hover:text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20">
                    <svg
                      viewBox="0 0 20 20"
                      fill="none"
                      className="h-3 w-3 transition-transform duration-150 group-open:rotate-90"
                      aria-hidden="true"
                    >
                      <path
                        d="M7 5l5 5-5 5"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    Raw details
                  </summary>
                  <pre className="mt-2 max-w-full overflow-x-auto rounded-md border border-[#e4e4e7] bg-[#fafafa] p-3 font-mono text-[10.5px] leading-5 text-[#52525b]">
                    {JSON.stringify(finding, null, 2)}
                  </pre>
                </details>
              </li>
            ))}
          </ol>
        )}
      </section>

      <p className="border-t border-[#f4f4f5] pt-3 text-[11px] leading-5 text-[#71717a]">
        Deterministic evaluation by the Rust risk engine. This is not an
        on-chain transaction simulation.
      </p>
    </div>
  );
}

export function RiskReportPanel({
  report,
  error,
  loading,
  lastRunAt,
  endpoint,
}: RiskReportPanelProps) {
  return (
    <section
      aria-labelledby="report-heading"
      className="flex min-w-0 flex-col rounded-xl border border-[#e4e4e7] bg-white shadow-[0_1px_2px_rgba(17,17,17,0.04)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e4e4e7] px-4 py-3.5 sm:px-5">
        <div className="min-w-0">
          <h2
            id="report-heading"
            className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#52525b]"
          >
            Risk Report
          </h2>
          <p className="mt-0.5 text-xs text-[#71717a]">
            Live response from POST {endpoint}
          </p>
        </div>
        {report && !loading && lastRunAt ? (
          <span className="font-mono text-[10.5px] tabular-nums text-[#71717a]">
            Completed {lastRunAt}
          </span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState error={error} endpoint={endpoint} />
        ) : report ? (
          <ReportState report={report} />
        ) : (
          <EmptyState />
        )}
      </div>
    </section>
  );
}
