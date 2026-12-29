//! Core simulation and risk-scoring engine for SolGuard.
//!
//! SG-M002.2 adds the JSON request/response contract over the deterministic
//! risk-evaluation model and five threat rules from SG-M002.1. SG-M004.1 adds a
//! bounds-checked decoder for legacy Solana wire transactions, and SG-M006.2
//! extends it to versioned v0 messages with Address Lookup Table section
//! parsing. Live runtime simulation and RPC integration remain deferred.

use serde::Serialize;

pub mod decoder;
pub mod rules;
pub mod types;

pub use decoder::{
    DecodeError, MAX_BASE64_INPUT_LEN, MAX_TRANSACTION_BYTES, decode_base64_transaction,
    decode_transaction_bytes, encode_pubkey,
};
pub use rules::{
    CLOSE_ACCOUNT_SWEEP_IMPACT, FULL_SOL_DRAIN_IMPACT, MAX_RISK_SCORE, RULE_CLOSE_ACCOUNT_SWEEP,
    RULE_FULL_SOL_DRAIN, RULE_SET_AUTHORITY_UNAUTHORIZED, RULE_UNKNOWN_PROGRAM_CPI,
    RULE_UNLIMITED_TOKEN_APPROVE, SET_AUTHORITY_UNAUTHORIZED_IMPACT,
    UNKNOWN_PROGRAM_CPI_IMPACT, UNLIMITED_APPROVAL_THRESHOLD, UNLIMITED_TOKEN_APPROVE_IMPACT,
    evaluate_risk,
};
pub use types::{
    AuthorityType, ClosedAccount, CpiCall, EvaluateRequest, InstructionSummary, RiskFinding,
    RiskReport, RiskSeverity, SimulationSnapshot,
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
