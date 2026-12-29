import type {
  DecodeEvaluateRequest,
  EvaluateRequest,
} from "@solguard/sdk";
import { MAX_REQUEST_BYTES } from "./samples";

export interface RequestValidation {
  value: EvaluateRequest | null;
  error: string | null;
  bytes: number;
}

export interface DecodeRequestValidation {
  value: DecodeEvaluateRequest | null;
  error: string | null;
  bytes: number;
}

const encoder = new TextEncoder();

/**
 * Client-side guard mirroring the gateway's outermost checks: a non-empty
 * JSON object no larger than 1 MiB. Full EvaluateRequest schema validation
 * stays with the Rust engine so its structured 400 errors can be surfaced.
 */
export function validateRequestJson(text: string): RequestValidation {
  const bytes = encoder.encode(text).length;

  if (text.trim().length === 0) {
    return { value: null, error: "Request body is empty.", bytes };
  }

  if (bytes > MAX_REQUEST_BYTES) {
    return {
      value: null,
      error: `Request body is ${bytes.toLocaleString()} bytes; the gateway limit is ${MAX_REQUEST_BYTES.toLocaleString()} bytes (1 MiB).`,
      bytes,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "invalid JSON";
    return { value: null, error: `Invalid JSON: ${detail}`, bytes };
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return {
      value: null,
      error: "Request must be a JSON object matching EvaluateRequest.",
      bytes,
    };
  }

  return { value: parsed as EvaluateRequest, error: null, bytes };
}

export function parseAllowlistInput(text: string): string[] {
  return text
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

/**
 * Client-side guard for the Raw Base64 Tx mode. Mirrors the gateway's 1 MiB
 * request-body cap using the serialized DecodeEvaluateRequest size. Base64
 * decoding, legacy wire parsing, and schema validation stay with the Rust
 * engine so its structured 400 decoder errors are surfaced verbatim.
 */
export function validateDecodeRequest(
  txBase64: string,
  allowlistText: string,
  simulateRpc: boolean,
): DecodeRequestValidation {
  const request: DecodeEvaluateRequest = {
    // Base64 has no meaningful whitespace; strip line wraps from pasted input.
    tx_base64: txBase64.replace(/\s+/g, ""),
    allowlist: parseAllowlistInput(allowlistText),
    ...(simulateRpc ? { simulate_rpc: true } : {}),
  };
  const bytes = encoder.encode(JSON.stringify(request)).length;

  if (request.tx_base64.length === 0) {
    return { value: null, error: "Transaction base64 is empty.", bytes };
  }

  if (bytes > MAX_REQUEST_BYTES) {
    return {
      value: null,
      error: `Decode request body is ${bytes.toLocaleString()} bytes; the gateway limit is ${MAX_REQUEST_BYTES.toLocaleString()} bytes (1 MiB).`,
      bytes,
    };
  }

  return { value: request, error: null, bytes };
}
