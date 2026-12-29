//! Bounds-checked decoder for legacy and versioned v0 Solana wire transactions.
//!
//! SG-M004.1 decodes legacy transactions into a [`SimulationSnapshot`] using
//! only the transaction wire bytes. SG-M006.2 adds Solana versioned v0 message
//! decoding, including parsing of the Address Lookup Table (ALT) section.
//! Lookup table account contents are not available from the wire bytes, so an
//! instruction that references an index beyond the static account keys returns
//! a structured `unresolved_lookup_account` [`DecodeError`] instead of guessing
//! or panicking. Unsupported versioned prefixes (`v1` and later) are rejected
//! with `unsupported_version`.
//!
//! Runtime state that is not present in wire bytes is represented
//! deterministically: SOL balances and closed-account rent lamports are zero,
//! incoming asset swaps and CPI calls are empty, and decoded fields are
//! populated only when the instruction and all referenced account indices are
//! static and in bounds.

use std::fmt;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;

use crate::types::{AuthorityType, ClosedAccount, InstructionSummary, SimulationSnapshot};

/// Maximum raw transaction size accepted after base64 decoding (1 MiB).
pub const MAX_TRANSACTION_BYTES: usize = 1024 * 1024;
/// Maximum base64 input length accepted before decoding.
pub const MAX_BASE64_INPUT_LEN: usize = ((MAX_TRANSACTION_BYTES + 2) / 3) * 4;

/// Legacy SPL Token program ID.
pub const TOKEN_PROGRAM_ID: &str = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
/// SPL Token-2022 program ID.
pub const TOKEN_2022_PROGRAM_ID: &str = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
/// System program ID.
pub const SYSTEM_PROGRAM_ID: &str = "11111111111111111111111111111111";
/// Compute Budget program ID.
pub const COMPUTE_BUDGET_PROGRAM_ID: &str = "ComputeBudget111111111111111111111111111111";

const SIGNATURE_BYTES: usize = 64;
const PUBKEY_BYTES: usize = 32;
const BLOCKHASH_BYTES: usize = 32;
const MESSAGE_VERSION_PREFIX: u8 = 0x80;
const MESSAGE_VERSION_MASK: u8 = 0x7f;
const MESSAGE_VERSION_V0: u8 = 0;

const TOKEN_TAG_TRANSFER: u8 = 3;
const TOKEN_TAG_APPROVE: u8 = 4;
const TOKEN_TAG_SET_AUTHORITY: u8 = 6;
const TOKEN_TAG_CLOSE_ACCOUNT: u8 = 9;
const TOKEN_TAG_TRANSFER_CHECKED: u8 = 12;
const TOKEN_TAG_APPROVE_CHECKED: u8 = 13;

const SYSTEM_TAG_TRANSFER: u32 = 2;

/// Compute Budget `SetComputeUnitPrice` instruction tag.
const COMPUTE_BUDGET_TAG_SET_COMPUTE_UNIT_PRICE: u8 = 1;

/// Structured decoding failure with a stable machine-readable error code.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DecodeError {
    code: &'static str,
    message: String,
}

impl DecodeError {
    fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }

    /// Stable error code suitable for API error envelopes.
    #[must_use]
    pub const fn code(&self) -> &'static str {
        self.code
    }

    /// Human-readable explanation of the decoding failure.
    #[must_use]
    pub fn message(&self) -> &str {
        &self.message
    }
}

impl fmt::Display for DecodeError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{}: {}", self.code, self.message)
    }
}

impl std::error::Error for DecodeError {}

