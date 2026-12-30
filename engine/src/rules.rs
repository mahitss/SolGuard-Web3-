//! Deterministic threat rules for SolGuard risk evaluation.
//!
//! # Scoring contract
//!
//! * Rules always run in the order listed below, and findings are emitted in
//!   that same order.
//! * Each rule contributes **at most one** [`RiskFinding`] per evaluation.
//!   Repeated matches for the same rule are collapsed into that finding's
//!   evidence, and the rule's score impact is applied exactly once.
//! * The total score is the saturating sum of finding impacts, capped at
//!   [`MAX_RISK_SCORE`] (100).
//! * Optional decoded fields that are absent are treated as incomplete
//!   evidence and skipped rather than guessed. No arithmetic here can overflow
//!   or panic on malformed input.

use crate::decoder::TOKEN_2022_PROGRAM_ID;
use crate::types::{
    RiskFinding, RiskReport, RiskSeverity, RiskTelemetry, SimulationSnapshot,
};

/// Maximum risk score emitted by [`evaluate_risk`].
pub const MAX_RISK_SCORE: u8 = 100;

/// Rule ID for an unauthorized `SetAuthority` transfer.
pub const RULE_SET_AUTHORITY_UNAUTHORIZED: &str = "SET_AUTHORITY_UNAUTHORIZED";
/// Score impact for [`RULE_SET_AUTHORITY_UNAUTHORIZED`].
pub const SET_AUTHORITY_UNAUTHORIZED_IMPACT: u8 = 80;

/// Rule ID for a near-unlimited token approval.
pub const RULE_UNLIMITED_TOKEN_APPROVE: &str = "UNLIMITED_TOKEN_APPROVE";
/// Score impact for [`RULE_UNLIMITED_TOKEN_APPROVE`].
pub const UNLIMITED_TOKEN_APPROVE_IMPACT: u8 = 65;

/// Rule ID for a near-total SOL drain.
pub const RULE_FULL_SOL_DRAIN: &str = "FULL_SOL_DRAIN";
/// Score impact for [`RULE_FULL_SOL_DRAIN`].
pub const FULL_SOL_DRAIN_IMPACT: u8 = 70;

/// Rule ID for an unallowlisted nested CPI target.
pub const RULE_UNKNOWN_PROGRAM_CPI: &str = "UNKNOWN_PROGRAM_CPI";
/// Score impact for [`RULE_UNKNOWN_PROGRAM_CPI`].
pub const UNKNOWN_PROGRAM_CPI_IMPACT: u8 = 35;

/// Rule ID for rent swept from multiple closed token accounts.
pub const RULE_CLOSE_ACCOUNT_SWEEP: &str = "CLOSE_ACCOUNT_SWEEP";
/// Score impact for [`RULE_CLOSE_ACCOUNT_SWEEP`].
pub const CLOSE_ACCOUNT_SWEEP_IMPACT: u8 = 40;

/// Rule ID for multiple sensitive authority/approval changes chained in one
/// transaction.
pub const RULE_MULTI_AUTHORITY_CHANGE: &str = "MULTI_AUTHORITY_CHANGE";
/// Score impact for [`RULE_MULTI_AUTHORITY_CHANGE`].
pub const MULTI_AUTHORITY_CHANGE_IMPACT: u8 = 40;

/// Rule ID for an abnormally high Compute Budget `SetComputeUnitPrice`.
pub const RULE_PRIORITY_FEE_SPIKE: &str = "PRIORITY_FEE_SPIKE";
/// Score impact for [`RULE_PRIORITY_FEE_SPIKE`].
pub const PRIORITY_FEE_SPIKE_IMPACT: u8 = 25;

/// Rule ID for a sensitive Token-2022 instruction targeting a non-allowlisted
/// counterparty.
pub const RULE_TOKEN_2022_SENSITIVE_ACTION: &str = "TOKEN_2022_SENSITIVE_ACTION";
/// Score impact for [`RULE_TOKEN_2022_SENSITIVE_ACTION`] (additive Caution
/// signal; a standalone match reaches the 25-point Caution threshold).
pub const TOKEN_2022_SENSITIVE_ACTION_IMPACT: u8 = 25;

