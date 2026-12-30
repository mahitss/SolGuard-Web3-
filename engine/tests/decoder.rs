use std::collections::BTreeMap;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use solguard_engine::{
    AuthorityType, DecodeError, MAX_BASE64_INPUT_LEN, RULE_TOKEN_2022_SENSITIVE_ACTION,
    RiskSeverity, TOKEN_2022_PROGRAM_ID, UNLIMITED_APPROVAL_THRESHOLD, decode_base64_transaction,
    decode_base64_transaction_with_lookups, decode_transaction_bytes, encode_pubkey,
    evaluate_risk, extract_lookup_table_keys, parse_lookup_table_account,
};

const TOKEN_PROGRAM_BYTES: [u8; 32] = [
    0x06, 0xdd, 0xf6, 0xe1, 0xd7, 0x65, 0xa1, 0x93, 0xd9, 0xcb, 0xe1, 0x46, 0xce, 0xeb, 0x79, 0xac,
    0x1c, 0xb4, 0x85, 0xed, 0x5f, 0x5b, 0x37, 0x91, 0x3a, 0x8c, 0xf5, 0x85, 0x7e, 0xff, 0x00, 0xa9,
];

const TOKEN_2022_PROGRAM_BYTES: [u8; 32] = [
    0x06, 0xdd, 0xf6, 0xe1, 0xee, 0x75, 0x8f, 0xde, 0x18, 0x42, 0x5d, 0xbc, 0xe4, 0x6c, 0xcd, 0xda,
    0xb6, 0x1a, 0xfc, 0x4d, 0x83, 0xb9, 0x0d, 0x27, 0xfe, 0xbd, 0xf9, 0x28, 0xd8, 0xa1, 0x8b, 0xfc,
];

struct Ix {
    program: u8,
    accounts: Vec<u8>,
    data: Vec<u8>,
}

fn key(seed: u8) -> [u8; 32] {
    let mut bytes = [0u8; 32];
    for (index, slot) in bytes.iter_mut().enumerate() {
        *slot = seed.wrapping_add((index as u8).wrapping_mul(7));
    }
    bytes
}

fn push_compact_u16(out: &mut Vec<u8>, mut value: u16) {
    loop {
        let mut byte = (value & 0x7f) as u8;
        value >>= 7;
        if value != 0 {
            byte |= 0x80;
        }
        out.push(byte);
        if value == 0 {
            break;
        }
    }
}

fn wire_transaction(
    keys: &[[u8; 32]],
    required_signatures: u8,
    readonly_signed: u8,
    readonly_unsigned: u8,
    instructions: &[Ix],
) -> Vec<u8> {
    let mut out = Vec::new();
    push_compact_u16(&mut out, u16::from(required_signatures));
    for _ in 0..required_signatures {
        out.extend_from_slice(&[0u8; 64]);
    }
    out.push(required_signatures);
    out.push(readonly_signed);
    out.push(readonly_unsigned);
    push_compact_u16(
        &mut out,
        u16::try_from(keys.len()).expect("account key count fits in u16"),
    );
    for account_key in keys {
        out.extend_from_slice(account_key);
    }
    out.extend_from_slice(&[0u8; 32]);
    push_compact_u16(
        &mut out,
        u16::try_from(instructions.len()).expect("instruction count fits in u16"),
    );
    for instruction in instructions {
        out.push(instruction.program);
        push_compact_u16(
            &mut out,
            u16::try_from(instruction.accounts.len()).expect("account count fits in u16"),
        );
        out.extend_from_slice(&instruction.accounts);
        push_compact_u16(
            &mut out,
            u16::try_from(instruction.data.len()).expect("data length fits in u16"),
        );
        out.extend_from_slice(&instruction.data);
    }
    out
}

fn encoded_transaction(
    keys: &[[u8; 32]],
    required_signatures: u8,
    readonly_signed: u8,
    readonly_unsigned: u8,
    instructions: &[Ix],
) -> String {
    STANDARD.encode(wire_transaction(
        keys,
        required_signatures,
        readonly_signed,
        readonly_unsigned,
        instructions,
    ))
}

fn assert_decode_error(tx_base64: &str, expected_code: &str) -> DecodeError {
    let error = decode_base64_transaction(tx_base64).expect_err("transaction must be rejected");
    assert_eq!(error.code(), expected_code);
    assert!(!error.message().is_empty());
    assert!(!error.to_string().is_empty());
    error
}

#[test]
fn pubkey_encoding_matches_known_solana_addresses() {
    assert_eq!(encode_pubkey(&[0u8; 32]), "11111111111111111111111111111111");
    assert_eq!(
        encode_pubkey(&TOKEN_PROGRAM_BYTES),
        "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
    );
}

#[test]
fn empty_instruction_legacy_transaction_is_safe() {
    let signer = key(1);
    let encoded = encoded_transaction(&[signer], 1, 0, 0, &[]);

    let snapshot = decode_base64_transaction(&encoded).expect("decode empty legacy transaction");
    assert_eq!(snapshot.signer_pubkey, encode_pubkey(&signer));
    assert_eq!(snapshot.pre_sol_lamports, 0);
    assert_eq!(snapshot.post_sol_lamports, 0);
    assert!(!snapshot.has_incoming_asset_swap);
    assert!(snapshot.instructions.is_empty());
    assert!(snapshot.cpi_calls.is_empty());
    assert!(snapshot.closed_token_accounts.is_empty());

    let report = evaluate_risk(&snapshot, &[]);
    assert_eq!(report.score, 0);
    assert_eq!(report.severity, RiskSeverity::Safe);
    assert!(report.findings.is_empty());
}

