use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use solguard_engine::{
    AuthorityType, DecodeError, MAX_BASE64_INPUT_LEN, RiskSeverity, UNLIMITED_APPROVAL_THRESHOLD,
    decode_base64_transaction, encode_pubkey, evaluate_risk,
};

const TOKEN_PROGRAM_BYTES: [u8; 32] = [
    0x06, 0xdd, 0xf6, 0xe1, 0xd7, 0x65, 0xa1, 0x93, 0xd9, 0xcb, 0xe1, 0x46, 0xce, 0xeb, 0x79, 0xac,
    0x1c, 0xb4, 0x85, 0xed, 0x5f, 0x5b, 0x37, 0x91, 0x3a, 0x8c, 0xf5, 0x85, 0x7e, 0xff, 0x00, 0xa9,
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
fn unsupported_versioned_message_is_rejected() {
    for version_byte in [0x80u8, 0x81] {
        let mut bytes = vec![1u8];
        bytes.extend_from_slice(&[0u8; 64]);
        bytes.push(version_byte);
        let error = assert_decode_error(&STANDARD.encode(bytes), "unsupported_version");
        assert!(error.message().to_lowercase().contains("versioned"));
    }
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