/// Encodes a 32-byte public key using the Bitcoin/Solana base58 alphabet.
#[must_use]
pub fn encode_pubkey(bytes: &[u8; PUBKEY_BYTES]) -> String {
    const ALPHABET: &[u8; 58] = b"123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

    let mut digits: Vec<u8> = Vec::with_capacity(44);
    for &byte in bytes {
        let mut carry = u32::from(byte);
        for digit in &mut digits {
            let value = u32::from(*digit) * 256 + carry;
            *digit = (value % 58) as u8;
            carry = value / 58;
        }
        while carry > 0 {
            digits.push((carry % 58) as u8);
            carry /= 58;
        }
    }

    let leading_zeros = bytes.iter().take_while(|&&byte| byte == 0).count();
    let mut encoded = String::with_capacity(leading_zeros + digits.len());
    for _ in 0..leading_zeros {
        encoded.push('1');
    }
    for &digit in digits.iter().rev() {
        let symbol = match ALPHABET.get(usize::from(digit)) {
            Some(&value) => value,
            None => b'1',
        };
        encoded.push(char::from(symbol));
    }
    encoded
}

/// Decodes a base64-encoded legacy or versioned v0 transaction into a
/// [`SimulationSnapshot`].
///
/// The base64 input length is capped before decoding, and the decoded bytes
/// are capped again before parsing.
///
/// # Errors
///
/// Returns a structured [`DecodeError`] for oversized input, invalid base64,
/// unsupported versioned messages, truncated data, invalid headers, compact-u16
/// overflow, out-of-bounds indices, unresolved lookup-table account references,
/// malformed instruction data, or trailing bytes.
pub fn decode_base64_transaction(tx_base64: &str) -> Result<SimulationSnapshot, DecodeError> {
    if tx_base64.len() > MAX_BASE64_INPUT_LEN {
        return Err(DecodeError::new(
            "input_too_large",
            format!("Base64 transaction exceeds the {MAX_BASE64_INPUT_LEN}-byte input limit."),
        ));
    }
    if tx_base64.is_empty() {
        return Err(DecodeError::new(
            "invalid_base64",
            "Transaction payload is empty.",
        ));
    }

    let bytes = STANDARD.decode(tx_base64).map_err(|_| {
        DecodeError::new("invalid_base64", "Transaction payload is not valid base64.")
    })?;

    if bytes.len() > MAX_TRANSACTION_BYTES {
        return Err(DecodeError::new(
            "input_too_large",
            format!("Decoded transaction exceeds the {MAX_TRANSACTION_BYTES}-byte limit."),
        ));
    }

    decode_transaction_bytes(&bytes)
}

