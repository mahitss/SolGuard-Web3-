use solguard_engine::{
    AuthorityType, CLOSE_ACCOUNT_SWEEP_IMPACT, ClosedAccount, CpiCall, FULL_SOL_DRAIN_IMPACT,
    InstructionSummary, MAX_RISK_SCORE, MULTI_AUTHORITY_CHANGE_IMPACT,
    PRIORITY_FEE_SPIKE_IMPACT, PRIORITY_FEE_SPIKE_THRESHOLD, RULE_CLOSE_ACCOUNT_SWEEP,
    RULE_FULL_SOL_DRAIN, RULE_MULTI_AUTHORITY_CHANGE, RULE_PRIORITY_FEE_SPIKE,
    RULE_SET_AUTHORITY_UNAUTHORIZED, RULE_TOKEN_2022_SENSITIVE_ACTION, RULE_UNKNOWN_PROGRAM_CPI,
    RULE_UNLIMITED_TOKEN_APPROVE, RiskReport, RiskSeverity, SET_AUTHORITY_UNAUTHORIZED_IMPACT,
    SimulationSnapshot, TOKEN_2022_PROGRAM_ID, TOKEN_2022_SENSITIVE_ACTION_IMPACT, TOKEN_PROGRAM_ID,
    UNKNOWN_PROGRAM_CPI_IMPACT, UNLIMITED_APPROVAL_THRESHOLD, UNLIMITED_TOKEN_APPROVE_IMPACT,
    evaluate_risk,
};

const SIGNER: &str = "SignerPubkey111111111111111111111111111111";
const VERIFIED: &str = "VerifiedPubkey1111111111111111111111111111";
const ATTACKER: &str = "AttackerPubkey1111111111111111111111111111";
const OTHER_ATTACKER: &str = "OtherAttacker11111111111111111111111111111";
const ALLOWLIST: &[&str] = &[VERIFIED];

fn benign_snapshot() -> SimulationSnapshot {
    SimulationSnapshot {
        signer_pubkey: SIGNER.to_owned(),
        pre_sol_lamports: 1_000_000_000,
        post_sol_lamports: 999_995_000,
        ..SimulationSnapshot::default()
    }
}

fn instruction(instruction_name: &str) -> InstructionSummary {
    InstructionSummary {
        instruction_name: instruction_name.to_owned(),
        ..InstructionSummary::default()
    }
}

fn closed_account(destination: &str, rent_lamports: u64) -> ClosedAccount {
    ClosedAccount {
        destination: destination.to_owned(),
        rent_lamports,
    }
}

fn set_authority(authority_type: AuthorityType, target: &str) -> InstructionSummary {
    InstructionSummary {
        authority_type: Some(authority_type),
        authority_target: Some(target.to_owned()),
        ..instruction("SetAuthority")
    }
}

fn approve(instruction_name: &str, amount: u64, spender: &str) -> InstructionSummary {
    InstructionSummary {
        delegate_amount: Some(amount),
        spender: Some(spender.to_owned()),
        ..instruction(instruction_name)
    }
}

fn assert_report(
    report: &RiskReport,
    expected_score: u8,
    expected_severity: RiskSeverity,
    expected_rule_ids: &[&str],
) {
    assert_eq!(report.score, expected_score);
    assert_eq!(report.severity, expected_severity);

    let actual_rule_ids: Vec<&str> = report
        .findings
        .iter()
        .map(|finding| finding.rule_id.as_str())
        .collect();
    assert_eq!(actual_rule_ids, expected_rule_ids);

    let uncapped_score: u32 = report
        .findings
        .iter()
        .map(|finding| u32::from(finding.score_impact))
        .sum();
    let expected_capped_score =
        u8::try_from(uncapped_score.min(u32::from(MAX_RISK_SCORE))).expect("score fits in u8");
    assert_eq!(
        report.score, expected_capped_score,
        "score must equal the capped sum of finding impacts"
    );

    for finding in &report.findings {
        assert!(!finding.title.is_empty());
        assert!(!finding.reason.is_empty());
        assert!(finding.score_impact > 0);
    }
}

#[test]
fn clean_benign_transaction_scores_zero_safe() {
    let mut snapshot = benign_snapshot();
    snapshot.instructions.push(InstructionSummary {
        program_id: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA".to_owned(),
        instruction_name: "Transfer".to_owned(),
        destination: Some(VERIFIED.to_owned()),
        ..InstructionSummary::default()
    });
    snapshot.cpi_calls.push(CpiCall {
        program_id: VERIFIED.to_owned(),
    });
    snapshot
        .closed_token_accounts
        .push(closed_account(SIGNER, 2_039_280));

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(&report, 0, RiskSeverity::Safe, &[]);
    assert!(report.findings.is_empty());
}

