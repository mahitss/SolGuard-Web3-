export {
  DEFAULT_GATEWAY_URL,
  DEFAULT_TIMEOUT_MS,
  SolGuardApiError,
  SolGuardClient,
} from "./client.ts";
export type { SolGuardClientOptions } from "./client.ts";
export type {
  AuthorityType,
  BillingStatus,
  ClosedAccount,
  CpiCall,
  DecodeEvaluateRequest,
  EvaluateRequest,
  GatewayErrorDetail,
  GatewayErrorResponse,
  HealthResponse,
  InstructionSummary,
  RiskFinding,
  RiskReport,
  RiskSeverity,
  RiskTelemetry,
  SimulationSnapshot,
  TokenBalanceDiff,
} from "./types.ts";

export const SDK_VERSION = "0.1.0" as const;
