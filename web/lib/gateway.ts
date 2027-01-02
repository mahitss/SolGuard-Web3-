import { SolGuardApiError, SolGuardClient } from '@solguard/sdk';
import type { SolGuardClientOptions } from '@solguard/sdk';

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

function isGatewayProxyEnabled(): boolean {
  const raw = process.env.NEXT_PUBLIC_GATEWAY_PROXY;
  return typeof raw === 'string' && raw.trim().toLowerCase() === 'true';
}

function readPublicGatewayUrl(): string | undefined {
  if (isGatewayProxyEnabled() && typeof window !== 'undefined') {
    return window.location.origin;
  }
  const raw = process.env.NEXT_PUBLIC_GATEWAY_URL;
  if (typeof raw !== 'string') {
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
    code: 'unexpected_error',
    message: 'An unexpected client error occurred while contacting the gateway.',
  };
}

function buildGatewayClient(apiKey?: string): GatewayClientSetup {
  try {
    const baseUrl = readPublicGatewayUrl();
    const options: SolGuardClientOptions = { timeoutMs: GATEWAY_TIMEOUT_MS };
    if (baseUrl !== undefined) {
      options.baseUrl = baseUrl;
    }
    if (apiKey !== undefined) {
      options.apiKey = apiKey;
    }
    return { client: new SolGuardClient(options), configError: null };
  } catch (error) {
    return { client: null, configError: toConsoleApiError(error) };
  }
}

/**
 * Creates the browser-side SDK client. Without an API key the unauthenticated
 * client is created once and reused. With a key, a fresh client is returned
 * for that call only and the key is never cached in module state or storage.
 * NEXT_PUBLIC_GATEWAY_URL is a public endpoint only; never place secrets in
 * NEXT_PUBLIC_* variables.
 */
export function getGatewayClient(apiKey?: string): GatewayClientSetup {
  const trimmedApiKey = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (trimmedApiKey.length > 0) {
    return buildGatewayClient(trimmedApiKey);
  }

  if (initialized) {
    return { client: cachedClient, configError: cachedConfigError };
  }
  initialized = true;

  const setup = buildGatewayClient();
  cachedClient = setup.client;
  cachedConfigError = setup.configError;
  return setup;
}