/// Decodes raw legacy or versioned v0 transaction wire bytes into a
/// [`SimulationSnapshot`].
///
/// # Errors
///
/// Returns a structured [`DecodeError`] when the payload is not a complete,
/// well-formed supported transaction. Versioned v0 instructions that reference
/// an account beyond the static account keys return `unresolved_lookup_account`
/// because Address Lookup Table account data is not loaded.
pub fn decode_transaction_bytes(bytes: &[u8]) -> Result<SimulationSnapshot, DecodeError> {
    if bytes.len() > MAX_TRANSACTION_BYTES {
        return Err(DecodeError::new(
            "input_too_large",
            format!("Transaction exceeds the {MAX_TRANSACTION_BYTES}-byte limit."),
        ));
    }

    let mut cursor = Cursor::new(bytes);

    let signature_count = usize::from(cursor.read_compact_u16("signature count")?);
    if signature_count == 0 {
        return Err(DecodeError::new(
            "invalid_header",
            "Transaction must contain at least one signature.",
        ));
    }
    let signature_bytes = signature_count.checked_mul(SIGNATURE_BYTES).ok_or_else(|| {
        DecodeError::new(
            "invalid_header",
            "Signature count overflows the input buffer.",
        )
    })?;
    cursor.read_slice(signature_bytes, "transaction signatures")?;

    let first_message_byte = cursor.peek_u8().ok_or_else(|| {
        DecodeError::new(
            "transaction_truncated",
            "Transaction ended before the message header.",
        )
    })?;
    let is_versioned = (first_message_byte & MESSAGE_VERSION_PREFIX) != 0;
    if is_versioned {
        let version = first_message_byte & MESSAGE_VERSION_MASK;
        if version != MESSAGE_VERSION_V0 {
            return Err(DecodeError::new(
                "unsupported_version",
                format!(
                    "Versioned transaction message v{version} is not supported; only legacy and v0 messages can be decoded."
                ),
            ));
        }
        cursor.read_u8("message version prefix")?;
    }

    let num_required_signatures = usize::from(cursor.read_u8("message header")?);
    let num_readonly_signed = usize::from(cursor.read_u8("message header")?);
    let num_readonly_unsigned = usize::from(cursor.read_u8("message header")?);

    if num_required_signatures == 0 || num_required_signatures != signature_count {
        return Err(DecodeError::new(
            "invalid_header",
            format!(
                "Message header requires {num_required_signatures} signature(s) but transaction carries {signature_count}."
            ),
        ));
    }

    let account_count = usize::from(cursor.read_compact_u16("account key count")?);
    if account_count == 0 {
        return Err(DecodeError::new(
            "invalid_header",
            "Message must contain at least one account key.",
        ));
    }
    if account_count < num_required_signatures {
        return Err(DecodeError::new(
            "invalid_header",
            "Account key count is smaller than the required signature count.",
        ));
    }
    if num_readonly_signed > num_required_signatures {
        return Err(DecodeError::new(
            "invalid_header",
            "Readonly signed account count exceeds the required signature count.",
        ));
    }
    let unsigned_account_count = account_count - num_required_signatures;
    if num_readonly_unsigned > unsigned_account_count {
        return Err(DecodeError::new(
            "invalid_header",
            "Readonly unsigned account count exceeds unsigned account keys.",
        ));
    }

    let key_bytes_len = account_count.checked_mul(PUBKEY_BYTES).ok_or_else(|| {
        DecodeError::new(
            "invalid_header",
            "Account key count overflows the input buffer.",
        )
    })?;
    let key_bytes = cursor.read_slice(key_bytes_len, "account keys")?;
    let mut account_keys: Vec<[u8; PUBKEY_BYTES]> = Vec::with_capacity(account_count);
    for chunk in key_bytes.chunks_exact(PUBKEY_BYTES) {
        let key: [u8; PUBKEY_BYTES] = chunk.try_into().map_err(|_| {
            DecodeError::new("invalid_header", "Malformed account key in message.")
        })?;
        account_keys.push(key);
    }

    cursor.read_slice(BLOCKHASH_BYTES, "recent blockhash")?;

    let compiled_instructions = read_compiled_instructions(&mut cursor)?;
    let lookup_account_count = if is_versioned {
        read_address_table_lookups(&mut cursor)?
    } else {
        0
    };

    if cursor.remaining() != 0 {
        return Err(DecodeError::new(
            "trailing_bytes",
            format!(
                "Transaction contains {} unexpected trailing byte(s).",
                cursor.remaining()
            ),
        ));
    }

    let signer_key = account_keys.first().ok_or_else(|| {
        DecodeError::new("invalid_header", "Message must contain a signer account key.")
    })?;

    let mut instructions = Vec::with_capacity(compiled_instructions.len());
    let mut closed_token_accounts = Vec::new();
    for instruction in &compiled_instructions {
        let program_index = usize::from(instruction.program_id_index);
        let program_key = match account_keys.get(program_index) {
            Some(key) => key,
            None if is_versioned => {
                return Err(unresolved_lookup_account_error(
                    "program",
                    program_index,
                    account_keys.len(),
                    lookup_account_count,
                ));
            }
            None => {
                return Err(DecodeError::new(
                    "invalid_program_index",
                    format!(
                        "Instruction program index {program_index} is out of bounds for {} account keys.",
                        account_keys.len()
                    ),
                ));
            }
        };

        for &index in instruction.account_indices {
            let account_index = usize::from(index);
            if account_index < account_keys.len() {
                continue;
            }
            if is_versioned {
                return Err(unresolved_lookup_account_error(
                    "account",
                    account_index,
                    account_keys.len(),
                    lookup_account_count,
                ));
            }
            return Err(DecodeError::new(
                "invalid_account_index",
                format!(
                    "Instruction account index {index} is out of bounds for {} account keys.",
                    account_keys.len()
                ),
            ));
        }

        let decoded = decode_instruction(
            program_key,
            instruction.account_indices,
            instruction.data,
            &account_keys,
        )?;
        instructions.push(decoded.summary);
        if let Some(closed_account) = decoded.closed_account {
            closed_token_accounts.push(closed_account);
        }
    }

    Ok(SimulationSnapshot {
        signer_pubkey: encode_pubkey(signer_key),
        pre_sol_lamports: 0,
        post_sol_lamports: 0,
        has_incoming_asset_swap: false,
        instructions,
        cpi_calls: Vec::new(),
        closed_token_accounts,
    })
}