#[test]
fn empty_default_snapshot_scores_zero_safe() {
    let report = evaluate_risk(&SimulationSnapshot::default(), &[]);

    assert_report(&report, 0, RiskSeverity::Safe, &[]);
}

#[test]
fn set_authority_to_unknown_target_triggers_critical_block() {
    let mut snapshot = benign_snapshot();
    snapshot
        .instructions
        .push(set_authority(AuthorityType::MintTokens, ATTACKER));

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        80,
        RiskSeverity::CriticalBlock,
        &[RULE_SET_AUTHORITY_UNAUTHORIZED],
    );
    assert_eq!(
        report.findings[0].score_impact,
        SET_AUTHORITY_UNAUTHORIZED_IMPACT
    );
    assert!(report.findings[0].reason.contains(ATTACKER));
}

#[test]
fn set_authority_to_allowlisted_target_is_safe() {
    let mut snapshot = benign_snapshot();
    snapshot
        .instructions
        .push(set_authority(AuthorityType::FreezeAccount, VERIFIED));

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(&report, 0, RiskSeverity::Safe, &[]);
}

#[test]
fn set_authority_to_signer_is_safe() {
    let mut snapshot = benign_snapshot();
    snapshot
        .instructions
        .push(set_authority(AuthorityType::AccountOwner, SIGNER));

    let report = evaluate_risk(&snapshot, &[]);

    assert_report(&report, 0, RiskSeverity::Safe, &[]);
}

#[test]
fn multi_authority_change_triggers_on_two_unverified_changes() {
    let mut snapshot = benign_snapshot();
    snapshot
        .instructions
        .push(set_authority(AuthorityType::MintTokens, ATTACKER));
    snapshot.instructions.push(approve("Approve", u64::MAX, OTHER_ATTACKER));

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        100,
        RiskSeverity::CriticalBlock,
        &[
            RULE_SET_AUTHORITY_UNAUTHORIZED,
            RULE_UNLIMITED_TOKEN_APPROVE,
            RULE_MULTI_AUTHORITY_CHANGE,
        ],
    );
    assert_eq!(
        report.findings[0].score_impact,
        SET_AUTHORITY_UNAUTHORIZED_IMPACT
    );
    assert!(report.findings[0].reason.contains(ATTACKER));
    assert!(report.findings[1].reason.contains(OTHER_ATTACKER));
    assert!(report.findings[2].reason.contains(ATTACKER));
    assert!(report.findings[2].reason.contains(OTHER_ATTACKER));
}

#[test]
fn multi_authority_change_triggers_on_two_set_authority_changes() {
    let mut snapshot = benign_snapshot();
    snapshot
        .instructions
        .push(set_authority(AuthorityType::MintTokens, ATTACKER));
    snapshot
        .instructions
        .push(set_authority(AuthorityType::FreezeAccount, OTHER_ATTACKER));

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        100,
        RiskSeverity::CriticalBlock,
        &[
            RULE_SET_AUTHORITY_UNAUTHORIZED,
            RULE_MULTI_AUTHORITY_CHANGE,
        ],
    );
    assert!(report.findings[0].reason.contains(ATTACKER));
    assert!(report.findings[0].reason.contains(OTHER_ATTACKER));
    assert!(report.findings[1].reason.contains(ATTACKER));
    assert!(report.findings[1].reason.contains(OTHER_ATTACKER));
}

#[test]
fn single_sensitive_authority_change_does_not_trigger_multi_authority() {
    let mut snapshot = benign_snapshot();
    snapshot
        .instructions
        .push(set_authority(AuthorityType::MintTokens, ATTACKER));

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert!(
        !report.findings.iter().any(|f| f.rule_id == RULE_MULTI_AUTHORITY_CHANGE),
        "MULTI_AUTHORITY_CHANGE should not fire with only one sensitive change"
    );
    assert_report(
        &report,
        80,
        RiskSeverity::CriticalBlock,
        &[RULE_SET_AUTHORITY_UNAUTHORIZED],
    );
}

#[test]
fn multi_authority_change_all_verified_is_safe() {
    let mut snapshot = benign_snapshot();
    snapshot
        .instructions
        .push(set_authority(AuthorityType::MintTokens, VERIFIED));
    snapshot.instructions.push(approve("Approve", u64::MAX, VERIFIED));

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(&report, 0, RiskSeverity::Safe, &[]);
}

