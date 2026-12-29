import type { EvaluateRequest } from "@solguard/sdk";
import { MAX_REQUEST_BYTES } from "./samples";

export interface RequestValidation {
  value: EvaluateRequest | null;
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