struct CompiledInstruction<'a> {
    program_id_index: u8,
    account_indices: &'a [u8],
    data: &'a [u8],
}

fn read_compiled_instructions<'a>(
    cursor: &mut Cursor<'a>,
) -> Result<Vec<CompiledInstruction<'a>>, DecodeError> {
    let instruction_count = usize::from(cursor.read_compact_u16("instruction count")?);
    let mut instructions = Vec::with_capacity(instruction_count.min(cursor.remaining() / 3 + 1));

    for _ in 0..instruction_count {
        let program_id_index = cursor.read_u8("instruction program index")?;
        let account_index_count =
            usize::from(cursor.read_compact_u16("instruction account count")?);
        let account_indices =
            cursor.read_slice(account_index_count, "instruction account indices")?;
        let data_len = usize::from(cursor.read_compact_u16("instruction data length")?);
        let data = cursor.read_slice(data_len, "instruction data").map_err(|_| {
            DecodeError::new(
                "invalid_instruction_data",
                format!(
                    "Instruction data length {data_len} exceeds the remaining transaction bytes."
                ),
            )
        })?;

        instructions.push(CompiledInstruction {
            program_id_index,
            account_indices,
            data,
        });
    }

    Ok(instructions)
}

/// Parses the v0 Address Lookup Table section and returns the total number of
/// lookup accounts the table entries declare (writable plus readonly). Table
/// account contents are not part of the transaction and are never loaded here.
fn read_address_table_lookups(cursor: &mut Cursor<'_>) -> Result<usize, DecodeError> {
    let lookup_count = usize::from(cursor.read_compact_u16("address lookup table count")?);
    let mut lookup_account_count: usize = 0;

    for _ in 0..lookup_count {
        cursor.read_slice(PUBKEY_BYTES, "address lookup table key")?;

        let writable_count =
            usize::from(cursor.read_compact_u16("address lookup table writable index count")?);
        cursor.read_slice(writable_count, "address lookup table writable indexes")?;

        let readonly_count =
            usize::from(cursor.read_compact_u16("address lookup table readonly index count")?);
        cursor.read_slice(readonly_count, "address lookup table readonly indexes")?;

        lookup_account_count = lookup_account_count
            .checked_add(writable_count)
            .and_then(|count| count.checked_add(readonly_count))
            .ok_or_else(|| {
                DecodeError::new(
                    "invalid_header",
                    "Address lookup table account count overflows the input buffer.",
                )
            })?;
    }

    Ok(lookup_account_count)
}

fn unresolved_lookup_account_error(
    role: &str,
    index: usize,
    static_account_count: usize,
    declared_lookup_accounts: usize,
) -> DecodeError {
    DecodeError::new(
        "unresolved_lookup_account",
        format!(
            "Instruction {role} index {index} is beyond the {static_account_count} static account key(s) and requires an Address Lookup Table account, but lookup table contents are not loaded ({declared_lookup_accounts} lookup account(s) declared in message)."
        ),
    )
}

struct Cursor<'a> {
    bytes: &'a [u8],
    position: usize,
}

impl<'a> Cursor<'a> {
    const fn new(bytes: &'a [u8]) -> Self {
        Self { bytes, position: 0 }
    }

    const fn remaining(&self) -> usize {
        self.bytes.len().saturating_sub(self.position)
    }

    fn peek_u8(&self) -> Option<u8> {
        self.bytes.get(self.position).copied()
    }