#[test]
fn multi_authority_change_deduplicates_to_one_finding() {
    let mut snapshot = benign_snapshot();
    snapshot
        .instructions
        .push(set_authority(AuthorityType::MintTokens, ATTACKER));
    snapshot
        .instructions
        .push(set_authority(AuthorityType::MintTokens, ATTACKER));
    snapshot
        .instructions
        .push(set_authority(AuthorityType::MintTokens, OTHER_ATTACKER));

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        100,
        RiskSeverity::CriticalBlock,
        &[RULE_SET_AUTHORITY_UNAUTHORIZED, RULE_MULTI_AUTHORITY_CHANGE],
    );
    assert_eq!(report.findings.len(), 2);
    assert_eq!(report.findings[0].score_impact, SET_AUTHORITY_UNAUTHORIZED_IMPACT);
    assert_eq!(report.findings[1].score_impact, MULTI_AUTHORITY_CHANGE_IMPACT);
}

#[test]
fn priority_fee_spike_triggers_above_threshold() {
    let mut snapshot = benign_snapshot();
    snapshot.instructions.push(InstructionSummary {
        program_id: "ComputeBudget111111111111111111111111111111".to_owned(),
        instruction_name: "SetComputeUnitPrice".to_owned(),
        compute_unit_price: Some(PRIORITY_FEE_SPIKE_THRESHOLD),
        ..InstructionSummary::default()
    });

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        25,
        RiskSeverity::Caution,
        &[RULE_PRIORITY_FEE_SPIKE],
    );
    assert_eq!(report.findings[0].score_impact, PRIORITY_FEE_SPIKE_IMPACT);
    assert!(report.findings[0].reason.contains(&PRIORITY_FEE_SPIKE_THRESHOLD.to_string()));
}

#[test]
fn priority_fee_spike_at_threshold_minus_one_is_safe() {
    let mut snapshot = benign_snapshot();
    snapshot.instructions.push(InstructionSummary {
        program_id: "ComputeBudget111111111111111111111111111111".to_owned(),
        instruction_name: "SetComputeUnitPrice".to_owned(),
        compute_unit_price: Some(PRIORITY_FEE_SPIKE_THRESHOLD - 1),
        ..InstructionSummary::default()
    });

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(&report, 0, RiskSeverity::Safe, &[]);
}

#[test]
fn priority_fee_spike_deduplicates_multiple_instructions() {
    let mut snapshot = benign_snapshot();
    for _ in 0..3 {
        snapshot.instructions.push(InstructionSummary {
            program_id: "ComputeBudget111111111111111111111111111111".to_owned(),
            instruction_name: "SetComputeUnitPrice".to_owned(),
            compute_unit_price: Some(PRIORITY_FEE_SPIKE_THRESHOLD),
            ..InstructionSummary::default()
        });
    }

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        25,
        RiskSeverity::Caution,
        &[RULE_PRIORITY_FEE_SPIKE],
    );
    assert_eq!(report.findings.len(), 1);
}

#[test]
fn priority_fee_spike_without_price_field_is_skipped() {
    let mut snapshot = benign_snapshot();
    snapshot.instructions.push(InstructionSummary {
        program_id: "ComputeBudget111111111111111111111111111111".to_owned(),
        instruction_name: "SetComputeUnitPrice".to_owned(),
        compute_unit_price: None,
        ..InstructionSummary::default()
    });

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(&report, 0, RiskSeverity::Safe, &[]);
}