/// Compute unit price (micro-lamports per CU) at or above which the
/// `PRIORITY_FEE_SPIKE` rule triggers. A normal priority fee is typically
/// under 100_000 micro-lamports per CU; this threshold flags clear outliers.
pub const PRIORITY_FEE_SPIKE_THRESHOLD: u64 = 1_000_000;

/// Minimum number of sensitive authority/approval changes in one transaction
/// that triggers `MULTI_AUTHORITY_CHANGE`.
pub const MULTI_AUTHORITY_CHANGE_THRESHOLD: usize = 2;

/// Approval amounts at or above this threshold are treated as effectively
/// unlimited (`u64::MAX / 2`, inclusive).
pub const UNLIMITED_APPROVAL_THRESHOLD: u64 = u64::MAX / 2;

/// Evaluates all deterministic risk rules against a decoded simulation
/// snapshot.
///
/// `allowlist` contains trusted non-signer addresses: new authorities for
/// `SetAuthority`, spenders for `Approve`/`ApproveChecked`, and program IDs for
/// nested CPI calls. The signer is always trusted as its own counterparty.
///
/// Findings are returned in this fixed order:
///
/// 1. [`RULE_SET_AUTHORITY_UNAUTHORIZED`] (`+80`)
/// 2. [`RULE_UNLIMITED_TOKEN_APPROVE`] (`+65`)
/// 3. [`RULE_FULL_SOL_DRAIN`] (`+70`)
/// 4. [`RULE_UNKNOWN_PROGRAM_CPI`] (`+35`)
/// 5. [`RULE_CLOSE_ACCOUNT_SWEEP`] (`+40`)
/// 6. [`RULE_MULTI_AUTHORITY_CHANGE`] (`+40`)
/// 7. [`RULE_PRIORITY_FEE_SPIKE`] (`+25`)
/// 8. [`RULE_TOKEN_2022_SENSITIVE_ACTION`] (`+25`)
///
/// Each rule is scored at most once per call. A finding's `reason` aggregates
/// every distinct piece of evidence matched by that rule.
#[must_use]
pub fn evaluate_risk(snapshot: &SimulationSnapshot, allowlist: &[&str]) -> RiskReport {
    let mut findings = Vec::with_capacity(8);

    if let Some(finding) = evaluate_set_authority(snapshot, allowlist) {
        findings.push(finding);
    }
    if let Some(finding) = evaluate_unlimited_approve(snapshot, allowlist) {
        findings.push(finding);
    }
    if let Some(finding) = evaluate_full_sol_drain(snapshot) {
        findings.push(finding);
    }
    if let Some(finding) = evaluate_unknown_program_cpi(snapshot, allowlist) {
        findings.push(finding);
    }
    if let Some(finding) = evaluate_close_account_sweep(snapshot) {
        findings.push(finding);
    }
    if let Some(finding) = evaluate_multi_authority_change(snapshot, allowlist) {
        findings.push(finding);
    }
    if let Some(finding) = evaluate_priority_fee_spike(snapshot) {
        findings.push(finding);
    }
    if let Some(finding) = evaluate_token_2022_sensitive_action(snapshot, allowlist) {
        findings.push(finding);
    }

    let score = findings.iter().fold(0u8, |total, finding| {
        total
            .saturating_add(finding.score_impact)
            .min(MAX_RISK_SCORE)
    });

    RiskReport {
        score,
        severity: RiskSeverity::from_score(score),
        findings,
        telemetry: Some(build_telemetry(snapshot)),
    }
}

/// Builds additive simulation telemetry directly from the evaluated snapshot.
///
/// The SOL delta uses `i128` so `post - pre` is exact for any pair of `u64`
/// lamport balances and cannot overflow. CPI program IDs are deduplicated in
/// first-seen order.
fn build_telemetry(snapshot: &SimulationSnapshot) -> RiskTelemetry {
    let mut cpi_programs = Vec::new();
    for cpi in &snapshot.cpi_calls {
        push_unique(&mut cpi_programs, cpi.program_id.clone());
    }

    RiskTelemetry {
        pre_sol_lamports: snapshot.pre_sol_lamports,
        post_sol_lamports: snapshot.post_sol_lamports,
        sol_delta_lamports: i128::from(snapshot.post_sol_lamports)
            - i128::from(snapshot.pre_sol_lamports),
        cpi_programs,
        instruction_count: snapshot.instructions.len(),
        token_balance_diffs: snapshot.token_balance_diffs.clone(),
    }
}