#[test]
fn benign_spl_transfer_legacy_transaction_is_safe() {
    let signer = key(1);
    let source = key(2);
    let destination = key(3);
    let keys = [signer, source, destination, TOKEN_PROGRAM_BYTES];
    let mut data = vec![3u8];
    data.extend_from_slice(&5_000u64.to_le_bytes());
    let instructions = [Ix {
        program: 3,
        accounts: vec![1, 2, 0],
        data,
    }];

    let snapshot = decode_base64_transaction(&encoded_transaction(&keys, 1, 0, 1, &instructions))
        .expect("decode benign transfer");
    assert_eq!(snapshot.signer_pubkey, encode_pubkey(&signer));
    assert_eq!(snapshot.instructions.len(), 1);
    assert_eq!(
        snapshot.instructions[0].program_id,
        "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
    );
    assert_eq!(snapshot.instructions[0].instruction_name, "Transfer");
    assert_eq!(
        snapshot.instructions[0].destination.as_deref(),
        Some(encode_pubkey(&destination).as_str())
    );
    assert!(snapshot.closed_token_accounts.is_empty());

    let report = evaluate_risk(&snapshot, &[]);
    assert_eq!(report.score, 0);
    assert_eq!(report.severity, RiskSeverity::Safe);
    assert!(report.findings.is_empty());
}

#[test]
fn spl_set_authority_to_attacker_is_critical_block() {
    let signer = key(1);
    let token_account = key(2);
    let attacker = key(3);
    let keys = [signer, token_account, attacker, TOKEN_PROGRAM_BYTES];
    let mut data = vec![6u8, 0u8];
    data.extend_from_slice(&1u32.to_le_bytes());
    data.extend_from_slice(&attacker);
    let instructions = [Ix {
        program: 3,
        accounts: vec![1, 0, 2],
        data,
    }];

    let snapshot = decode_base64_transaction(&encoded_transaction(&keys, 1, 0, 2, &instructions))
        .expect("decode SetAuthority");
    assert_eq!(snapshot.instructions.len(), 1);
    assert_eq!(snapshot.instructions[0].instruction_name, "SetAuthority");
    assert_eq!(
        snapshot.instructions[0].authority_type,
        Some(AuthorityType::MintTokens)
    );
    assert_eq!(
        snapshot.instructions[0].authority_target.as_deref(),
        Some(encode_pubkey(&attacker).as_str())
    );

    let report = evaluate_risk(&snapshot, &[]);
    assert_eq!(report.score, 80);
    assert_eq!(report.severity, RiskSeverity::CriticalBlock);
    assert_eq!(report.findings.len(), 1);
    assert_eq!(report.findings[0].rule_id, "SET_AUTHORITY_UNAUTHORIZED");
    assert_eq!(report.findings[0].score_impact, 80);

    let attacker_pubkey = encode_pubkey(&attacker);
    let allowlisted_report = evaluate_risk(&snapshot, &[attacker_pubkey.as_str()]);
    assert_eq!(allowlisted_report.score, 0);
    assert_eq!(allowlisted_report.severity, RiskSeverity::Safe);
    assert!(allowlisted_report.findings.is_empty());
}

#[test]
fn spl_approve_near_u64_max_is_critical_block() {
    let signer = key(1);
    let token_account = key(2);
    let attacker = key(3);
    let keys = [signer, token_account, attacker, TOKEN_PROGRAM_BYTES];
    let mut data = vec![4u8];
    data.extend_from_slice(&u64::MAX.to_le_bytes());
    let instructions = [Ix {
        program: 3,
        accounts: vec![1, 2, 0],
        data,
    }];

    let snapshot = decode_base64_transaction(&encoded_transaction(&keys, 1, 0, 2, &instructions))
        .expect("decode Approve");
    assert_eq!(snapshot.instructions.len(), 1);
    assert_eq!(snapshot.instructions[0].instruction_name, "Approve");
    assert_eq!(snapshot.instructions[0].delegate_amount, Some(u64::MAX));
    assert_eq!(
        snapshot.instructions[0].spender.as_deref(),
        Some(encode_pubkey(&attacker).as_str())
    );

    let report = evaluate_risk(&snapshot, &[]);
    assert_eq!(report.score, 65);
    assert_eq!(report.severity, RiskSeverity::CriticalBlock);
    assert_eq!(report.findings.len(), 1);
    assert_eq!(report.findings[0].rule_id, "UNLIMITED_TOKEN_APPROVE");
    assert_eq!(report.findings[0].score_impact, 65);
}