#[test]
fn all_seven_rules_combine_and_cap_score_at_100() {
    let mut snapshot = SimulationSnapshot {
        pre_sol_lamports: 1_000_000,
        post_sol_lamports: 0,
        ..benign_snapshot()
    };
    snapshot
        .instructions
        .push(set_authority(AuthorityType::MintTokens, ATTACKER));
    snapshot.instructions.push(approve("Approve", u64::MAX, OTHER_ATTACKER));
    snapshot.cpi_calls.push(CpiCall {
        program_id: ATTACKER.to_owned(),
    });
    snapshot
        .closed_token_accounts
        .push(closed_account(ATTACKER, 2_039_280));
    snapshot
        .closed_token_accounts
        .push(closed_account(OTHER_ATTACKER, 2_039_280));
    snapshot.instructions.push(InstructionSummary {
        program_id: "ComputeBudget111111111111111111111111111111".to_owned(),
        instruction_name: "SetComputeUnitPrice".to_owned(),
        compute_unit_price: Some(PRIORITY_FEE_SPIKE_THRESHOLD),
        ..InstructionSummary::default()
    });

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    let uncapped: u32 = [
        SET_AUTHORITY_UNAUTHORIZED_IMPACT,
        UNLIMITED_TOKEN_APPROVE_IMPACT,
        FULL_SOL_DRAIN_IMPACT,
        UNKNOWN_PROGRAM_CPI_IMPACT,
        CLOSE_ACCOUNT_SWEEP_IMPACT,
        MULTI_AUTHORITY_CHANGE_IMPACT,
        PRIORITY_FEE_SPIKE_IMPACT,
    ]
    .iter()
    .map(|&i| u32::from(i))
    .sum();
    let expected_capped = u8::try_from(uncapped.min(u32::from(MAX_RISK_SCORE)))
        .expect("score fits in u8");

    assert_report(
        &report,
        expected_capped,
        RiskSeverity::CriticalBlock,
        &[
            RULE_SET_AUTHORITY_UNAUTHORIZED,
            RULE_UNLIMITED_TOKEN_APPROVE,
            RULE_FULL_SOL_DRAIN,
            RULE_UNKNOWN_PROGRAM_CPI,
            RULE_CLOSE_ACCOUNT_SWEEP,
            RULE_MULTI_AUTHORITY_CHANGE,
            RULE_PRIORITY_FEE_SPIKE,
        ],
    );
    assert_eq!(report.score, MAX_RISK_SCORE);
    assert_eq!(report.findings.len(), 7);
}

#[test]
fn repeated_set_authority_targets_are_scored_once() {
    let mut snapshot = benign_snapshot();
    snapshot
        .instructions
        .push(set_authority(AuthorityType::MintTokens, ATTACKER));
    snapshot
        .instructions
        .push(set_authority(AuthorityType::FreezeAccount, OTHER_ATTACKER));
    snapshot
        .instructions
        .push(set_authority(AuthorityType::AccountOwner, ATTACKER));

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        100,
        RiskSeverity::CriticalBlock,
        &[RULE_SET_AUTHORITY_UNAUTHORIZED, RULE_MULTI_AUTHORITY_CHANGE],
    );
    assert!(report.findings[0].reason.contains(ATTACKER));
    assert!(report.findings[0].reason.contains(OTHER_ATTACKER));
    assert!(report.findings[1].reason.contains(ATTACKER));
    assert!(report.findings[1].reason.contains(OTHER_ATTACKER));
}

#[test]
fn unlimited_approve_to_unverified_spender_triggers_critical_block() {
    let mut snapshot = benign_snapshot();
    snapshot
        .instructions
        .push(approve("Approve", u64::MAX, ATTACKER));

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        65,
        RiskSeverity::CriticalBlock,
        &[RULE_UNLIMITED_TOKEN_APPROVE],
    );
    assert_eq!(
        report.findings[0].score_impact,
        UNLIMITED_TOKEN_APPROVE_IMPACT
    );
    assert!(report.findings[0].reason.contains(ATTACKER));
}

#[test]
fn approve_checked_at_unlimited_threshold_triggers() {
    let mut snapshot = benign_snapshot();
    snapshot.instructions.push(approve(
        "ApproveChecked",
        UNLIMITED_APPROVAL_THRESHOLD,
        ATTACKER,
    ));

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        65,
        RiskSeverity::CriticalBlock,
        &[RULE_UNLIMITED_TOKEN_APPROVE],
    );
}

#[test]
fn approval_below_unlimited_threshold_is_safe() {
    let mut snapshot = benign_snapshot();
    snapshot.instructions.push(approve(
        "Approve",
        UNLIMITED_APPROVAL_THRESHOLD - 1,
        ATTACKER,
    ));
    snapshot
        .instructions
        .push(approve("ApproveChecked", 0, OTHER_ATTACKER));

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(&report, 0, RiskSeverity::Safe, &[]);
}

#[test]
fn unlimited_approval_to_allowlisted_or_signer_spender_is_safe() {
    let mut snapshot = benign_snapshot();
    snapshot
        .instructions
        .push(approve("Approve", u64::MAX, VERIFIED));
    snapshot
        .instructions
        .push(approve("ApproveChecked", u64::MAX, SIGNER));

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(&report, 0, RiskSeverity::Safe, &[]);
}

