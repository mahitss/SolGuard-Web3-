import type {
  BillingStatus,
  DecodeEvaluateRequest,
  EvaluateRequest,
  HealthResponse,
  RiskFinding,
  RiskReport,
  RiskSeverity,
  RiskTelemetry,
  TokenBalanceDiff,
} from "./types.ts";

export const DEFAULT_GATEWAY_URL = "http://127.0.0.1:8080";
export const DEFAULT_TIMEOUT_MS = 10_000;

type FetchLike = typeof fetch;

export interface SolGuardClientOptions {
  /** Explicit gateway base URL; defaults to NEXT_PUBLIC_GATEWAY_URL, then DEFAULT_GATEWAY_URL. */
  baseUrl?: string | undefined;
  /** Per-request timeout in milliseconds; defaults to 10000. */
  timeoutMs?: number | undefined;
  /** Optional fetch implementation, primarily useful for tests or custom runtimes. */
  fetch?: FetchLike | undefined;
  /**
   * Optional gateway API key sent as X-API-Key on POST /v1/simulate,
   * POST /v1/decode-evaluate, and GET /v1/billing/status (never on GET /health).
   * Stored in memory only.
   */
  apiKey?: string | undefined;
}

/**
 * Typed error thrown for gateway HTTP failures, transport failures, timeouts,
 * invalid responses, and invalid client configuration.
 *
 * `status` is the HTTP status code, or 0 when no HTTP response was received.
 */
export class SolGuardApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "SolGuardApiError";
    this.status = status;
    this.code = code;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// Kept local so the SDK does not require Node or DOM ambient types for env
// access. Next.js inlines the direct NEXT_PUBLIC_GATEWAY_URL reference in
// client bundles; the try/catch keeps non-Node browser runtimes safe.
declare const process: { env: Record<string, string | undefined> };