#[test]
fn spl_approve_checked_maps_spender_and_threshold_amount() {
    let signer = key(1);
    let source = key(2);
    let mint = key(3);
    let attacker = key(4);
    let keys = [signer, source, mint, attacker, TOKEN_PROGRAM_BYTES];
    let mut data = vec![13u8];
    data.extend_from_slice(&UNLIMITED_APPROVAL_THRESHOLD.to_le_bytes());
    data.push(6);
    let instructions = [Ix {
        program: 4,
        accounts: vec![1, 2, 3, 0],
        data,
    }];

    let snapshot = decode_base64_transaction(&encoded_transaction(&keys, 1, 0, 3, &instructions))
        .expect("decode ApproveChecked");
    assert_eq!(snapshot.instructions.len(), 1);
    assert_eq!(snapshot.instructions[0].instruction_name, "ApproveChecked");
    assert_eq!(
        snapshot.instructions[0].delegate_amount,
        Some(UNLIMITED_APPROVAL_THRESHOLD)
    );
    assert_eq!(
        snapshot.instructions[0].spender.as_deref(),
        Some(encode_pubkey(&attacker).as_str())
    );

    let report = evaluate_risk(&snapshot, &[]);
    assert_eq!(report.score, 65);
    assert_eq!(report.severity, RiskSeverity::CriticalBlock);
    assert_eq!(report.findings[0].rule_id, "UNLIMITED_TOKEN_APPROVE");
}

#[test]
fn two_close_accounts_to_third_party_trigger_caution_sweep() {
    let signer = key(1);
    let token_account_a = key(2);
    let token_account_b = key(3);
    let attacker = key(4);
    let keys = [
        signer,
        token_account_a,
        token_account_b,
        attacker,
        TOKEN_PROGRAM_BYTES,
    ];
    let instructions = [
        Ix {
            program: 4,
            accounts: vec![1, 3, 0],
            data: vec![9],
        },
        Ix {
            program: 4,
            accounts: vec![2, 3, 0],
            data: vec![9],
        },
    ];

    let snapshot = decode_base64_transaction(&encoded_transaction(&keys, 1, 0, 1, &instructions))
        .expect("decode CloseAccount sweep");
    assert_eq!(snapshot.instructions.len(), 2);
    assert!(snapshot.instructions.iter().all(|instruction| {
        instruction.instruction_name == "CloseAccount"
            && instruction.destination.as_deref() == Some(encode_pubkey(&attacker).as_str())
    }));
    assert_eq!(snapshot.closed_token_accounts.len(), 2);
    assert!(snapshot.closed_token_accounts.iter().all(|closed| {
        closed.destination == encode_pubkey(&attacker) && closed.rent_lamports == 0
    }));

    let report = evaluate_risk(&snapshot, &[]);
    assert_eq!(report.score, 40);
    assert_eq!(report.severity, RiskSeverity::Caution);
    assert_eq!(report.findings.len(), 1);
    assert_eq!(report.findings[0].rule_id, "CLOSE_ACCOUNT_SWEEP");
    assert_eq!(report.findings[0].score_impact, 40);
}

#[test]
fn invalid_base64_is_rejected_with_structured_error() {
    assert_decode_error("not valid base64 %%%", "invalid_base64");
    assert_decode_error("", "invalid_base64");
}

#[test]
fn truncated_header_is_rejected_with_structured_error() {
    let mut bytes = vec![1u8];
    bytes.extend_from_slice(&[0u8; 64]);
    bytes.extend_from_slice(&[1, 0]);
    assert_decode_error(&STANDARD.encode(bytes), "transaction_truncated");
}

#[test]
fn truncated_transaction_before_blockhash_is_rejected() {
    let signer = key(1);
    let mut bytes = wire_transaction(&[signer], 1, 0, 0, &[]);
    bytes.truncate(bytes.len() - 10);
    assert_decode_error(&STANDARD.encode(bytes), "transaction_truncated");
}

#[test]
fn compact_u16_overflow_is_rejected_without_panicking() {
    assert_decode_error(&STANDARD.encode([0xffu8, 0xff, 0xff]), "invalid_compact_u16");
}

#[test]
fn compact_u16_overflow_in_message_is_rejected() {
    let mut bytes = vec![1u8];
    bytes.extend_from_slice(&[0u8; 64]);
    bytes.extend_from_slice(&[1, 0, 0]);
    bytes.extend_from_slice(&[0xff, 0xff, 0xff]);
    assert_decode_error(&STANDARD.encode(bytes), "invalid_compact_u16");
}

#[test]
fn unsupported_versioned_messages_are_rejected() {
    for (version_byte, version) in [(0x81u8, 1u8), (0x82, 2), (0xff, 127)] {
        let mut bytes = vec![1u8];
        bytes.extend_from_slice(&[0u8; 64]);
        bytes.push(version_byte);
        let error = assert_decode_error(&STANDARD.encode(bytes), "unsupported_version");
        assert!(error.message().to_lowercase().contains("versioned"));
        assert!(error.message().contains(&format!("v{version}")));
    }
}

#[test]
fn v0_prefix_without_header_is_truncated() {
    let mut bytes = vec![1u8];
    bytes.extend_from_slice(&[0u8; 64]);
    bytes.push(0x80);
    assert_decode_error(&STANDARD.encode(bytes), "transaction_truncated");
}

#[test]
fn out_of_bounds_account_index_is_rejected() {
    let signer = key(1);
    let keys = [signer, TOKEN_PROGRAM_BYTES];
    let instructions = [Ix {
        program: 1,
        accounts: vec![5],
        data: vec![9],
    }];

    assert_decode_error(
        &encoded_transaction(&keys, 1, 0, 1, &instructions),
        "invalid_account_index",
    );
}