#[test]
fn repeated_unlimited_approvals_are_scored_once() {
    let mut snapshot = benign_snapshot();
    snapshot
        .instructions
        .push(approve("Approve", u64::MAX, ATTACKER));
    snapshot.instructions.push(approve(
        "ApproveChecked",
        UNLIMITED_APPROVAL_THRESHOLD,
        OTHER_ATTACKER,
    ));

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        100,
        RiskSeverity::CriticalBlock,
        &[RULE_UNLIMITED_TOKEN_APPROVE, RULE_MULTI_AUTHORITY_CHANGE],
    );
    assert!(report.findings[0].reason.contains(ATTACKER));
    assert!(report.findings[0].reason.contains(OTHER_ATTACKER));
    assert!(report.findings[1].reason.contains(ATTACKER));
    assert!(report.findings[1].reason.contains(OTHER_ATTACKER));
}

#[test]
fn full_sol_drain_triggers_when_drop_is_greater_than_90_percent() {
    let snapshot = SimulationSnapshot {
        pre_sol_lamports: 1_000_000,
        post_sol_lamports: 90_000,
        ..benign_snapshot()
    };

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        70,
        RiskSeverity::CriticalBlock,
        &[RULE_FULL_SOL_DRAIN],
    );
    assert_eq!(report.findings[0].score_impact, FULL_SOL_DRAIN_IMPACT);
    assert!(report.findings[0].reason.contains("10000"));
}

#[test]
fn drop_one_lamport_beyond_exactly_90_percent_triggers() {
    let snapshot = SimulationSnapshot {
        pre_sol_lamports: 1_000_000,
        post_sol_lamports: 99_999,
        ..benign_snapshot()
    };

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        70,
        RiskSeverity::CriticalBlock,
        &[RULE_FULL_SOL_DRAIN],
    );
}

#[test]
fn exactly_90_percent_drop_does_not_trigger_full_sol_drain() {
    let snapshot = SimulationSnapshot {
        pre_sol_lamports: 1_000_000,
        post_sol_lamports: 100_000,
        ..benign_snapshot()
    };

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(&report, 0, RiskSeverity::Safe, &[]);
}

#[test]
fn incoming_asset_swap_suppresses_full_sol_drain() {
    let snapshot = SimulationSnapshot {
        pre_sol_lamports: 1_000_000,
        post_sol_lamports: 0,
        has_incoming_asset_swap: true,
        ..benign_snapshot()
    };

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(&report, 0, RiskSeverity::Safe, &[]);
}

#[test]
fn zero_pre_balance_and_incoming_sol_do_not_trigger_full_sol_drain() {
    let zero_balance = SimulationSnapshot {
        pre_sol_lamports: 0,
        post_sol_lamports: 0,
        ..benign_snapshot()
    };
    let incoming_sol = SimulationSnapshot {
        pre_sol_lamports: 100,
        post_sol_lamports: 101,
        ..benign_snapshot()
    };
    let large_incoming_sol = SimulationSnapshot {
        pre_sol_lamports: 100,
        post_sol_lamports: 1_000_000,
        ..benign_snapshot()
    };

    for snapshot in [zero_balance, incoming_sol, large_incoming_sol] {
        let report = evaluate_risk(&snapshot, ALLOWLIST);
        assert_report(&report, 0, RiskSeverity::Safe, &[]);
    }
}

#[test]
fn full_sol_drain_handles_u64_max_balances_without_overflow() {
    let snapshot = SimulationSnapshot {
        pre_sol_lamports: u64::MAX,
        post_sol_lamports: 0,
        ..benign_snapshot()
    };

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        70,
        RiskSeverity::CriticalBlock,
        &[RULE_FULL_SOL_DRAIN],
    );
}

#[test]
fn unknown_program_cpi_triggers_caution() {
    let mut snapshot = benign_snapshot();
    snapshot.cpi_calls.push(CpiCall {
        program_id: ATTACKER.to_owned(),
    });

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        35,
        RiskSeverity::Caution,
        &[RULE_UNKNOWN_PROGRAM_CPI],
    );
    assert_eq!(report.findings[0].score_impact, UNKNOWN_PROGRAM_CPI_IMPACT);
    assert!(report.findings[0].reason.contains(ATTACKER));
}

#[test]
fn allowlisted_program_cpi_is_safe() {
    let mut snapshot = benign_snapshot();
    snapshot.cpi_calls.push(CpiCall {
        program_id: VERIFIED.to_owned(),
    });
    snapshot.cpi_calls.push(CpiCall {
        program_id: VERIFIED.to_owned(),
    });

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(&report, 0, RiskSeverity::Safe, &[]);
}

