//! Core simulation and risk-scoring engine for SolGuard.
//!
//! SG-M002.2 adds the JSON request/response contract over the deterministic
//! risk-evaluation model and five threat rules from SG-M002.1. SG-M004.1 adds a
//! bounds-checked decoder for legacy Solana wire transactions, and SG-M006.2
//! extends it to versioned v0 messages with Address Lookup Table section
//! parsing. SG-M007.1 adds an optional Solana JSON-RPC simulation adapter
//! (`SOLANA_RPC_URL`) that enriches decoded snapshots with real pre/post SOL
//! lamport balances; live RPC integration is disabled by default. SG-M010.1
//! rejects deactivated lookup tables, recognizes Token-2022 instructions with
//! an additive risk rule, and carries optional SPL token balance diffs in
//! simulation telemetry.

use serde::Serialize;

pub mod decoder;
pub mod rpc;
pub mod rules;
pub mod types;

pub use decoder::{
    DecodeError, LOOKUP_TABLE_ACCOUNT_TYPE, LOOKUP_TABLE_ACTIVE_DEACTIVATION_SLOT,
    LOOKUP_TABLE_HEADER_BYTES, MAX_BASE64_INPUT_LEN, MAX_LOOKUP_ACCOUNTS, MAX_LOOKUP_TABLES,
    MAX_LOOKUP_TABLE_ADDRESSES, MAX_TRANSACTION_BYTES, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID,
    decode_base64_transaction, decode_base64_transaction_with_lookups, decode_transaction_bytes,
    encode_pubkey, extract_lookup_table_keys, parse_lookup_table_account,
};
pub use rpc::{
    DEFAULT_RPC_TIMEOUT, MAX_RPC_RESPONSE_BYTES, RpcError, RpcSimulationResult, SolanaRpcClient,
    rpc_url_from_env,
};
pub use rules::{
    CLOSE_ACCOUNT_SWEEP_IMPACT, FULL_SOL_DRAIN_IMPACT, MAX_RISK_SCORE, MULTI_AUTHORITY_CHANGE_IMPACT,
    MULTI_AUTHORITY_CHANGE_THRESHOLD, PRIORITY_FEE_SPIKE_IMPACT, PRIORITY_FEE_SPIKE_THRESHOLD,
    RULE_CLOSE_ACCOUNT_SWEEP, RULE_FULL_SOL_DRAIN, RULE_MULTI_AUTHORITY_CHANGE,
    RULE_PRIORITY_FEE_SPIKE, RULE_SET_AUTHORITY_UNAUTHORIZED, RULE_TOKEN_2022_SENSITIVE_ACTION,
    RULE_UNKNOWN_PROGRAM_CPI, RULE_UNLIMITED_TOKEN_APPROVE, SET_AUTHORITY_UNAUTHORIZED_IMPACT,
    TOKEN_2022_SENSITIVE_ACTION_IMPACT, UNKNOWN_PROGRAM_CPI_IMPACT, UNLIMITED_APPROVAL_THRESHOLD,
    UNLIMITED_TOKEN_APPROVE_IMPACT, evaluate_risk,
};
pub use types::{
    AuthorityType, ClosedAccount, CpiCall, EvaluateRequest, InstructionSummary, RiskFinding,
    RiskReport, RiskSeverity, RiskTelemetry, SimulationSnapshot, TokenBalanceDiff,
};

/// Service identifier returned by the engine health placeholder.
pub const SERVICE_NAME: &str = "solguard-engine";

/// Engine crate version, sourced from `Cargo.toml`.
pub const ENGINE_VERSION: &str = env!("CARGO_PKG_VERSION");

/// Static health payload for the scaffolded engine.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct EngineHealth {
    pub service: &'static str,
    pub version: &'static str,
    pub status: &'static str,
}

/// Returns the placeholder health and version information.
///
/// This is a static readiness check only; it does not report simulation or
/// risk-scoring capabilities.
#[must_use]
pub fn health() -> EngineHealth {
    EngineHealth {
        service: SERVICE_NAME,
        version: ENGINE_VERSION,
        status: "ok",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn health_reports_scaffold_identity() {
        let health = health();

        assert_eq!(health.service, "solguard-engine");
        assert_eq!(health.version, env!("CARGO_PKG_VERSION"));
        assert_eq!(health.status, "ok");
    }
}