fn is_verified(counterparty: &str, signer: &str, allowlist: &[&str]) -> bool {
    counterparty == signer || allowlist.contains(&counterparty)
}

fn push_unique(items: &mut Vec<String>, value: String) {
    if !items.contains(&value) {
        items.push(value);
    }
}

/// Flags `SetAuthority` instructions that transfer mint, freeze, or account
/// ownership authority to an address that is neither the signer nor
/// allowlisted.
fn evaluate_set_authority(
    snapshot: &SimulationSnapshot,
    allowlist: &[&str],
) -> Option<RiskFinding> {
    let mut evidence = Vec::new();

    for instruction in &snapshot.instructions {
        if instruction.instruction_name != "SetAuthority" {
            continue;
        }

        let Some(authority_type) = instruction.authority_type else {
            continue;
        };
        let Some(target) = instruction.authority_target.as_deref() else {
            continue;
        };

        if is_verified(target, &snapshot.signer_pubkey, allowlist) {
            continue;
        }

        push_unique(
            &mut evidence,
            format!("{} -> {target}", authority_type.as_str()),
        );
    }

    if evidence.is_empty() {
        return None;
    }

    Some(RiskFinding {
        rule_id: RULE_SET_AUTHORITY_UNAUTHORIZED.to_owned(),
        title: "Unauthorized SetAuthority transfer".to_owned(),
        score_impact: SET_AUTHORITY_UNAUTHORIZED_IMPACT,
        reason: format!(
            "SetAuthority transfers authority to a non-signer address outside the allowlist: {}.",
            evidence.join("; ")
        ),
    })
}

/// Flags `Approve` and `ApproveChecked` instructions delegating at least
/// [`UNLIMITED_APPROVAL_THRESHOLD`] tokens to an unverified spender.
fn evaluate_unlimited_approve(
    snapshot: &SimulationSnapshot,
    allowlist: &[&str],
) -> Option<RiskFinding> {
    let mut evidence = Vec::new();

    for instruction in &snapshot.instructions {
        if !matches!(
            instruction.instruction_name.as_str(),
            "Approve" | "ApproveChecked"
        ) {
            continue;
        }

        let Some(amount) = instruction.delegate_amount else {
            continue;
        };
        if amount < UNLIMITED_APPROVAL_THRESHOLD {
            continue;
        }

        let Some(spender) = instruction.spender.as_deref() else {
            continue;
        };
        if is_verified(spender, &snapshot.signer_pubkey, allowlist) {
            continue;
        }

        push_unique(
            &mut evidence,
            format!(
                "{} approved for {amount} to {spender}",
                instruction.instruction_name
            ),
        );
    }

    if evidence.is_empty() {
        return None;
    }

    Some(RiskFinding {
        rule_id: RULE_UNLIMITED_TOKEN_APPROVE.to_owned(),
        title: "Near-unlimited token approval".to_owned(),
        score_impact: UNLIMITED_TOKEN_APPROVE_IMPACT,
        reason: format!(
            "Near-unlimited delegation (at least {UNLIMITED_APPROVAL_THRESHOLD}) to a non-signer spender outside the allowlist: {}.",
            evidence.join("; ")
        ),
    })
}

/// Flags a SOL balance drop strictly greater than 90% when there is no
/// incoming asset swap. Uses exact `u128` integer arithmetic, so a drop of
/// exactly 90% does not trigger the rule.
fn evaluate_full_sol_drain(snapshot: &SimulationSnapshot) -> Option<RiskFinding> {
    if snapshot.pre_sol_lamports == 0 || snapshot.has_incoming_asset_swap {
        return None;
    }

    let pre = u128::from(snapshot.pre_sol_lamports);
    let post = u128::from(snapshot.post_sol_lamports);

    if post >= pre {
        return None;
    }

    let drop = pre - post;

    // drop / pre > 90 / 100, evaluated without division or floating point.
    // Both products are at most u64::MAX * 100 and therefore fit in u128.
    if drop * 100 <= pre * 90 {
        return None;
    }

    Some(RiskFinding {
        rule_id: RULE_FULL_SOL_DRAIN.to_owned(),
        title: "Severe SOL drain".to_owned(),
        score_impact: FULL_SOL_DRAIN_IMPACT,
        reason: format!(
            "Post-simulation SOL fell by {drop} lamports from {pre} lamports (more than 90%) without an incoming asset swap."
        ),
    })
}