#[test]
fn repeated_unknown_cpi_calls_produce_one_finding_and_unique_evidence() {
    let mut snapshot = benign_snapshot();
    for program_id in [ATTACKER, ATTACKER, OTHER_ATTACKER] {
        snapshot.cpi_calls.push(CpiCall {
            program_id: program_id.to_owned(),
        });
    }

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        35,
        RiskSeverity::Caution,
        &[RULE_UNKNOWN_PROGRAM_CPI],
    );
    assert_eq!(report.findings[0].reason.matches(ATTACKER).count(), 1);
    assert!(report.findings[0].reason.contains(OTHER_ATTACKER));
}

#[test]
fn two_closed_accounts_to_third_party_trigger_sweep_warning() {
    let mut snapshot = benign_snapshot();
    snapshot
        .closed_token_accounts
        .push(closed_account(ATTACKER, 2_039_280));
    snapshot
        .closed_token_accounts
        .push(closed_account(ATTACKER, 2_039_280));

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        40,
        RiskSeverity::Caution,
        &[RULE_CLOSE_ACCOUNT_SWEEP],
    );
    assert_eq!(report.findings[0].score_impact, CLOSE_ACCOUNT_SWEEP_IMPACT);
    assert!(report.findings[0].reason.contains("4078560"));
}

#[test]
fn single_closed_account_to_third_party_does_not_trigger() {
    let mut snapshot = benign_snapshot();
    snapshot
        .closed_token_accounts
        .push(closed_account(ATTACKER, 2_039_280));

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(&report, 0, RiskSeverity::Safe, &[]);
}

#[test]
fn two_closed_accounts_to_signer_do_not_trigger() {
    let mut snapshot = benign_snapshot();
    snapshot
        .closed_token_accounts
        .push(closed_account(SIGNER, 2_039_280));
    snapshot
        .closed_token_accounts
        .push(closed_account(SIGNER, 2_039_280));

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(&report, 0, RiskSeverity::Safe, &[]);
}

#[test]
fn mixed_closed_account_destinations_trigger_when_at_least_two_accounts_close() {
    let mut snapshot = benign_snapshot();
    snapshot
        .closed_token_accounts
        .push(closed_account(SIGNER, 2_039_280));
    snapshot
        .closed_token_accounts
        .push(closed_account(ATTACKER, 2_039_280));

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        40,
        RiskSeverity::Caution,
        &[RULE_CLOSE_ACCOUNT_SWEEP],
    );
    assert!(report.findings[0].reason.contains("2 token accounts were closed"));
    assert!(report.findings[0].reason.contains("2039280 rent lamports"));
}

#[test]
fn all_five_rules_combine_and_cap_score_at_100() {
    let mut snapshot = SimulationSnapshot {
        pre_sol_lamports: 1_000_000,
        post_sol_lamports: 0,
        ..benign_snapshot()
    };
    snapshot
        .instructions
        .push(set_authority(AuthorityType::MintTokens, ATTACKER));
    snapshot
        .instructions
        .push(approve("ApproveChecked", u64::MAX, ATTACKER));
    snapshot.cpi_calls.push(CpiCall {
        program_id: ATTACKER.to_owned(),
    });
    snapshot
        .closed_token_accounts
        .push(closed_account(ATTACKER, 2_039_280));
    snapshot
        .closed_token_accounts
        .push(closed_account(OTHER_ATTACKER, 2_039_280));

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        100,
        RiskSeverity::CriticalBlock,
        &[
            RULE_SET_AUTHORITY_UNAUTHORIZED,
            RULE_UNLIMITED_TOKEN_APPROVE,
            RULE_FULL_SOL_DRAIN,
            RULE_UNKNOWN_PROGRAM_CPI,
            RULE_CLOSE_ACCOUNT_SWEEP,
            RULE_MULTI_AUTHORITY_CHANGE,
        ],
    );
    assert_eq!(report.findings.len(), 6);
    assert_eq!(report.score, MAX_RISK_SCORE);
}

#[test]
fn capping_occurs_before_severity_mapping() {
    let mut snapshot = benign_snapshot();
    snapshot
        .instructions
        .push(set_authority(AuthorityType::MintTokens, ATTACKER));
    snapshot
        .instructions
        .push(approve("Approve", u64::MAX, ATTACKER));

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        100,
        RiskSeverity::CriticalBlock,
        &[
            RULE_SET_AUTHORITY_UNAUTHORIZED,
            RULE_UNLIMITED_TOKEN_APPROVE,
            RULE_MULTI_AUTHORITY_CHANGE,
        ],
    );
}