    fn read_u8(&mut self, context: &str) -> Result<u8, DecodeError> {
        let byte = self.bytes.get(self.position).copied().ok_or_else(|| {
            DecodeError::new(
                "transaction_truncated",
                format!("Transaction ended before {context}."),
            )
        })?;
        self.position = self.position.saturating_add(1);
        Ok(byte)
    }

    fn read_slice(&mut self, len: usize, context: &str) -> Result<&'a [u8], DecodeError> {
        let end = self.position.checked_add(len).ok_or_else(|| {
            DecodeError::new(
                "transaction_truncated",
                format!("{context} length overflows the input buffer."),
            )
        })?;
        let slice = self.bytes.get(self.position..end).ok_or_else(|| {
            DecodeError::new(
                "transaction_truncated",
                format!("Transaction ended while reading {context}."),
            )
        })?;
        self.position = end;
        Ok(slice)
    }

    fn read_compact_u16(&mut self, context: &str) -> Result<u16, DecodeError> {
        let mut value: u32 = 0;
        for index in 0u32..3 {
            let byte = self.read_u8(context)?;
            let low = u32::from(byte & 0x7f);
            if index == 2 && (byte & 0xfc) != 0 {
                return Err(DecodeError::new(
                    "invalid_compact_u16",
                    format!("Compact-u16 {context} overflows 16 bits."),
                ));
            }
            value |= low << (7 * index);
            if (byte & 0x80) == 0 {
                return u16::try_from(value).map_err(|_| {
                    DecodeError::new(
                        "invalid_compact_u16",
                        format!("Compact-u16 {context} overflows 16 bits."),
                    )
                });
            }
        }

        Err(DecodeError::new(
            "invalid_compact_u16",
            format!("Compact-u16 {context} exceeds three bytes."),
        ))
    }
}

struct DecodedInstruction {
    summary: InstructionSummary,
    closed_account: Option<ClosedAccount>,
}

impl DecodedInstruction {
    fn summary(summary: InstructionSummary) -> Self {
        Self {
            summary,
            closed_account: None,
        }
    }
}

fn decode_instruction(
    program_key: &[u8; PUBKEY_BYTES],
    account_indices: &[u8],
    data: &[u8],
    account_keys: &[[u8; PUBKEY_BYTES]],
) -> Result<DecodedInstruction, DecodeError> {
    let program_id = encode_pubkey(program_key);

    if program_id == TOKEN_PROGRAM_ID || program_id == TOKEN_2022_PROGRAM_ID {
        return decode_spl_token_instruction(program_id, account_indices, data, account_keys);
    }
    if program_id == SYSTEM_PROGRAM_ID {
        return decode_system_instruction(program_id, account_indices, data, account_keys);
    }
    if program_id == COMPUTE_BUDGET_PROGRAM_ID {
        return decode_compute_budget_instruction(program_id, data);
    }

    Ok(DecodedInstruction::summary(InstructionSummary {
        program_id,
        instruction_name: "UnknownInstruction".to_owned(),
        ..InstructionSummary::default()
    }))
}

fn decode_system_instruction(
    program_id: String,
    account_indices: &[u8],
    data: &[u8],
    account_keys: &[[u8; PUBKEY_BYTES]],
) -> Result<DecodedInstruction, DecodeError> {
    let tag = data
        .get(0..4)
        .and_then(|slice| <[u8; 4]>::try_from(slice).ok())
        .map(u32::from_le_bytes);

    if tag == Some(SYSTEM_TAG_TRANSFER) {
        let _lamports = read_u64_le(data, 4, "System Transfer lamports")?;
        let destination = resolve_account(account_keys, account_indices, 1)?;
        return Ok(DecodedInstruction::summary(InstructionSummary {
            program_id,
            instruction_name: "Transfer".to_owned(),
            destination: Some(destination),
            ..InstructionSummary::default()
        }));
    }

    Ok(DecodedInstruction::summary(InstructionSummary {
        program_id,
        instruction_name: "UnknownInstruction".to_owned(),
        ..InstructionSummary::default()
    }))
}