/// Flags nested CPI calls whose program ID is not present in the allowlist.
fn evaluate_unknown_program_cpi(
    snapshot: &SimulationSnapshot,
    allowlist: &[&str],
) -> Option<RiskFinding> {
    let mut unknown_programs = Vec::new();

    for cpi in &snapshot.cpi_calls {
        if allowlist.contains(&cpi.program_id.as_str()) {
            continue;
        }
        push_unique(&mut unknown_programs, cpi.program_id.clone());
    }

    if unknown_programs.is_empty() {
        return None;
    }

    Some(RiskFinding {
        rule_id: RULE_UNKNOWN_PROGRAM_CPI.to_owned(),
        title: "Unknown program CPI".to_owned(),
        score_impact: UNKNOWN_PROGRAM_CPI_IMPACT,
        reason: format!(
            "Nested CPI calls target program ID(s) outside the allowlist: {}.",
            unknown_programs.join(", ")
        ),
    })
}

/// Flags at least two closed token accounts when any of them routes rent
/// lamports to a destination other than the signer.
fn evaluate_close_account_sweep(snapshot: &SimulationSnapshot) -> Option<RiskFinding> {
    let closed_count = snapshot.closed_token_accounts.len();
    if closed_count < 2 {
        return None;
    }

    let mut non_signer_accounts: usize = 0;
    let mut non_signer_rent: u128 = 0;
    let mut non_signer_destinations = Vec::new();

    for account in &snapshot.closed_token_accounts {
        if account.destination == snapshot.signer_pubkey {
            continue;
        }

        non_signer_accounts += 1;
        non_signer_rent += u128::from(account.rent_lamports);
        push_unique(&mut non_signer_destinations, account.destination.clone());
    }

    if non_signer_accounts == 0 {
        return None;
    }

    Some(RiskFinding {
        rule_id: RULE_CLOSE_ACCOUNT_SWEEP.to_owned(),
        title: "Closed-account rent sweep".to_owned(),
        score_impact: CLOSE_ACCOUNT_SWEEP_IMPACT,
        reason: format!(
            "{closed_count} token accounts were closed; {non_signer_accounts} routed {non_signer_rent} rent lamports to non-signer destination(s) outside the signer: {}.",
            non_signer_destinations.join(", ")
        ),
    })
}

/// Flags transactions that chain multiple sensitive authority or approval
/// changes in a single transaction. Counts `SetAuthority` instructions
/// targeting non-verified addresses and near-unlimited `Approve`/`ApproveChecked`
/// instructions targeting non-verified spenders. When the combined count meets
/// or exceeds [`MULTI_AUTHORITY_CHANGE_THRESHOLD`], the rule fires once.
fn evaluate_multi_authority_change(
    snapshot: &SimulationSnapshot,
    allowlist: &[&str],
) -> Option<RiskFinding> {
    let mut sensitive_count: usize = 0;
    let mut evidence = Vec::new();

    for instruction in &snapshot.instructions {
        // Count unverified SetAuthority transfers.
        if instruction.instruction_name == "SetAuthority" {
            let Some(target) = instruction.authority_target.as_deref() else {
                continue;
            };
            if is_verified(target, &snapshot.signer_pubkey, allowlist) {
                continue;
            }
            sensitive_count += 1;
            push_unique(
                &mut evidence,
                format!("SetAuthority -> {target}"),
            );
            continue;
        }

        // Count near-unlimited Approve/ApproveChecked to unverified spenders.
        if matches!(
            instruction.instruction_name.as_str(),
            "Approve" | "ApproveChecked"
        ) {
            let Some(amount) = instruction.delegate_amount else {
                continue;
            };
            if amount < UNLIMITED_APPROVAL_THRESHOLD {
                continue;
            }
            let Some(spender) = instruction.spender.as_deref() else {
                continue;
            };
            if is_verified(spender, &snapshot.signer_pubkey, allowlist) {
                continue;
            }
            sensitive_count += 1;
            push_unique(
                &mut evidence,
                format!(
                    "{} approved {} to {}",
                    instruction.instruction_name, amount, spender
                ),
            );
        }
    }

    if sensitive_count < MULTI_AUTHORITY_CHANGE_THRESHOLD {
        return None;
    }

    Some(RiskFinding {
        rule_id: RULE_MULTI_AUTHORITY_CHANGE.to_owned(),
        title: "Multiple authority changes chained".to_owned(),
        score_impact: MULTI_AUTHORITY_CHANGE_IMPACT,
        reason: format!(
            "{sensitive_count} sensitive authority/approval change(s) chained in one transaction: {}.",
            evidence.join("; ")
        ),
    })
}