#[test]
fn out_of_bounds_program_index_is_rejected() {
    let signer = key(1);
    let keys = [signer, TOKEN_PROGRAM_BYTES];
    let instructions = [Ix {
        program: 7,
        accounts: Vec::new(),
        data: Vec::new(),
    }];

    assert_decode_error(
        &encoded_transaction(&keys, 1, 0, 1, &instructions),
        "invalid_program_index",
    );
}

#[test]
fn truncated_spl_instruction_data_is_rejected() {
    let signer = key(1);
    let token_account = key(2);
    let attacker = key(3);
    let keys = [signer, token_account, attacker, TOKEN_PROGRAM_BYTES];
    let instructions = [Ix {
        program: 3,
        accounts: vec![1, 0, 2],
        data: vec![6, 0],
    }];
    assert_decode_error(
        &encoded_transaction(&keys, 1, 0, 2, &instructions),
        "invalid_instruction_data",
    );

    let instructions = [Ix {
        program: 3,
        accounts: vec![1, 2, 0],
        data: vec![4, 1, 2],
    }];
    assert_decode_error(
        &encoded_transaction(&keys, 1, 0, 2, &instructions),
        "invalid_instruction_data",
    );
}

#[test]
fn missing_instruction_account_is_rejected() {
    let signer = key(1);
    let token_account = key(2);
    let keys = [signer, token_account, TOKEN_PROGRAM_BYTES];
    let instructions = [Ix {
        program: 2,
        accounts: vec![1],
        data: vec![9],
    }];
    assert_decode_error(
        &encoded_transaction(&keys, 1, 0, 1, &instructions),
        "invalid_account_index",
    );
}

#[test]
fn trailing_bytes_are_rejected() {
    let signer = key(1);
    let mut bytes = wire_transaction(&[signer], 1, 0, 0, &[]);
    bytes.push(0);
    assert_decode_error(&STANDARD.encode(bytes), "trailing_bytes");
}

#[test]
fn signature_count_mismatch_is_rejected() {
    let signer = key(1);
    let mut bytes = wire_transaction(&[signer], 1, 0, 0, &[]);
    bytes[65] = 2;
    assert_decode_error(&STANDARD.encode(bytes), "invalid_header");
}

#[test]
fn oversized_base64_input_is_rejected_before_decoding() {
    let oversized = "A".repeat(MAX_BASE64_INPUT_LEN + 1);
    let error = assert_decode_error(&oversized, "input_too_large");
    assert!(error.message().contains(&MAX_BASE64_INPUT_LEN.to_string()));
}

struct LookupTable {
    key: [u8; 32],
    writable_indexes: Vec<u8>,
    readonly_indexes: Vec<u8>,
}

fn wire_v0_transaction(
    keys: &[[u8; 32]],
    required_signatures: u8,
    readonly_signed: u8,
    readonly_unsigned: u8,
    instructions: &[Ix],
    lookups: &[LookupTable],
) -> Vec<u8> {
    let mut out = Vec::new();
    push_compact_u16(&mut out, u16::from(required_signatures));
    for _ in 0..required_signatures {
        out.extend_from_slice(&[0u8; 64]);
    }
    out.push(0x80);
    out.push(required_signatures);
    out.push(readonly_signed);
    out.push(readonly_unsigned);
    push_compact_u16(
        &mut out,
        u16::try_from(keys.len()).expect("account key count fits in u16"),
    );
    for account_key in keys {
        out.extend_from_slice(account_key);
    }
    out.extend_from_slice(&[0u8; 32]);
    push_compact_u16(
        &mut out,
        u16::try_from(instructions.len()).expect("instruction count fits in u16"),
    );
    for instruction in instructions {
        out.push(instruction.program);
        push_compact_u16(
            &mut out,
            u16::try_from(instruction.accounts.len()).expect("account count fits in u16"),
        );
        out.extend_from_slice(&instruction.accounts);
        push_compact_u16(
            &mut out,
            u16::try_from(instruction.data.len()).expect("data length fits in u16"),
        );
        out.extend_from_slice(&instruction.data);
    }
    push_compact_u16(
        &mut out,
        u16::try_from(lookups.len()).expect("lookup table count fits in u16"),
    );
    for lookup in lookups {
        out.extend_from_slice(&lookup.key);
        push_compact_u16(
            &mut out,
            u16::try_from(lookup.writable_indexes.len()).expect("writable count fits in u16"),
        );
        out.extend_from_slice(&lookup.writable_indexes);
        push_compact_u16(
            &mut out,
            u16::try_from(lookup.readonly_indexes.len()).expect("readonly count fits in u16"),
        );
        out.extend_from_slice(&lookup.readonly_indexes);
    }
    out
}

fn encoded_v0_transaction(
    keys: &[[u8; 32]],
    required_signatures: u8,
    readonly_signed: u8,
    readonly_unsigned: u8,
    instructions: &[Ix],
    lookups: &[LookupTable],
) -> String {
    STANDARD.encode(wire_v0_transaction(
        keys,
        required_signatures,
        readonly_signed,
        readonly_unsigned,
        instructions,
        lookups,
    ))
}