fn decode_compute_budget_instruction(
    program_id: String,
    data: &[u8],
) -> Result<DecodedInstruction, DecodeError> {
    let tag = data.first().copied().ok_or_else(|| {
        DecodeError::new(
            "invalid_instruction_data",
            "Compute Budget instruction data is empty.",
        )
    })?;

    if tag == COMPUTE_BUDGET_TAG_SET_COMPUTE_UNIT_PRICE {
        let price = read_u64_le(data, 1, "SetComputeUnitPrice micro-lamports")?;
        return Ok(DecodedInstruction::summary(InstructionSummary {
            program_id,
            instruction_name: "SetComputeUnitPrice".to_owned(),
            compute_unit_price: Some(price),
            ..InstructionSummary::default()
        }));
    }

    Ok(DecodedInstruction::summary(InstructionSummary {
        program_id,
        instruction_name: "UnknownInstruction".to_owned(),
        ..InstructionSummary::default()
    }))
}

fn decode_spl_token_instruction(
    program_id: String,
    account_indices: &[u8],
    data: &[u8],
    account_keys: &[[u8; PUBKEY_BYTES]],
) -> Result<DecodedInstruction, DecodeError> {
    let tag = data.first().copied().ok_or_else(|| {
        DecodeError::new(
            "invalid_instruction_data",
            "SPL Token instruction data is empty.",
        )
    })?;

    match tag {
        TOKEN_TAG_TRANSFER => {
            let _amount = read_u64_le(data, 1, "Transfer amount")?;
            let destination = resolve_account(account_keys, account_indices, 1)?;
            Ok(DecodedInstruction::summary(InstructionSummary {
                program_id,
                instruction_name: "Transfer".to_owned(),
                destination: Some(destination),
                ..InstructionSummary::default()
            }))
        }
        TOKEN_TAG_APPROVE => {
            let amount = read_u64_le(data, 1, "Approve amount")?;
            let spender = resolve_account(account_keys, account_indices, 1)?;
            Ok(DecodedInstruction::summary(InstructionSummary {
                program_id,
                instruction_name: "Approve".to_owned(),
                delegate_amount: Some(amount),
                spender: Some(spender),
                ..InstructionSummary::default()
            }))
        }
        TOKEN_TAG_SET_AUTHORITY => {
            let authority_type = decode_authority_type(data)?;
            let new_authority = decode_coption_pubkey(data)?;
            let authority_target = new_authority.map(|key| encode_pubkey(&key));
            let _source = resolve_account(account_keys, account_indices, 0)?;
            Ok(DecodedInstruction::summary(InstructionSummary {
                program_id,
                instruction_name: "SetAuthority".to_owned(),
                authority_type,
                authority_target,
                ..InstructionSummary::default()
            }))
        }
        TOKEN_TAG_CLOSE_ACCOUNT => {
            let destination = resolve_account(account_keys, account_indices, 1)?;
            let closed_account = ClosedAccount {
                destination: destination.clone(),
                rent_lamports: 0,
            };
            Ok(DecodedInstruction {
                summary: InstructionSummary {
                    program_id,
                    instruction_name: "CloseAccount".to_owned(),
                    destination: Some(destination),
                    ..InstructionSummary::default()
                },
                closed_account: Some(closed_account),
            })
        }
        TOKEN_TAG_TRANSFER_CHECKED => {
            let _amount = read_u64_le(data, 1, "TransferChecked amount")?;
            let _decimals = data.get(9).copied().ok_or_else(|| {
                DecodeError::new(
                    "invalid_instruction_data",
                    "SPL Token TransferChecked instruction data is missing decimals.",
                )
            })?;
            let destination = resolve_account(account_keys, account_indices, 2)?;
            Ok(DecodedInstruction::summary(InstructionSummary {
                program_id,
                instruction_name: "TransferChecked".to_owned(),
                destination: Some(destination),
                ..InstructionSummary::default()
            }))
        }
        TOKEN_TAG_APPROVE_CHECKED => {
            let amount = read_u64_le(data, 1, "ApproveChecked amount")?;
            let _decimals = data.get(9).copied().ok_or_else(|| {
                DecodeError::new(
                    "invalid_instruction_data",
                    "SPL Token ApproveChecked instruction data is missing decimals.",
                )
            })?;
            let spender = resolve_account(account_keys, account_indices, 2)?;
            Ok(DecodedInstruction::summary(InstructionSummary {
                program_id,
                instruction_name: "ApproveChecked".to_owned(),
                delegate_amount: Some(amount),
                spender: Some(spender),
                ..InstructionSummary::default()
            }))
        }
        other => Ok(DecodedInstruction::summary(InstructionSummary {
            program_id,
            instruction_name: format!("UnknownTokenInstruction({other})"),
            ..InstructionSummary::default()
        })),
    }
}