/// Flags abnormally high Compute Budget `SetComputeUnitPrice` instructions.
/// Uses exact integer comparison against [`PRIORITY_FEE_SPIKE_THRESHOLD`].
fn evaluate_priority_fee_spike(snapshot: &SimulationSnapshot) -> Option<RiskFinding> {
    let mut spiked_prices = Vec::new();

    for instruction in &snapshot.instructions {
        if instruction.instruction_name != "SetComputeUnitPrice" {
            continue;
        }
        let Some(price) = instruction.compute_unit_price else {
            continue;
        };
        if price < PRIORITY_FEE_SPIKE_THRESHOLD {
            continue;
        }
        spiked_prices.push(price);
    }

    if spiked_prices.is_empty() {
        return None;
    }

    let mut max_price: u64 = 0;
    for price in &spiked_prices {
        if *price > max_price {
            max_price = *price;
        }
    }

    Some(RiskFinding {
        rule_id: RULE_PRIORITY_FEE_SPIKE.to_owned(),
        title: "Priority fee spike".to_owned(),
        score_impact: PRIORITY_FEE_SPIKE_IMPACT,
        reason: format!(
            "Compute Budget SetComputeUnitPrice of {max_price} micro-lamports/CU exceeds the {} threshold ({} instruction(s)).",
            PRIORITY_FEE_SPIKE_THRESHOLD,
            spiked_prices.len()
        ),
    })
}

/// Flags sensitive Token-2022 instructions whose counterparty is neither the
/// signer nor allowlisted.
///
/// Token-2022 (Token Extensions) accounts can enable extensions such as
/// transfer hooks, permanent delegates, or default-frozen state that override
/// the normal SPL Token assumptions evaluated by the legacy rules. To surface
/// that added attack surface, any non-allowlisted Token-2022 `Approve` /
/// `ApproveChecked` (delegate spender), `SetAuthority` (new authority), or
/// `CloseAccount` (rent destination) contributes an additive `+25` Caution
/// signal. Repeated matches collapse into at most one finding per evaluation.
fn evaluate_token_2022_sensitive_action(
    snapshot: &SimulationSnapshot,
    allowlist: &[&str],
) -> Option<RiskFinding> {
    let mut evidence = Vec::new();

    for instruction in &snapshot.instructions {
        if instruction.program_id != TOKEN_2022_PROGRAM_ID {
            continue;
        }

        let counterparty = match instruction.instruction_name.as_str() {
            "Approve" | "ApproveChecked" => instruction.spender.as_deref(),
            "SetAuthority" => instruction.authority_target.as_deref(),
            "CloseAccount" => instruction.destination.as_deref(),
            _ => None,
        };
        let Some(counterparty) = counterparty else {
            continue;
        };
        if is_verified(counterparty, &snapshot.signer_pubkey, allowlist) {
            continue;
        }

        push_unique(
            &mut evidence,
            format!("{} -> {counterparty}", instruction.instruction_name),
        );
    }

    if evidence.is_empty() {
        return None;
    }

    Some(RiskFinding {
        rule_id: RULE_TOKEN_2022_SENSITIVE_ACTION.to_owned(),
        title: "Sensitive Token-2022 action".to_owned(),
        score_impact: TOKEN_2022_SENSITIVE_ACTION_IMPACT,
        reason: format!(
            "Token-2022 sensitive instruction(s) target a non-signer address outside the allowlist: {}. Token-2022 extensions (such as transfer hooks or permanent delegates) can override normal SPL Token assumptions; review enabled extensions before signing.",
            evidence.join("; ")
        ),
    })
}