#[test]
fn empty_v0_transaction_with_unused_lookup_table_is_safe() {
    let signer = key(1);
    let lookups = [LookupTable {
        key: key(9),
        writable_indexes: vec![0, 1],
        readonly_indexes: vec![2],
    }];

    let snapshot = decode_base64_transaction(&encoded_v0_transaction(
        &[signer], 1, 0, 0, &[], &lookups,
    ))
    .expect("decode v0 transaction with unused lookup table");
    assert_eq!(snapshot.signer_pubkey, encode_pubkey(&signer));
    assert!(snapshot.instructions.is_empty());
    assert!(snapshot.closed_token_accounts.is_empty());

    let report = evaluate_risk(&snapshot, &[]);
    assert_eq!(report.score, 0);
    assert_eq!(report.severity, RiskSeverity::Safe);
    assert!(report.findings.is_empty());
}

#[test]
fn v0_spl_transfer_with_static_keys_is_safe() {
    let signer = key(1);
    let source = key(2);
    let destination = key(3);
    let keys = [signer, source, destination, TOKEN_PROGRAM_BYTES];
    let mut data = vec![3u8];
    data.extend_from_slice(&5_000u64.to_le_bytes());
    let instructions = [Ix {
        program: 3,
        accounts: vec![1, 2, 0],
        data,
    }];
    let lookups = [LookupTable {
        key: key(9),
        writable_indexes: vec![0],
        readonly_indexes: Vec::new(),
    }];

    let snapshot = decode_base64_transaction(&encoded_v0_transaction(
        &keys,
        1,
        0,
        1,
        &instructions,
        &lookups,
    ))
    .expect("decode v0 SPL transfer");
    assert_eq!(snapshot.signer_pubkey, encode_pubkey(&signer));
    assert_eq!(snapshot.instructions.len(), 1);
    assert_eq!(snapshot.instructions[0].instruction_name, "Transfer");
    assert_eq!(
        snapshot.instructions[0].destination.as_deref(),
        Some(encode_pubkey(&destination).as_str())
    );

    let report = evaluate_risk(&snapshot, &[]);
    assert_eq!(report.score, 0);
    assert_eq!(report.severity, RiskSeverity::Safe);
}

#[test]
fn v0_set_authority_to_attacker_is_critical_block() {
    let signer = key(1);
    let token_account = key(2);
    let attacker = key(3);
    let keys = [signer, token_account, attacker, TOKEN_PROGRAM_BYTES];
    let mut data = vec![6u8, 0u8];
    data.extend_from_slice(&1u32.to_le_bytes());
    data.extend_from_slice(&attacker);
    let instructions = [Ix {
        program: 3,
        accounts: vec![1, 0, 2],
        data,
    }];
    let lookups = [LookupTable {
        key: key(9),
        writable_indexes: vec![0, 1],
        readonly_indexes: vec![2, 3],
    }];

    let snapshot = decode_base64_transaction(&encoded_v0_transaction(
        &keys,
        1,
        0,
        2,
        &instructions,
        &lookups,
    ))
    .expect("decode v0 SetAuthority");
    assert_eq!(snapshot.instructions.len(), 1);
    assert_eq!(snapshot.instructions[0].instruction_name, "SetAuthority");

    let report = evaluate_risk(&snapshot, &[]);
    assert_eq!(report.score, 80);
    assert_eq!(report.severity, RiskSeverity::CriticalBlock);
    assert_eq!(report.findings[0].rule_id, "SET_AUTHORITY_UNAUTHORIZED");
}

#[test]
fn v0_account_reference_beyond_static_keys_returns_unresolved_lookup_account() {
    let signer = key(1);
    let keys = [signer, TOKEN_PROGRAM_BYTES];

    let lookups = [LookupTable {
        key: key(9),
        writable_indexes: vec![0],
        readonly_indexes: vec![1],
    }];
    let instructions = [Ix {
        program: 1,
        accounts: vec![0, 2],
        data: vec![9],
    }];
    let error = assert_decode_error(
        &encoded_v0_transaction(&keys, 1, 0, 1, &instructions, &lookups),
        "unresolved_lookup_account",
    );
    assert!(error.message().contains("lookup"));
    assert!(error.message().contains("index 2"));
    assert!(error.message().contains("2 lookup account(s) declared"));

    let error_without_tables = assert_decode_error(
        &encoded_v0_transaction(&keys, 1, 0, 1, &instructions, &[]),
        "unresolved_lookup_account",
    );
    assert!(error_without_tables.message().contains("0 lookup account(s)"));
}

#[test]
fn v0_program_reference_beyond_static_keys_returns_unresolved_lookup_account() {
    let signer = key(1);
    let lookups = [LookupTable {
        key: key(9),
        writable_indexes: vec![0],
        readonly_indexes: Vec::new(),
    }];
    let instructions = [Ix {
        program: 1,
        accounts: vec![0],
        data: Vec::new(),
    }];

    let error = assert_decode_error(
        &encoded_v0_transaction(&[signer], 1, 0, 0, &instructions, &lookups),
        "unresolved_lookup_account",
    );
    assert!(error.message().contains("program"));
    assert!(error.message().contains("index 1"));
}

#[test]
fn v0_invalid_header_counts_are_rejected() {
    let signer = key(1);
    assert_decode_error(
        &encoded_v0_transaction(&[signer], 1, 1, 1, &[], &[]),
        "invalid_header",
    );

    let mut bytes = vec![1u8];
    bytes.extend_from_slice(&[0u8; 64]);
    bytes.extend_from_slice(&[0x80, 2, 0, 0]);
    assert_decode_error(&STANDARD.encode(bytes), "invalid_header");
}