function readEnvBaseUrl(): string | undefined {
  try {
    const value = process.env.NEXT_PUBLIC_GATEWAY_URL;
    if (typeof value !== "string") {
      return undefined;
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  } catch {
    return undefined;
  }
}

function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new SolGuardApiError(
      0,
      "invalid_base_url",
      "baseUrl must be a valid http:// or https:// URL.",
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SolGuardApiError(
      0,
      "invalid_base_url",
      "baseUrl must use the http:// or https:// scheme.",
    );
  }
  if (!parsed.hostname) {
    throw new SolGuardApiError(
      0,
      "invalid_base_url",
      "baseUrl must include a hostname.",
    );
  }
  if (parsed.username !== "" || parsed.password !== "") {
    throw new SolGuardApiError(
      0,
      "invalid_base_url",
      "baseUrl must not contain embedded credentials.",
    );
  }
  if (parsed.search !== "" || parsed.hash !== "") {
    throw new SolGuardApiError(
      0,
      "invalid_base_url",
      "baseUrl must not include a query string or fragment.",
    );
  }

  const pathname = parsed.pathname.replace(/\/+$/, "");
  return `${parsed.origin}${pathname}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const RISK_SEVERITIES: ReadonlySet<string> = new Set<RiskSeverity>([
  "Safe",
  "Caution",
  "CriticalBlock",
]);

function isRiskFinding(value: unknown): value is RiskFinding {
  return (
    isRecord(value) &&
    typeof value.rule_id === "string" &&
    typeof value.title === "string" &&
    typeof value.score_impact === "number" &&
    Number.isFinite(value.score_impact) &&
    typeof value.reason === "string"
  );
}

function isNonNegativeInteger(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= 0
  );
}

function isSignedInteger(value: unknown): value is number {
  return (
    typeof value === "number" && Number.isFinite(value) && Number.isInteger(value)
  );
}

const SIGNED_DECIMAL_STRING = /^-?\d+$/;

function isTokenBalanceDiff(value: unknown): value is TokenBalanceDiff {
  return (
    isRecord(value) &&
    typeof value.mint === "string" &&
    isNonNegativeInteger(value.pre_amount) &&
    isNonNegativeInteger(value.post_amount) &&
    typeof value.delta === "string" &&
    SIGNED_DECIMAL_STRING.test(value.delta)
  );
}

function isRiskTelemetry(value: unknown): value is RiskTelemetry {
  return (
    isRecord(value) &&
    isNonNegativeInteger(value.pre_sol_lamports) &&
    isNonNegativeInteger(value.post_sol_lamports) &&
    isSignedInteger(value.sol_delta_lamports) &&
    Array.isArray(value.cpi_programs) &&
    value.cpi_programs.every((programId) => typeof programId === "string") &&
    isNonNegativeInteger(value.instruction_count) &&
    (value.token_balance_diffs === undefined ||
      (Array.isArray(value.token_balance_diffs) &&
        value.token_balance_diffs.every(isTokenBalanceDiff)))
  );
}

function isRiskReport(value: unknown): value is RiskReport {
  return (
    isRecord(value) &&
    typeof value.score === "number" &&
    Number.isInteger(value.score) &&
    value.score >= 0 &&
    value.score <= 100 &&
    typeof value.severity === "string" &&
    RISK_SEVERITIES.has(value.severity) &&
    Array.isArray(value.findings) &&
    value.findings.every(isRiskFinding) &&
    (value.telemetry === undefined || isRiskTelemetry(value.telemetry))
  );
}

function isHealthResponse(value: unknown): value is HealthResponse {
  if (!isRecord(value)) {
    return false;
  }
  if (typeof value.service !== "string" || typeof value.status !== "string") {
    return false;
  }
  if (
    value.engine !== undefined &&
    typeof value.engine !== "string"
  ) {
    return false;
  }
  if (
    value.version !== undefined &&
    typeof value.version !== "string"
  ) {
    return false;
  }
  return true;
}

function isBillingStatus(value: unknown): value is BillingStatus {
  return (
    isRecord(value) &&
    typeof value.account_id === "string" &&
    (value.plan === "free" || value.plan === "pro") &&
    (value.status === "active" || value.status === "cancelled")
  );
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

function gatewayErrorFromPayload(
  status: number,
  payload: unknown,
): SolGuardApiError {
  if (isRecord(payload) && isRecord(payload.error)) {
    const { code, message } = payload.error;
    if (
      typeof code === "string" &&
      code.length > 0 &&
      typeof message === "string" &&
      message.length > 0
    ) {
      return new SolGuardApiError(status, code, message);
    }
  }
  return new SolGuardApiError(
    status,
    "http_error",
    `Gateway returned HTTP ${status}.`,
  );
}

interface JsonResponse {
  status: number;
  payload: unknown;
}

export class SolGuardClient {
  readonly baseUrl: string;
  readonly timeoutMs: number;
  private readonly fetchImpl: FetchLike;
  private readonly apiKey: string | undefined;

  constructor(options: SolGuardClientOptions = {}) {
    const explicitBaseUrl = options.baseUrl?.trim();
    const rawBaseUrl =
      explicitBaseUrl && explicitBaseUrl.length > 0
        ? explicitBaseUrl
        : (readEnvBaseUrl() ?? DEFAULT_GATEWAY_URL);
    this.baseUrl = normalizeBaseUrl(rawBaseUrl);

    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    if (
      typeof timeoutMs !== "number" ||
      !Number.isFinite(timeoutMs) ||
      timeoutMs <= 0
    ) {
      throw new SolGuardApiError(
        0,
        "invalid_timeout",
        "timeoutMs must be a positive finite number.",
      );
    }
    this.timeoutMs = timeoutMs;

    const fetchCandidate =
      options.fetch ??
      (typeof globalThis.fetch === "function"
        ? globalThis.fetch.bind(globalThis)
        : undefined);
    if (!fetchCandidate) {
      throw new SolGuardApiError(
        0,
        "fetch_unavailable",
        "Fetch API is not available in this environment.",
      );
    }
    this.fetchImpl = fetchCandidate;

    const trimmedApiKey =
      typeof options.apiKey === "string" ? options.apiKey.trim() : "";
    this.apiKey = trimmedApiKey.length > 0 ? trimmedApiKey : undefined;
  }

  async health(): Promise<HealthResponse> {
    const { status, payload } = await this.requestJson("/health", "GET");
    if (!isHealthResponse(payload)) {
      throw new SolGuardApiError(
        status,
        "invalid_response",
        "Gateway returned an invalid health response.",
      );
    }
    return payload;
  }

  async simulate(request: EvaluateRequest): Promise<RiskReport> {
    return this.postRiskReport("/v1/simulate", request);
  }

  async billingStatus(accountId: string): Promise<BillingStatus> {
    const path = `/v1/billing/status?account_id=${encodeURIComponent(accountId)}`;
    const { status, payload } = await this.requestJson(
      path,
      "GET",
      undefined,
      true,
    );
    if (!isBillingStatus(payload)) {
      throw new SolGuardApiError(
        status,
        "invalid_response",
        "Gateway returned an invalid BillingStatus.",
      );
    }
    return payload;
  }

  async decodeEvaluate(request: DecodeEvaluateRequest): Promise<RiskReport> {
    // The engine requires allowlist on the wire even though it is optional in
    // the SDK request type; omit-equivalent defaults to an empty allowlist.
    const payload: DecodeEvaluateRequest = {
      tx_base64: request.tx_base64,
      allowlist: request.allowlist ?? [],
    };
    // simulate_rpc defaults to false on the engine; forward it only when
    // explicitly true so the wire stays minimal for offline decoding.
    if (request.simulate_rpc === true) {
      payload.simulate_rpc = true;
    }
    return this.postRiskReport("/v1/decode-evaluate", payload);
  }

  private async postRiskReport(
    path: string,
    request: EvaluateRequest | DecodeEvaluateRequest,
  ): Promise<RiskReport> {
    let body: string;
    try {
      const serialized = JSON.stringify(request);
      if (typeof serialized !== "string") {
        throw new Error("not serializable");
      }
      body = serialized;
    } catch {
      throw new SolGuardApiError(
        0,
        "invalid_request",
        "Request could not be serialized as JSON.",
      );
    }

    const { status, payload } = await this.requestJson(path, "POST", body);
    if (!isRiskReport(payload)) {
      throw new SolGuardApiError(
        status,
        "invalid_response",
        "Gateway returned an invalid RiskReport.",
      );
    }
    return payload;
  }

  private async requestJson(
    path: string,
    method: "GET" | "POST",
    body?: string,
    includeAPIKey = method === "POST",
  ): Promise<JsonResponse> {
    const controller = new AbortController();
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);

    const headers: Record<string, string> = { Accept: "application/json" };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    // GET /health stays unauthenticated; POST endpoints and billingStatus()
    // receive the key when configured.
    if (includeAPIKey && this.apiKey !== undefined) {
      headers["X-API-Key"] = this.apiKey;
    }
    const init: RequestInit = {
      method,
      headers,
      signal: controller.signal,
    };
    if (body !== undefined) {
      init.body = body;
    }

    try {
      let response: Response;
      try {
        response = await this.fetchImpl(this.baseUrl + path, init);
      } catch (error) {
        throw this.transportError(error, timedOut);
      }

      let text: string;
      try {
        text = await response.text();
      } catch (error) {
        throw this.transportError(error, timedOut);
      }

      if (!response.ok) {
        let payload: unknown;
        try {
          payload = text.length > 0 ? JSON.parse(text) : null;
        } catch {
          throw new SolGuardApiError(
            response.status,
            "invalid_response",
            "Gateway returned an invalid JSON error response.",
          );
        }
        throw gatewayErrorFromPayload(response.status, payload);
      }

      if (text.length === 0) {
        throw new SolGuardApiError(
          response.status,
          "invalid_response",
          "Gateway returned an empty response.",
        );
      }

      let payload: unknown;
      try {
        payload = JSON.parse(text);
      } catch {
        throw new SolGuardApiError(
          response.status,
          "invalid_response",
          "Gateway returned an invalid JSON response.",
        );
      }

      return { status: response.status, payload };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private transportError(error: unknown, timedOut: boolean): SolGuardApiError {
    if (timedOut) {
      return new SolGuardApiError(
        0,
        "timeout",
        `Request timed out after ${this.timeoutMs} ms.`,
      );
    }
    if (isAbortError(error)) {
      return new SolGuardApiError(
        0,
        "aborted",
        "Request was aborted before completion.",
      );
    }
    return new SolGuardApiError(
      0,
      "network_error",
      "Unable to reach the SolGuard gateway.",
    );
  }
}