#[test]
fn incomplete_decoded_instructions_are_skipped_without_panicking() {
    let snapshot = SimulationSnapshot {
        signer_pubkey: String::new(),
        instructions: vec![
            instruction("SetAuthority"),
            InstructionSummary {
                authority_type: Some(AuthorityType::AccountOwner),
                authority_target: None,
                ..instruction("SetAuthority")
            },
            InstructionSummary {
                authority_type: None,
                authority_target: Some(ATTACKER.to_owned()),
                ..instruction("SetAuthority")
            },
            InstructionSummary {
                delegate_amount: Some(u64::MAX),
                spender: None,
                ..instruction("Approve")
            },
            InstructionSummary {
                delegate_amount: None,
                spender: Some(ATTACKER.to_owned()),
                ..instruction("ApproveChecked")
            },
            instruction("UnknownInstruction"),
        ],
        ..SimulationSnapshot::default()
    };

    let report = evaluate_risk(&snapshot, &[]);

    assert_report(&report, 0, RiskSeverity::Safe, &[]);
}

#[test]
fn telemetry_reports_snapshot_balances_and_signed_delta() {
    let cases = [
        (1_000_000_000_u64, 999_995_000_u64, -5_000_i128),
        (1_000_000_000, 1_500_000_000, 500_000_000),
        (42, 42, 0),
    ];

    for (pre, post, expected_delta) in cases {
        let snapshot = SimulationSnapshot {
            pre_sol_lamports: pre,
            post_sol_lamports: post,
            ..benign_snapshot()
        };

        let report = evaluate_risk(&snapshot, ALLOWLIST);

        let telemetry = report.telemetry.as_ref().expect("telemetry is populated");
        assert_eq!(telemetry.pre_sol_lamports, pre);
        assert_eq!(telemetry.post_sol_lamports, post);
        assert_eq!(telemetry.sol_delta_lamports, expected_delta);
    }
}

#[test]
fn telemetry_deduplicates_cpi_programs_and_counts_instructions() {
    let mut snapshot = benign_snapshot();
    snapshot.instructions.push(instruction("Transfer"));
    snapshot.instructions.push(instruction("Transfer"));
    snapshot.cpi_calls.push(CpiCall {
        program_id: VERIFIED.to_owned(),
    });
    snapshot.cpi_calls.push(CpiCall {
        program_id: VERIFIED.to_owned(),
    });
    snapshot.cpi_calls.push(CpiCall {
        program_id: ATTACKER.to_owned(),
    });

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    let telemetry = report.telemetry.as_ref().expect("telemetry is populated");
    assert_eq!(telemetry.instruction_count, 2);
    assert_eq!(
        telemetry.cpi_programs,
        vec![VERIFIED.to_owned(), ATTACKER.to_owned()]
    );
    // Telemetry is additive and does not alter scoring.
    assert_report(
        &report,
        35,
        RiskSeverity::Caution,
        &[RULE_UNKNOWN_PROGRAM_CPI],
    );
}

#[test]
fn telemetry_handles_u64_extreme_balances_without_overflow() {
    let drained = SimulationSnapshot {
        pre_sol_lamports: u64::MAX,
        post_sol_lamports: 0,
        ..benign_snapshot()
    };
    let report = evaluate_risk(&drained, ALLOWLIST);
    let telemetry = report.telemetry.as_ref().expect("telemetry is populated");
    assert_eq!(telemetry.sol_delta_lamports, -i128::from(u64::MAX));

    let funded = SimulationSnapshot {
        pre_sol_lamports: 0,
        post_sol_lamports: u64::MAX,
        ..benign_snapshot()
    };
    let report = evaluate_risk(&funded, ALLOWLIST);
    let telemetry = report.telemetry.as_ref().expect("telemetry is populated");
    assert_eq!(telemetry.sol_delta_lamports, i128::from(u64::MAX));
    assert_eq!(telemetry.instruction_count, 0);
    assert!(telemetry.cpi_programs.is_empty());
}