#[test]
fn v0_trailing_and_truncated_sections_are_rejected_without_panicking() {
    let signer = key(1);
    let keys = [signer, TOKEN_PROGRAM_BYTES];
    let instructions = [Ix {
        program: 1,
        accounts: vec![0, 1],
        data: vec![9],
    }];
    let lookups = [LookupTable {
        key: key(9),
        writable_indexes: vec![0, 1],
        readonly_indexes: vec![2],
    }];
    let wire = wire_v0_transaction(&keys, 1, 0, 1, &instructions, &lookups);

    let mut with_trailing = wire.clone();
    with_trailing.push(0);
    assert_decode_error(&STANDARD.encode(with_trailing), "trailing_bytes");

    for prefix_len in 0..wire.len() {
        let result = decode_transaction_bytes(&wire[..prefix_len]);
        assert!(
            result.is_err(),
            "truncated v0 prefix of {prefix_len} byte(s) unexpectedly decoded"
        );
        let error = result.expect_err("truncated v0 prefix must be an error");
        assert!(!error.code().is_empty());
        assert!(!error.message().is_empty());
    }
}

#[test]
fn v0_lookup_section_compact_u16_overflow_is_rejected() {
    let signer = key(1);
    let mut bytes = wire_v0_transaction(&[signer], 1, 0, 0, &[], &[]);
    bytes.pop();
    bytes.extend_from_slice(&[0xff, 0xff, 0xff]);
    assert_decode_error(&STANDARD.encode(bytes), "invalid_compact_u16");

    let mut bytes = wire_v0_transaction(&[signer], 1, 0, 0, &[], &[]);
    bytes.pop();
    bytes.push(1);
    bytes.extend_from_slice(&key(9));
    bytes.extend_from_slice(&[0xff, 0xff, 0xff]);
    assert_decode_error(&STANDARD.encode(bytes), "invalid_compact_u16");
}

#[test]
fn decode_base64_transaction_with_lookups_resolves_set_authority() {
    let signer = key(1);
    let token_account = key(2);
    let attacker = key(3);
    let mut data = vec![6u8, 0u8];
    data.extend_from_slice(&1u32.to_le_bytes());
    data.extend_from_slice(&attacker);
    // Static key: signer (index 0). Writable lookup account: token_account
    // (index 1). Readonly lookup account: SPL Token program (index 2).
    let instructions = [Ix {
        program: 2,
        accounts: vec![1, 0],
        data,
    }];
    let lookups = [LookupTable {
        key: key(9),
        writable_indexes: vec![0],
        readonly_indexes: vec![1],
    }];
    let tx = encoded_v0_transaction(&[signer], 1, 0, 0, &instructions, &lookups);

    // Offline decoding without lookup data must still report unresolved.
    assert_decode_error(&tx, "unresolved_lookup_account");
    assert_eq!(
        extract_lookup_table_keys(&tx).expect("extract lookup table keys"),
        vec![encode_pubkey(&key(9))]
    );

    let mut lookup_accounts = BTreeMap::new();
    lookup_accounts.insert(
        encode_pubkey(&key(9)),
        vec![
            encode_pubkey(&token_account),
            encode_pubkey(&TOKEN_PROGRAM_BYTES),
        ],
    );

    let snapshot = decode_base64_transaction_with_lookups(&tx, &lookup_accounts)
        .expect("decode SetAuthority with lookup table data");
    assert_eq!(snapshot.signer_pubkey, encode_pubkey(&signer));
    assert_eq!(snapshot.instructions.len(), 1);
    assert_eq!(snapshot.instructions[0].instruction_name, "SetAuthority");
    assert_eq!(
        snapshot.instructions[0].authority_target.as_deref(),
        Some(encode_pubkey(&attacker).as_str())
    );

    let report = evaluate_risk(&snapshot, &[]);
    assert_eq!(report.score, 80);
    assert_eq!(report.severity, RiskSeverity::CriticalBlock);
    assert_eq!(report.findings[0].rule_id, "SET_AUTHORITY_UNAUTHORIZED");
}

#[test]
fn decode_base64_transaction_with_lookups_orders_writable_then_readonly_across_tables() {
    let signer = key(1);
    let source = key(2);
    let spender = key(3);
    let readonly_a = key(4);
    let mut data = vec![4u8];
    data.extend_from_slice(&5_000u64.to_le_bytes());
    // Combined account order: static signer, all writable lookup accounts
    // (table A source, table B spender), then all readonly lookup accounts
    // (table A readonly_a, table B Token program).
    let instructions = [Ix {
        program: 4,
        accounts: vec![1, 2, 0],
        data,
    }];
    let lookups = [
        LookupTable {
            key: key(9),
            writable_indexes: vec![0],
            readonly_indexes: vec![1],
        },
        LookupTable {
            key: key(10),
            writable_indexes: vec![0],
            readonly_indexes: vec![1],
        },
    ];
    let tx = encoded_v0_transaction(&[signer], 1, 0, 0, &instructions, &lookups);

    let mut lookup_accounts = BTreeMap::new();
    lookup_accounts.insert(
        encode_pubkey(&key(9)),
        vec![encode_pubkey(&source), encode_pubkey(&readonly_a)],
    );
    lookup_accounts.insert(
        encode_pubkey(&key(10)),
        vec![
            encode_pubkey(&spender),
            encode_pubkey(&TOKEN_PROGRAM_BYTES),
        ],
    );

    let snapshot = decode_base64_transaction_with_lookups(&tx, &lookup_accounts)
        .expect("decode Approve with two lookup tables");
    assert_eq!(snapshot.instructions.len(), 1);
    assert_eq!(snapshot.instructions[0].instruction_name, "Approve");
    assert_eq!(
        snapshot.instructions[0].spender.as_deref(),
        Some(encode_pubkey(&spender).as_str())
    );
}

