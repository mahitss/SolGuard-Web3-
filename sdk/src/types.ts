/**
 * JSON contract types mirroring the Rust engine and Go gateway DTOs.
 *
 * Field names use snake_case to match the wire format exactly. Numeric u64
 * fields are represented as JavaScript numbers; callers should keep lamport
 * and token amounts within Number.MAX_SAFE_INTEGER when exact precision is
 * required.
 */

export type AuthorityType = "MintTokens" | "FreezeAccount" | "AccountOwner";

export type RiskSeverity = "Safe" | "Caution" | "CriticalBlock";

export interface InstructionSummary {
  program_id: string;
  instruction_name: string;
  authority_type?: AuthorityType | null | undefined;
  authority_target?: string | null | undefined;
  delegate_amount?: number | null | undefined;
  spender?: string | null | undefined;
  destination?: string | null | undefined;
}

export interface CpiCall {
  program_id: string;
}

export interface ClosedAccount {
  destination: string;
  rent_lamports: number;
}

export interface SimulationSnapshot {
  signer_pubkey: string;
  pre_sol_lamports: number;
  post_sol_lamports: number;
  has_incoming_asset_swap: boolean;
  instructions: InstructionSummary[];
  cpi_calls: CpiCall[];
  closed_token_accounts: ClosedAccount[];
}

export interface EvaluateRequest {
  snapshot: SimulationSnapshot;
  allowlist: string[];
}

export interface DecodeEvaluateRequest {
  tx_base64: string;
  allowlist?: string[] | undefined;
  simulate_rpc?: boolean | undefined;
}

export interface RiskFinding {
  rule_id: string;
  title: string;
  score_impact: number;
  reason: string;
}

/**
 * Optional simulation telemetry returned alongside a RiskReport.
 *
 * `sol_delta_lamports` is signed (`post_sol_lamports - pre_sol_lamports`) and
 * fits an exact JavaScript number for practical SOL balances, though lamport
 * values near `Number.MAX_SAFE_INTEGER` can lose integer precision after JSON
 * parsing. Telemetry is optional so older engine responses remain valid.
 */
export interface RiskTelemetry {
  pre_sol_lamports: number;
  post_sol_lamports: number;
  sol_delta_lamports: number;
  cpi_programs: string[];
  instruction_count: number;
}

export interface RiskReport {
  score: number;
  severity: RiskSeverity;
  findings: RiskFinding[];
  telemetry?: RiskTelemetry | undefined;
}

export interface GatewayErrorDetail {
  code: string;
  message: string;
}

export interface GatewayErrorResponse {
  error: GatewayErrorDetail;
}

export interface HealthResponse {
  service: string;
  status: string;
  engine?: string | undefined;
  version?: string | undefined;
}