#[test]
fn token_2022_sensitive_actions_trigger_caution_and_deduplicate() {
    let mut snapshot = benign_snapshot();
    snapshot.instructions.push(InstructionSummary {
        program_id: TOKEN_2022_PROGRAM_ID.to_owned(),
        ..approve("Approve", 100, ATTACKER)
    });
    snapshot.instructions.push(InstructionSummary {
        program_id: TOKEN_2022_PROGRAM_ID.to_owned(),
        ..approve("ApproveChecked", 50, OTHER_ATTACKER)
    });
    snapshot.instructions.push(InstructionSummary {
        program_id: TOKEN_2022_PROGRAM_ID.to_owned(),
        instruction_name: "CloseAccount".to_owned(),
        destination: Some(ATTACKER.to_owned()),
        ..InstructionSummary::default()
    });
    snapshot.instructions.push(InstructionSummary {
        program_id: TOKEN_2022_PROGRAM_ID.to_owned(),
        instruction_name: "CloseAccount".to_owned(),
        destination: Some(OTHER_ATTACKER.to_owned()),
        ..InstructionSummary::default()
    });

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        25,
        RiskSeverity::Caution,
        &[RULE_TOKEN_2022_SENSITIVE_ACTION],
    );
    assert_eq!(
        report.findings[0].score_impact,
        TOKEN_2022_SENSITIVE_ACTION_IMPACT
    );
    assert!(
        report.findings[0].reason.contains("transfer hooks"),
        "reason must document Token-2022 transfer-hook risk: {}",
        report.findings[0].reason
    );
    assert!(
        report.findings[0].reason.contains("permanent delegates"),
        "reason must document Token-2022 permanent-delegate risk: {}",
        report.findings[0].reason
    );
    assert!(report.findings[0].reason.contains(ATTACKER));
    assert!(report.findings[0].reason.contains(OTHER_ATTACKER));
}

#[test]
fn token_2022_set_authority_combines_with_legacy_rules_and_caps_at_100() {
    let mut snapshot = benign_snapshot();
    snapshot.instructions.push(InstructionSummary {
        program_id: TOKEN_2022_PROGRAM_ID.to_owned(),
        ..set_authority(AuthorityType::MintTokens, ATTACKER)
    });
    snapshot.instructions.push(InstructionSummary {
        program_id: TOKEN_2022_PROGRAM_ID.to_owned(),
        ..approve("ApproveChecked", u64::MAX, OTHER_ATTACKER)
    });

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(
        &report,
        100,
        RiskSeverity::CriticalBlock,
        &[
            RULE_SET_AUTHORITY_UNAUTHORIZED,
            RULE_UNLIMITED_TOKEN_APPROVE,
            RULE_MULTI_AUTHORITY_CHANGE,
            RULE_TOKEN_2022_SENSITIVE_ACTION,
        ],
    );
}

#[test]
fn token_2022_allowlisted_or_incomplete_actions_are_safe() {
    let mut snapshot = benign_snapshot();
    snapshot.instructions.push(InstructionSummary {
        program_id: TOKEN_2022_PROGRAM_ID.to_owned(),
        ..approve("Approve", 100, VERIFIED)
    });
    snapshot.instructions.push(InstructionSummary {
        program_id: TOKEN_2022_PROGRAM_ID.to_owned(),
        ..approve("ApproveChecked", 100, SIGNER)
    });
    snapshot.instructions.push(InstructionSummary {
        program_id: TOKEN_2022_PROGRAM_ID.to_owned(),
        ..set_authority(AuthorityType::MintTokens, VERIFIED)
    });
    snapshot.instructions.push(InstructionSummary {
        program_id: TOKEN_2022_PROGRAM_ID.to_owned(),
        instruction_name: "CloseAccount".to_owned(),
        destination: Some(VERIFIED.to_owned()),
        ..InstructionSummary::default()
    });
    // Legacy SPL Token actions are not flagged by the Token-2022 rule.
    snapshot.instructions.push(InstructionSummary {
        program_id: TOKEN_PROGRAM_ID.to_owned(),
        instruction_name: "CloseAccount".to_owned(),
        destination: Some(ATTACKER.to_owned()),
        ..InstructionSummary::default()
    });
    // Incomplete Token-2022 instructions are skipped rather than guessed.
    snapshot.instructions.push(InstructionSummary {
        program_id: TOKEN_2022_PROGRAM_ID.to_owned(),
        ..instruction("Approve")
    });
    snapshot.instructions.push(InstructionSummary {
        program_id: TOKEN_2022_PROGRAM_ID.to_owned(),
        ..instruction("SetAuthority")
    });
    snapshot.instructions.push(InstructionSummary {
        program_id: TOKEN_2022_PROGRAM_ID.to_owned(),
        ..instruction("CloseAccount")
    });

    let report = evaluate_risk(&snapshot, ALLOWLIST);

    assert_report(&report, 0, RiskSeverity::Safe, &[]);
}
