import type { RiskReport } from "@solguard/sdk";
import type { ConsoleApiError } from "../lib/gateway";
import { SeverityBadge, severityBarClass } from "./SeverityBadge";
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
    <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-800 px-6 py-14 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-slate-400">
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
      <p className="text-sm font-medium text-slate-200">No simulation yet</p>
      <p className="max-w-xs text-sm leading-6 text-slate-500">
        Choose a preset or edit the EvaluateRequest JSON, or switch to Raw
        Base64 Tx and paste a transaction, then run the evaluation. A report
        appears only after the live gateway responds.
      </p>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="flex flex-col gap-5" role="status" aria-live="polite">
      <div className="flex items-center gap-3 text-sm text-slate-300">
        <Spinner className="h-4 w-4 text-emerald-400" />
        Evaluating through the gateway…
      </div>
      <div className="h-28 animate-pulse rounded-xl border border-slate-800 bg-slate-800/40" />
      <div className="flex flex-col gap-3">
        <div className="h-20 animate-pulse rounded-xl border border-slate-800 bg-slate-800/30" />
        <div className="h-20 animate-pulse rounded-xl border border-slate-800 bg-slate-800/20" />
      </div>
      <p className="text-xs leading-5 text-slate-500">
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
      className="flex flex-col gap-4 rounded-xl border border-red-500/40 bg-red-950/30 p-5"
    >
      <div className="flex items-start gap-3">
        <span
          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-red-500/40 bg-red-500/10 font-mono text-sm font-bold text-red-300"
          aria-hidden="true"
        >
          !
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-red-200">Simulation failed</p>
          <p className="mt-1 break-words text-sm leading-6 text-red-100/85">
            {error.message}
          </p>
        </div>
      </div>

      <dl className="grid gap-3 rounded-lg border border-red-500/20 bg-slate-950/50 p-4 sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-red-300/70">
            Status code
          </dt>
          <dd className="mt-1 font-mono text-sm text-red-100">
            {error.status === 0 ? "0 · no HTTP response" : error.status}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-red-300/70">
            Error code
          </dt>
          <dd className="mt-1 break-all font-mono text-sm text-red-100">
            {error.code}
          </dd>
        </div>
      </dl>

      <p className="text-xs leading-5 text-slate-400">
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
  const deltaClass =
    delta < 0
      ? "text-red-300"
      : delta > 0
        ? "text-emerald-300"
        : "text-slate-400";
  const instructionLabel =
    telemetry.instruction_count === 1 ? "instruction" : "instructions";
  const tokenBalanceDiffs = telemetry.token_balance_diffs ?? [];

  return (
    <section
      aria-labelledby="telemetry-heading"
      className="min-w-0 rounded-xl border border-slate-800 bg-slate-950/60 p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3
            id="telemetry-heading"
            className="text-sm font-semibold text-slate-200"
          >
            Simulation Telemetry
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Pre/post SOL balances and nested CPI program IDs from the evaluated
            snapshot.
          </p>
        </div>
        <span
          className="shrink-0 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 font-mono text-xs text-slate-300"
          title={`${telemetry.instruction_count} ${instructionLabel}`}
        >
          {telemetry.instruction_count} {instructionLabel}
        </span>
      </div>

      <dl className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="min-w-0 rounded-lg border border-slate-800 bg-slate-900/50 p-3">
          <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            Pre SOL
          </dt>
          <dd
            className="mt-1 break-all font-mono text-sm text-slate-200"
            title={`${telemetry.pre_sol_lamports} lamports`}
          >
            {formatSol(telemetry.pre_sol_lamports)}
          </dd>
        </div>
        <div className="min-w-0 rounded-lg border border-slate-800 bg-slate-900/50 p-3">
          <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            Post SOL
          </dt>
          <dd
            className="mt-1 break-all font-mono text-sm text-slate-200"
            title={`${telemetry.post_sol_lamports} lamports`}
          >
            {formatSol(telemetry.post_sol_lamports)}
          </dd>
        </div>
        <div className="min-w-0 rounded-lg border border-slate-800 bg-slate-900/50 p-3">
          <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            SOL Balance Delta
          </dt>
          <dd
            className={`mt-1 break-all font-mono text-sm font-semibold ${deltaClass}`}
            title={`${delta} lamports`}
          >
            {formatSol(delta, true)}
          </dd>
        </div>
      </dl>

      <div className="mt-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
          Nested CPI Programs
        </p>
        {telemetry.cpi_programs.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">None detected</p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-2">
            {telemetry.cpi_programs.map((programId, index) => (
              <li key={`${programId}-${index}`} className="min-w-0 max-w-full">
                <code className="block break-all rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-sky-300">
                  {programId}
                </code>
              </li>
            ))}
          </ul>
        )}
      </div>

      {tokenBalanceDiffs.length > 0 ? (
        <div className="mt-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            Token Balance Diffs
          </p>
          <div className="mt-2 w-full min-w-0 max-w-full overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full border-collapse text-left font-mono text-[11px]">
              <thead className="bg-slate-900/70 text-slate-500">
                <tr>
                  <th scope="col" className="px-2.5 py-1.5 font-semibold">
                    Mint
                  </th>
                  <th scope="col" className="px-2.5 py-1.5 text-right font-semibold">
                    Pre
                  </th>
                  <th scope="col" className="px-2.5 py-1.5 text-right font-semibold">
                    Post
                  </th>
                  <th scope="col" className="px-2.5 py-1.5 text-right font-semibold">
                    Delta
                  </th>
                </tr>
              </thead>
              <tbody>
                {tokenBalanceDiffs.map((diff, index) => {
                  const isZero = /^-?0+$/.test(diff.delta);
                  const deltaClass = isZero
                    ? "text-slate-400"
                    : diff.delta.startsWith("-")
                      ? "text-red-300"
                      : "text-emerald-300";
                  return (
                    <tr
                      key={`${diff.mint}-${index}`}
                      className="border-t border-slate-800/80"
                    >
                      <td className="max-w-[16rem] px-2.5 py-1.5 align-top text-sky-300">
                        <code className="break-all">{diff.mint}</code>
                      </td>
                      <td className="px-2.5 py-1.5 text-right align-top text-slate-300">
                        {diff.pre_amount}
                      </td>
                      <td className="px-2.5 py-1.5 text-right align-top text-slate-300">
                        {diff.post_amount}
                      </td>
                      <td
                        className={`px-2.5 py-1.5 text-right align-top font-semibold ${deltaClass}`}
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

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">
              Risk score
            </p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-5xl font-semibold leading-none tracking-tight text-white">
                {report.score}
              </span>
              <span className="font-mono text-sm text-slate-500">/ 100</span>
            </div>
          </div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <SeverityBadge severity={report.severity} />
            <span className="text-xs text-slate-500">Severity band</span>
          </div>
        </div>

        <div className="mt-5">
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-slate-800"
            role="progressbar"
            aria-valuenow={clampedScore}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Risk score ${clampedScore} of 100`}
          >
            <div
              className={`h-full rounded-full ${severityBarClass(report.severity)}`}
              style={{ width: `${clampedScore}%` }}
            />
          </div>
          <div className="mt-1.5 flex justify-between font-mono text-[11px] text-slate-600">
            <span>0 · Safe</span>
            <span>25 · Caution</span>
            <span>65 · CriticalBlock</span>
          </div>
        </div>
      </div>

      {report.telemetry ? <TelemetryPanel telemetry={report.telemetry} /> : null}

      <div>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-200">Findings</h3>
          <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 font-mono text-xs text-slate-300">
            {findingCount}
          </span>
        </div>

        {findingCount === 0 ? (
          <div className="rounded-xl border border-dashed border-emerald-400/25 bg-emerald-400/5 px-5 py-8 text-center">
            <p className="text-sm font-medium text-emerald-300">
              No rule violations detected.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              The engine returned zero findings for this snapshot.
            </p>
          </div>
        ) : (
          <ol className="flex flex-col gap-3">
            {report.findings.map((finding, index) => (
              <li
                key={`${finding.rule_id}-${index}`}
                className="rounded-xl border border-slate-800 bg-slate-950/50 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] text-slate-500">
                      #{index + 1}
                    </span>
                    <code className="break-all rounded bg-slate-800/80 px-1.5 py-0.5 font-mono text-[11px] text-sky-300">
                      {finding.rule_id}
                    </code>
                  </div>
                  <span className="shrink-0 rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-xs font-semibold text-slate-200">
                    {finding.score_impact > 0
                      ? `+${finding.score_impact}`
                      : finding.score_impact}{" "}
                    pts
                  </span>
                </div>
                <p className="mt-2 text-sm font-semibold text-slate-100">
                  {finding.title}
                </p>
                <p className="mt-1.5 break-words text-sm leading-6 text-slate-400">
                  {finding.reason}
                </p>
              </li>
            ))}
          </ol>
        )}
      </div>

      <p className="border-t border-slate-800/80 pt-4 text-xs leading-5 text-slate-500">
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
      className="flex min-w-0 flex-col rounded-2xl border border-slate-800 bg-slate-900/50"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-5 py-4 sm:px-6">
        <div>
          <h2
            id="report-heading"
            className="text-sm font-semibold uppercase tracking-[0.14em] text-slate-300"
          >
            Risk Report
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Live response from POST {endpoint}
          </p>
        </div>
        {report && !loading && lastRunAt ? (
          <span className="text-xs text-slate-500">
            Completed {lastRunAt}
          </span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col p-5 sm:p-6">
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
