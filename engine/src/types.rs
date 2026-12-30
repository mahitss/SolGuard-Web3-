//! Core domain types for deterministic risk evaluation and JSON transport.
//!
//! These types describe already-decoded transaction summaries. Decoding raw
//! Solana transactions is outside the scope of SG-M002.2.

use serde::{Deserialize, Serialize};

/// The authority class transferred by a `SetAuthority` instruction.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum AuthorityType {
    /// Permission to mint new tokens.
    MintTokens,
    /// Permission to freeze or thaw token accounts.
    FreezeAccount,
    /// Ownership authority over a token account.
    AccountOwner,
}

impl AuthorityType {
    /// Human-readable label used in risk finding reasons.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::MintTokens => "mint tokens",
            Self::FreezeAccount => "freeze account",
            Self::AccountOwner => "account owner",
        }
    }
}

/// Summary of one instruction in a simulated transaction.
///
/// Fields after `instruction_name` are decoded details. They are optional
/// because not every instruction carries every field; incomplete summaries are
/// skipped by the corresponding rule rather than guessed.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct InstructionSummary {
    /// Program that owns the instruction.
    pub program_id: String,
    /// Decoded instruction name, for example `SetAuthority` or `ApproveChecked`.
    pub instruction_name: String,
    /// Authority class affected by a `SetAuthority` instruction.
    pub authority_type: Option<AuthorityType>,
    /// New authority address for a `SetAuthority` instruction.
    pub authority_target: Option<String>,
    /// Delegated token amount for an `Approve` or `ApproveChecked` instruction.
    pub delegate_amount: Option<u64>,
    /// Spender receiving delegated token authority.
    pub spender: Option<String>,
    /// Destination referenced by an instruction, when decoded.
    pub destination: Option<String>,
    /// Compute unit price in micro-lamports, decoded from ComputeBudget
    /// `SetComputeUnitPrice` instructions.
    pub compute_unit_price: Option<u64>,
}

/// A nested cross-program invocation observed during simulation.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct CpiCall {
    /// Program invoked by the CPI.
    pub program_id: String,
}

/// A token account closed by the simulated transaction.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ClosedAccount {
    /// Destination receiving the closed account's rent lamports.
    pub destination: String,
    /// Rent lamports released by closing the account.
    pub rent_lamports: u64,
}

/// Decoded summary of the state a simulated transaction would produce.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct SimulationSnapshot {
    /// Transaction signer and fee payer.
    pub signer_pubkey: String,
    /// Signer SOL balance before simulation, in lamports.
    pub pre_sol_lamports: u64,
    /// Signer SOL balance after simulation, in lamports.
    pub post_sol_lamports: u64,
    /// Whether the transaction brings an incoming asset swap that can offset SOL loss.
    pub has_incoming_asset_swap: bool,
    /// Top-level instructions in the transaction.
    pub instructions: Vec<InstructionSummary>,
    /// Nested CPI calls observed during simulation.
    pub cpi_calls: Vec<CpiCall>,
    /// Token accounts closed by the transaction.
    pub closed_token_accounts: Vec<ClosedAccount>,
}

/// JSON request envelope accepted by the evaluator boundary.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EvaluateRequest {
    /// Decoded transaction summary to evaluate.
    pub snapshot: SimulationSnapshot,
    /// Trusted non-signer authority, spender, and CPI program addresses.
    pub allowlist: Vec<String>,
}

/// Risk band derived from the final capped score.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum RiskSeverity {
    /// Score 0–24: no blocking risk identified.
    Safe,
    /// Score 25–64: suspicious behavior requiring review.
    Caution,
    /// Score 65–100: transaction should be blocked.
    CriticalBlock,
}

impl RiskSeverity {
    /// Highest score in the [`RiskSeverity::Safe`] band.
    pub const SAFE_MAX_SCORE: u8 = 24;
    /// Highest score in the [`RiskSeverity::Caution`] band.
    pub const CAUTION_MAX_SCORE: u8 = 64;

    /// Maps a risk score to its severity band.
    ///
    /// Scores 0–24 are `Safe`, 25–64 are `Caution`, and 65–100 are
    /// `CriticalBlock`. Values above 100 (which the evaluator never emits)
    /// also map to `CriticalBlock`.
    #[must_use]
    pub const fn from_score(score: u8) -> Self {
        if score <= Self::SAFE_MAX_SCORE {
            Self::Safe
        } else if score <= Self::CAUTION_MAX_SCORE {
            Self::Caution
        } else {
            Self::CriticalBlock
        }
    }
}

/// One rule violation included in a [`RiskReport`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RiskFinding {
    /// Stable machine-readable rule identifier.
    pub rule_id: String,
    /// Short human-readable rule title.
    pub title: String,
    /// Points this rule contributes to the total score.
    pub score_impact: u8,
    /// Deterministic explanation of the evidence that triggered the rule.
    pub reason: String,
}

/// Optional simulation telemetry attached to a [`RiskReport`].
///
/// Every field is additive and optional on [`RiskReport`] so older clients
/// that only consume `score`, `severity`, and `findings` keep working.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RiskTelemetry {
    /// Signer SOL balance before simulation, in lamports.
    pub pre_sol_lamports: u64,
    /// Signer SOL balance after simulation, in lamports.
    pub post_sol_lamports: u64,
    /// Signed change in the signer SOL balance (`post - pre`), in lamports.
    pub sol_delta_lamports: i128,
    /// Distinct nested CPI program IDs observed in the snapshot, in first-seen
    /// order.
    pub cpi_programs: Vec<String>,
    /// Number of top-level instructions in the snapshot.
    pub instruction_count: usize,
}

/// Deterministic outcome of evaluating a [`SimulationSnapshot`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RiskReport {
    /// Total risk score, capped at 100.
    pub score: u8,
    /// Severity band corresponding to `score`.
    pub severity: RiskSeverity,
    /// Findings in rule-evaluation order.
    pub findings: Vec<RiskFinding>,
    /// Optional simulation telemetry from the evaluated snapshot. Omitted from
    /// JSON when absent so older response shapes remain valid.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub telemetry: Option<RiskTelemetry>,
}

#[cfg(test)]
mod tests {
    use super::RiskSeverity;

    #[test]
    fn severity_bands_cover_the_full_u8_range() {
        let cases = [
            (0, RiskSeverity::Safe),
            (1, RiskSeverity::Safe),
            (24, RiskSeverity::Safe),
            (25, RiskSeverity::Caution),
            (26, RiskSeverity::Caution),
            (64, RiskSeverity::Caution),
            (65, RiskSeverity::CriticalBlock),
            (66, RiskSeverity::CriticalBlock),
            (100, RiskSeverity::CriticalBlock),
            (u8::MAX, RiskSeverity::CriticalBlock),
        ];

        for (score, expected) in cases {
            assert_eq!(
                RiskSeverity::from_score(score),
                expected,
                "score {score} mapped to the wrong severity"
            );
        }
    }
}