fn decode_authority_type(data: &[u8]) -> Result<Option<AuthorityType>, DecodeError> {
    let tag = data.get(1).copied().ok_or_else(|| {
        DecodeError::new(
            "invalid_instruction_data",
            "SPL Token SetAuthority instruction data is missing the authority type.",
        )
    })?;

    Ok(match tag {
        0 => Some(AuthorityType::MintTokens),
        1 => Some(AuthorityType::FreezeAccount),
        2 => Some(AuthorityType::AccountOwner),
        _ => None,
    })
}

fn decode_coption_pubkey(data: &[u8]) -> Result<Option<[u8; PUBKEY_BYTES]>, DecodeError> {
    let option_tag_bytes = data.get(2..6).ok_or_else(|| {
        DecodeError::new(
            "invalid_instruction_data",
            "SPL Token SetAuthority instruction data is missing the new-authority option tag.",
        )
    })?;
    let option_tag: [u8; 4] = option_tag_bytes.try_into().map_err(|_| {
        DecodeError::new(
            "invalid_instruction_data",
            "Malformed SPL Token SetAuthority option tag.",
        )
    })?;

    match u32::from_le_bytes(option_tag) {
        0 => Ok(None),
        1 => {
            let key_bytes = data.get(6..38).ok_or_else(|| {
                DecodeError::new(
                    "invalid_instruction_data",
                    "SPL Token SetAuthority instruction data is truncated before the new authority pubkey.",
                )
            })?;
            let key: [u8; PUBKEY_BYTES] = key_bytes.try_into().map_err(|_| {
                DecodeError::new(
                    "invalid_instruction_data",
                    "Malformed SPL Token SetAuthority new authority pubkey.",
                )
            })?;
            Ok(Some(key))
        }
        _ => Err(DecodeError::new(
            "invalid_instruction_data",
            "SPL Token SetAuthority has an invalid COption tag.",
        )),
    }
}

fn read_u64_le(data: &[u8], offset: usize, field: &str) -> Result<u64, DecodeError> {
    let end = offset.checked_add(8).ok_or_else(|| {
        DecodeError::new(
            "invalid_instruction_data",
            format!("Offset overflows while reading {field}."),
        )
    })?;
    let slice = data.get(offset..end).ok_or_else(|| {
        DecodeError::new(
            "invalid_instruction_data",
            format!("Instruction data is too short to read {field}."),
        )
    })?;
    let bytes: [u8; 8] = slice.try_into().map_err(|_| {
        DecodeError::new(
            "invalid_instruction_data",
            format!("Malformed little-endian field {field}."),
        )
    })?;
    Ok(u64::from_le_bytes(bytes))
}

fn resolve_account(
    account_keys: &[[u8; PUBKEY_BYTES]],
    account_indices: &[u8],
    position: usize,
) -> Result<String, DecodeError> {
    let index = account_indices.get(position).copied().ok_or_else(|| {
        DecodeError::new(
            "invalid_account_index",
            format!("Instruction is missing the required account at position {position}."),
        )
    })?;
    let key = account_keys.get(usize::from(index)).ok_or_else(|| {
        DecodeError::new(
            "invalid_account_index",
            format!(
                "Instruction account index {index} is out of bounds for {} account keys.",
                account_keys.len()
            ),
        )
    })?;
    Ok(encode_pubkey(key))
}