#[test]
fn parse_lookup_table_account_parses_valid_layout_and_rejects_bounds_errors() {
    let first = key(21);
    let second = key(22);
    let mut account_data = vec![0u8; 56];
    account_data[0..4].copy_from_slice(&1u32.to_le_bytes());
    account_data[4..12].copy_from_slice(&u64::MAX.to_le_bytes());
    account_data.extend_from_slice(&first);
    account_data.extend_from_slice(&second);

    let parsed = parse_lookup_table_account(&account_data).expect("parse standard LUT layout");
    assert_eq!(
        parsed,
        vec![encode_pubkey(&first), encode_pubkey(&second)]
    );

    let truncated = parse_lookup_table_account(&account_data[..55])
        .expect_err("LUT shorter than 56 bytes must be rejected");
    assert_eq!(truncated.code(), "lookup_table_truncated");

    let mut misaligned = account_data.clone();
    misaligned.push(0);
    let misaligned_error =
        parse_lookup_table_account(&misaligned).expect_err("LUT with partial pubkey must be rejected");
    assert_eq!(misaligned_error.code(), "lookup_table_misaligned");
}

#[test]
fn parse_lookup_table_account_validates_program_state_discriminator() {
    let address = key(23);
    for discriminator in [0u32, 2u32] {
        let mut data = vec![0u8; 56];
        data[0..4].copy_from_slice(&discriminator.to_le_bytes());
        data[4..12].copy_from_slice(&u64::MAX.to_le_bytes());
        data.extend_from_slice(&address);
        let error = parse_lookup_table_account(&data)
            .expect_err("non-LookupTable account type discriminator must be rejected");
        assert_eq!(error.code(), "invalid_lookup_table_account_type");
        assert!(
            error.message().contains("LookupTable"),
            "error message should name the expected discriminator: {}",
            error.message()
        );
    }

    // `ProgramState::LookupTable` is discriminant 1; it must continue to pass.
    let mut valid = vec![0u8; 56];
    valid[0..4].copy_from_slice(&1u32.to_le_bytes());
    valid[4..12].copy_from_slice(&u64::MAX.to_le_bytes());
    valid.extend_from_slice(&address);
    assert_eq!(
        parse_lookup_table_account(&valid).expect("discriminator 1 must parse"),
        vec![encode_pubkey(&address)]
    );
}

#[test]
fn parse_lookup_table_account_rejects_deactivated_tables() {
    let address = key(24);

    // Active tables use deactivation_slot == u64::MAX and must parse.
    let mut active = vec![0u8; 56];
    active[0..4].copy_from_slice(&1u32.to_le_bytes());
    active[4..12].copy_from_slice(&u64::MAX.to_le_bytes());
    active.extend_from_slice(&address);
    assert_eq!(
        parse_lookup_table_account(&active).expect("active LUT must parse"),
        vec![encode_pubkey(&address)]
    );

    // A finite deactivation slot means the table is deactivating/deactivated.
    for slot in [12_345u64, 0u64, u64::MAX - 1] {
        let mut deactivated = active.clone();
        deactivated[4..12].copy_from_slice(&slot.to_le_bytes());
        let error = parse_lookup_table_account(&deactivated)
            .expect_err("deactivated LUT must be rejected");
        assert_eq!(error.code(), "lookup_table_deactivated");
        assert!(
            error.message().contains(&slot.to_string()),
            "error message should include the deactivation slot {slot}: {}",
            error.message()
        );
    }
}

