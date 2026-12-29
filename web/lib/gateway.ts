import { SolGuardApiError, SolGuardClient } from "@solguard/sdk";

export const GATEWAY_TIMEOUT_MS = 8_000;

export interface ConsoleApiError {
  status: number;
  code: string;
  message: string;
}

export interface GatewayClientSetup {
  client: SolGuardClient | null;
  configError: ConsoleApiError | null;
}

let cachedClient: SolGuardClient | null = null;
let cachedConfigError: ConsoleApiError | null = null;
let initialized = false;

function readPublicGatewayUrl(): string | undefined {
  const raw = process.env.NEXT_PUBLIC_GATEWAY_URL;
  if (typeof raw !== "string") {
    return undefined;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function toConsoleApiError(error: unknown): ConsoleApiError {
  if (error instanceof SolGuardApiError) {
    return {
      status: error.status,
      code: error.code,
      message: error.message,
    };
  }
  return {
    status: 0,
    code: "unexpected_error",
    message: "An unexpected client error occurred while contacting the gateway.",
  };
}

/**
 * Creates the browser-side SDK client once. NEXT_PUBLIC_GATEWAY_URL is a
 * public endpoint only; never place secrets in NEXT_PUBLIC_* variables.
 */
export function getGatewayClient(): GatewayClientSetup {
  if (initialized) {
    return { client: cachedClient, configError: cachedConfigError };
  }
  initialized = true;

  try {
    const baseUrl = readPublicGatewayUrl();
    cachedClient = new SolGuardClient(
      baseUrl === undefined
        ? { timeoutMs: GATEWAY_TIMEOUT_MS }
        : { baseUrl, timeoutMs: GATEWAY_TIMEOUT_MS },
    );
  } catch (error) {
    cachedConfigError = toConsoleApiError(error);
  }

  return { client: cachedClient, configError: cachedConfigError };
}