#[test]
fn token_2022_spl_instructions_decode_and_trigger_additive_rule() {
    let signer = key(1);
    let source = key(2);
    let spender = key(3);
    let destination = key(4);
    let mint = key(5);
    let keys = [
        signer,
        source,
        spender,
        destination,
        mint,
        TOKEN_2022_PROGRAM_BYTES,
    ];
    let program_index = 5u8;

    let transfer = Ix {
        program: program_index,
        accounts: vec![1, 3, 0],
        data: {
            let mut data = vec![3u8];
            data.extend_from_slice(&500u64.to_le_bytes());
            data
        },
    };
    let approve = Ix {
        program: program_index,
        accounts: vec![1, 2, 0],
        data: {
            let mut data = vec![4u8];
            data.extend_from_slice(&250u64.to_le_bytes());
            data
        },
    };
    let set_authority = Ix {
        program: program_index,
        accounts: vec![1, 0],
        data: {
            let mut data = vec![6u8, 2u8];
            data.extend_from_slice(&1u32.to_le_bytes());
            data.extend_from_slice(&spender);
            data
        },
    };
    let close_account = Ix {
        program: program_index,
        accounts: vec![1, 3, 0],
        data: vec![9u8],
    };
    let transfer_checked = Ix {
        program: program_index,
        accounts: vec![1, 4, 3, 0],
        data: {
            let mut data = vec![12u8];
            data.extend_from_slice(&500u64.to_le_bytes());
            data.push(6);
            data
        },
    };
    let approve_checked = Ix {
        program: program_index,
        accounts: vec![1, 4, 2, 0],
        data: {
            let mut data = vec![13u8];
            data.extend_from_slice(&250u64.to_le_bytes());
            data.push(6);
            data
        },
    };

    let instructions = [
        transfer,
        approve,
        set_authority,
        close_account,
        transfer_checked,
        approve_checked,
    ];
    let snapshot = decode_base64_transaction(&encoded_transaction(&keys, 1, 0, 1, &instructions))
        .expect("decode Token-2022 instructions");
    assert_eq!(snapshot.instructions.len(), 6);
    for instruction in &snapshot.instructions {
        assert_eq!(instruction.program_id, TOKEN_2022_PROGRAM_ID);
    }
    assert_eq!(snapshot.instructions[0].instruction_name, "Transfer");
    assert_eq!(
        snapshot.instructions[0].destination.as_deref(),
        Some(encode_pubkey(&destination).as_str())
    );
    assert_eq!(snapshot.instructions[1].instruction_name, "Approve");
    assert_eq!(snapshot.instructions[1].delegate_amount, Some(250));
    assert_eq!(
        snapshot.instructions[1].spender.as_deref(),
        Some(encode_pubkey(&spender).as_str())
    );
    assert_eq!(snapshot.instructions[2].instruction_name, "SetAuthority");
    assert_eq!(
        snapshot.instructions[2].authority_type,
        Some(AuthorityType::AccountOwner)
    );
    assert_eq!(
        snapshot.instructions[2].authority_target.as_deref(),
        Some(encode_pubkey(&spender).as_str())
    );
    assert_eq!(snapshot.instructions[3].instruction_name, "CloseAccount");
    assert_eq!(
        snapshot.instructions[3].destination.as_deref(),
        Some(encode_pubkey(&destination).as_str())
    );
    assert_eq!(
        snapshot.instructions[4].instruction_name,
        "TransferChecked"
    );
    assert_eq!(
        snapshot.instructions[4].destination.as_deref(),
        Some(encode_pubkey(&destination).as_str())
    );
    assert_eq!(
        snapshot.instructions[5].instruction_name,
        "ApproveChecked"
    );
    assert_eq!(snapshot.instructions[5].delegate_amount, Some(250));
    assert_eq!(
        snapshot.instructions[5].spender.as_deref(),
        Some(encode_pubkey(&spender).as_str())
    );
    assert_eq!(snapshot.closed_token_accounts.len(), 1);
    assert_eq!(
        snapshot.closed_token_accounts[0].destination,
        encode_pubkey(&destination)
    );

    let report = evaluate_risk(&snapshot, &[]);
    // SetAuthority to a non-allowlisted target (+80) plus the additive
    // Token-2022 sensitive-action signal (+20) reach the 100 cap.
    assert_eq!(report.score, 100);
    assert_eq!(report.severity, RiskSeverity::CriticalBlock);
    let rule_ids: Vec<&str> = report
        .findings
        .iter()
        .map(|finding| finding.rule_id.as_str())
        .collect();
    assert!(
        rule_ids.contains(&RULE_TOKEN_2022_SENSITIVE_ACTION),
        "expected {RULE_TOKEN_2022_SENSITIVE_ACTION}, got {rule_ids:?}"
    );
}

#[test]
fn decode_base64_transaction_with_lookups_rejects_missing_table_and_bad_index() {
    let signer = key(1);
    let token_account = key(2);
    let instructions = [Ix {
        program: 2,
        accounts: vec![1, 0],
        data: vec![9],
    }];
    let lookups = [LookupTable {
        key: key(9),
        writable_indexes: vec![0],
        readonly_indexes: vec![1],
    }];
    let tx = encoded_v0_transaction(&[signer], 1, 0, 0, &instructions, &lookups);

    let empty_lookups = BTreeMap::new();
    let missing =
        decode_base64_transaction_with_lookups(&tx, &empty_lookups).expect_err("missing table");
    assert_eq!(missing.code(), "lookup_table_missing");

    let mut short_lookups = BTreeMap::new();
    short_lookups.insert(encode_pubkey(&key(9)), vec![encode_pubkey(&token_account)]);
    let bad_index = decode_base64_transaction_with_lookups(&tx, &short_lookups)
        .expect_err("out-of-bounds table index");
    assert_eq!(bad_index.code(), "lookup_table_index_out_of_bounds");
}

#[test]
fn v0_lookup_section_enforces_table_and_account_caps() {
    let signer = key(1);
    let mut too_many_tables = Vec::new();
    for seed in 0..65u8 {
        too_many_tables.push(LookupTable {
            key: key(seed),
            writable_indexes: Vec::new(),
            readonly_indexes: Vec::new(),
        });
    }
    let tx = encoded_v0_transaction(&[signer], 1, 0, 0, &[], &too_many_tables);
    assert_decode_error(&tx, "too_many_lookup_tables");

    let too_many_accounts = [
        LookupTable {
            key: key(9),
            writable_indexes: vec![0; 129],
            readonly_indexes: Vec::new(),
        },
        LookupTable {
            key: key(10),
            writable_indexes: vec![0; 128],
            readonly_indexes: Vec::new(),
        },
    ];
    let tx = encoded_v0_transaction(&[signer], 1, 0, 0, &[], &too_many_accounts);
    assert_decode_error(&tx, "too_many_lookup_accounts");
}
