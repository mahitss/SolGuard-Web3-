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

use std::collections::BTreeMap;
use std::fmt;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;

use crate::types::{AuthorityType, ClosedAccount, InstructionSummary, SimulationSnapshot};

/// Maximum raw transaction size accepted after base64 decoding (1 MiB).
pub const MAX_TRANSACTION_BYTES: usize = 1024 * 1024;
/// Maximum base64 input length accepted before decoding.
pub const MAX_BASE64_INPUT_LEN: usize = ((MAX_TRANSACTION_BYTES + 2) / 3) * 4;
/// Maximum number of Address Lookup Tables a v0 message may declare.
pub const MAX_LOOKUP_TABLES: usize = 64;
/// Maximum total lookup accounts (writable plus readonly) a v0 message may resolve.
pub const MAX_LOOKUP_ACCOUNTS: usize = 256;
/// Maximum number of addresses accepted from one lookup table account.
pub const MAX_LOOKUP_TABLE_ADDRESSES: usize = 256;
/// Standard Solana Address Lookup Table account header length in bytes.
pub const LOOKUP_TABLE_HEADER_BYTES: usize = 56;
/// Expected `ProgramState` account type discriminator (`u32` LE) stored in
/// bytes `0..4` of a Solana Address Lookup Table account (`LookupTable = 1`).
pub const LOOKUP_TABLE_ACCOUNT_TYPE: u32 = 1;
/// Deactivation slot stored in bytes `4..12` of an active Address Lookup Table
/// account. Any finite slot means the table has begun deactivation and must not
/// be resolved.
pub const LOOKUP_TABLE_ACTIVE_DEACTIVATION_SLOT: u64 = u64::MAX;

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

fn decode_base64_to_bytes(tx_base64: &str) -> Result<Vec<u8>, DecodeError> {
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

    Ok(bytes)
}

/// Decodes a base64-encoded legacy or versioned v0 transaction into a
/// [`SimulationSnapshot`].
///
/// The base64 input length is capped before decoding, and the decoded bytes
/// are capped again before parsing. Address Lookup Table account contents are
/// never loaded here, so a v0 instruction that references a lookup account
/// returns `unresolved_lookup_account`.
///
/// # Errors
///
/// Returns a structured [`DecodeError`] for oversized input, invalid base64,
/// unsupported versioned messages, truncated data, invalid headers, compact-u16
/// overflow, out-of-bounds indices, unresolved lookup-table account references,
/// malformed instruction data, or trailing bytes.
pub fn decode_base64_transaction(tx_base64: &str) -> Result<SimulationSnapshot, DecodeError> {
    let bytes = decode_base64_to_bytes(tx_base64)?;
    decode_transaction_bytes(&bytes)
}

/// Decodes a base64-encoded transaction with caller-supplied resolved Address
/// Lookup Table addresses.
///
/// `lookup_accounts` maps each lookup table account pubkey (base58) to its
/// ordered list of address pubkeys (base58) as parsed from the on-chain
/// account data. Writable lookup accounts across tables are appended in table
/// declaration order, followed by readonly lookup accounts in table
/// declaration order, matching Solana v0 message account ordering.
///
/// # Errors
///
/// Returns a structured [`DecodeError`] for any transaction decoding failure,
/// a missing lookup table, a lookup index beyond the table's address list, or
/// an invalid base58 address.
pub fn decode_base64_transaction_with_lookups(
    tx_base64: &str,
    lookup_accounts: &BTreeMap<String, Vec<String>>,
) -> Result<SimulationSnapshot, DecodeError> {
    let bytes = decode_base64_to_bytes(tx_base64)?;
    decode_transaction_bytes_with_lookups(&bytes, Some(lookup_accounts))
}

/// Extracts the distinct Address Lookup Table account pubkeys declared by a v0
/// transaction, in first-seen order.
///
/// Returns an empty vector for legacy transactions or v0 transactions with no
/// lookup table section. Does not resolve any lookup accounts.
///
/// # Errors
///
/// Returns a structured [`DecodeError`] when the transaction cannot be parsed.
pub fn extract_lookup_table_keys(tx_base64: &str) -> Result<Vec<String>, DecodeError> {
    let bytes = decode_base64_to_bytes(tx_base64)?;
    let parsed = parse_transaction(&bytes)?;
    let mut keys: Vec<String> = Vec::new();
    for table in &parsed.lookup_tables {
        let key = encode_pubkey(&table.key);
        if !keys.contains(&key) {
            keys.push(key);
        }
    }
    Ok(keys)
}

/// Parses standard Solana Address Lookup Table account data into ordered
/// base58-encoded address pubkeys.
///
/// The standard layout is a 56-byte header followed by contiguous 32-byte
/// pubkeys: `0..4` account type (`u32` LE, must be
/// [`LOOKUP_TABLE_ACCOUNT_TYPE`] = `1`), `4..12` deactivation slot,
/// `12..20` last extended slot, `20` last extended slot start index,
/// `21` authority option tag, `22..54` authority pubkey, `54..56` padding.
/// The remaining header fields are skipped; the trailing region must be
/// exactly divisible by 32 bytes. An active table must store
/// [`LOOKUP_TABLE_ACTIVE_DEACTIVATION_SLOT`] (`u64::MAX`) in bytes `4..12`;
/// finite deactivation slots are rejected so stale addresses are never
/// resolved.
///
/// # Errors
///
/// Returns `lookup_table_truncated` when the data is shorter than 56 bytes,
/// `invalid_lookup_table_account_type` when bytes `0..4` are not the
/// `ProgramState::LookupTable` discriminator `1`, `lookup_table_deactivated`
/// when bytes `4..12` hold a finite deactivation slot, `lookup_table_misaligned`
/// when the bytes after the header are not a multiple of 32, and
/// `lookup_table_too_large` when more than [`MAX_LOOKUP_TABLE_ADDRESSES`]
/// addresses are present.
pub fn parse_lookup_table_account(data: &[u8]) -> Result<Vec<String>, DecodeError> {
    if data.len() < LOOKUP_TABLE_HEADER_BYTES {
        return Err(DecodeError::new(
            "lookup_table_truncated",
            format!(
                "Address Lookup Table account data is {} byte(s); the {LOOKUP_TABLE_HEADER_BYTES}-byte header is required.",
                data.len()
            ),
        ));
    }
    let Some(account_type_bytes) = data.get(0..4) else {
        return Err(DecodeError::new(
            "lookup_table_truncated",
            "Address Lookup Table account data is missing the account type discriminator.",
        ));
    };
    let account_type = u32::from_le_bytes([
        account_type_bytes[0],
        account_type_bytes[1],
        account_type_bytes[2],
        account_type_bytes[3],
    ]);
    if account_type != LOOKUP_TABLE_ACCOUNT_TYPE {
        return Err(DecodeError::new(
            "invalid_lookup_table_account_type",
            format!(
                "Address Lookup Table account type discriminator is {account_type}; expected {LOOKUP_TABLE_ACCOUNT_TYPE} (LookupTable)."
            ),
        ));
    }
    let deactivation_slot = data
        .get(4..12)
        .and_then(|slice| <[u8; 8]>::try_from(slice).ok())
        .map(u64::from_le_bytes)
        .ok_or_else(|| {
            DecodeError::new(
                "lookup_table_truncated",
                "Address Lookup Table account data is missing the deactivation slot.",
            )
        })?;
    if deactivation_slot != LOOKUP_TABLE_ACTIVE_DEACTIVATION_SLOT {
        return Err(DecodeError::new(
            "lookup_table_deactivated",
            format!(
                "Address Lookup Table is deactivated at slot {deactivation_slot}; active tables must use deactivation slot {LOOKUP_TABLE_ACTIVE_DEACTIVATION_SLOT}."
            ),
        ));
    }
    let Some(address_bytes) = data.get(LOOKUP_TABLE_HEADER_BYTES..) else {
        return Err(DecodeError::new(
            "lookup_table_truncated",
            "Address Lookup Table account data is missing the address region.",
        ));
    };
    let remainder = address_bytes.len() % PUBKEY_BYTES;
    if remainder != 0 {
        return Err(DecodeError::new(
            "lookup_table_misaligned",
            format!(
                "Address Lookup Table account data has {remainder} trailing byte(s) after the {LOOKUP_TABLE_HEADER_BYTES}-byte header; address bytes must be a multiple of {PUBKEY_BYTES}."
            ),
        ));
    }
    let address_count = address_bytes.len() / PUBKEY_BYTES;
    if address_count > MAX_LOOKUP_TABLE_ADDRESSES {
        return Err(DecodeError::new(
            "lookup_table_too_large",
            format!(
                "Address Lookup Table account contains {address_count} address(es); the maximum is {MAX_LOOKUP_TABLE_ADDRESSES}."
            ),
        ));
    }

    let mut addresses = Vec::with_capacity(address_count);
    for chunk in address_bytes.chunks_exact(PUBKEY_BYTES) {
        let key: [u8; PUBKEY_BYTES] = chunk.try_into().map_err(|_| {
            DecodeError::new(
                "lookup_table_misaligned",
                "Address Lookup Table account contains a malformed 32-byte address entry.",
            )
        })?;
        addresses.push(encode_pubkey(&key));
    }
    Ok(addresses)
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
    decode_transaction_bytes_with_lookups(bytes, None)
}

fn decode_transaction_bytes_with_lookups(
    bytes: &[u8],
    lookup_accounts: Option<&BTreeMap<String, Vec<String>>>,
) -> Result<SimulationSnapshot, DecodeError> {
    let parsed = parse_transaction(bytes)?;
    let ParsedTransaction {
        is_versioned,
        account_keys: static_account_keys,
        compiled_instructions,
        lookup_tables,
        declared_lookup_accounts,
    } = parsed;
    let static_account_count = static_account_keys.len();
    let lookups_resolved = lookup_accounts.is_some();
    let account_keys = if let Some(lookup_accounts) = lookup_accounts {
        resolve_lookup_account_keys(&static_account_keys, &lookup_tables, lookup_accounts)?
    } else {
        static_account_keys
    };

    let signer_key = account_keys.first().ok_or_else(|| {
        DecodeError::new("invalid_header", "Message must contain a signer account key.")
    })?;

    let mut instructions = Vec::with_capacity(compiled_instructions.len());
    let mut closed_token_accounts = Vec::new();
    for instruction in &compiled_instructions {
        let program_index = usize::from(instruction.program_id_index);
        let program_key = match account_keys.get(program_index) {
            Some(key) => key,
            None if is_versioned && !lookups_resolved => {
                return Err(unresolved_lookup_account_error(
                    "program",
                    program_index,
                    static_account_count,
                    declared_lookup_accounts,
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
            if is_versioned && !lookups_resolved {
                return Err(unresolved_lookup_account_error(
                    "account",
                    account_index,
                    static_account_count,
                    declared_lookup_accounts,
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
        token_balance_diffs: Vec::new(),
    })
}

struct LookupTableSection {
    key: [u8; PUBKEY_BYTES],
    writable_indexes: Vec<u8>,
    readonly_indexes: Vec<u8>,
}

struct ParsedTransaction<'a> {
    is_versioned: bool,
    account_keys: Vec<[u8; PUBKEY_BYTES]>,
    compiled_instructions: Vec<CompiledInstruction<'a>>,
    lookup_tables: Vec<LookupTableSection>,
    declared_lookup_accounts: usize,
}

fn parse_transaction(bytes: &[u8]) -> Result<ParsedTransaction<'_>, DecodeError> {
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
    let (lookup_tables, declared_lookup_accounts) = if is_versioned {
        read_address_table_lookups(&mut cursor)?
    } else {
        (Vec::new(), 0)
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

    Ok(ParsedTransaction {
        is_versioned,
        account_keys,
        compiled_instructions,
        lookup_tables,
        declared_lookup_accounts,
    })
}

fn resolve_lookup_account_keys(
    static_keys: &[[u8; PUBKEY_BYTES]],
    lookup_tables: &[LookupTableSection],
    lookup_accounts: &BTreeMap<String, Vec<String>>,
) -> Result<Vec<[u8; PUBKEY_BYTES]>, DecodeError> {
    let mut keys = Vec::with_capacity(static_keys.len().saturating_add(MAX_LOOKUP_ACCOUNTS));
    keys.extend_from_slice(static_keys);

    for table in lookup_tables {
        append_lookup_indexes(&mut keys, table, &table.writable_indexes, lookup_accounts)?;
    }
    for table in lookup_tables {
        append_lookup_indexes(&mut keys, table, &table.readonly_indexes, lookup_accounts)?;
    }

    Ok(keys)
}

fn append_lookup_indexes(
    keys: &mut Vec<[u8; PUBKEY_BYTES]>,
    table: &LookupTableSection,
    indexes: &[u8],
    lookup_accounts: &BTreeMap<String, Vec<String>>,
) -> Result<(), DecodeError> {
    if indexes.is_empty() {
        return Ok(());
    }
    let table_key = encode_pubkey(&table.key);
    let Some(addresses) = lookup_accounts.get(&table_key) else {
        return Err(DecodeError::new(
            "lookup_table_missing",
            format!(
                "Address Lookup Table {table_key} is required by the transaction but was not provided."
            ),
        ));
    };
    for &index in indexes {
        let address = addresses.get(usize::from(index)).ok_or_else(|| {
            DecodeError::new(
                "lookup_table_index_out_of_bounds",
                format!(
                    "Address Lookup Table {table_key} index {index} is out of bounds for {} address(es).",
                    addresses.len()
                ),
            )
        })?;
        let key = decode_pubkey(address).map_err(|_| {
            DecodeError::new(
                "invalid_lookup_account",
                format!(
                    "Address Lookup Table {table_key} contains an invalid base58-encoded 32-byte address at index {index}."
                ),
            )
        })?;
        keys.push(key);
    }
    Ok(())
}

fn decode_pubkey(encoded: &str) -> Result<[u8; PUBKEY_BYTES], DecodeError> {
    const ALPHABET: &[u8; 58] = b"123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

    if encoded.len() < PUBKEY_BYTES || encoded.len() > 44 {
        return Err(DecodeError::new(
            "invalid_lookup_account",
            "Base58 pubkey length must be between 32 and 44 characters.",
        ));
    }

    let mut bytes: Vec<u8> = Vec::with_capacity(44);
    for &character in encoded.as_bytes() {
        let digit = ALPHABET
            .iter()
            .position(|&candidate| candidate == character)
            .ok_or_else(|| {
                DecodeError::new("invalid_lookup_account", "Invalid base58 character.")
            })?;
        let mut carry = digit as u32;
        for byte in &mut bytes {
            let value = u32::from(*byte) * 58 + carry;
            *byte = (value & 0xff) as u8;
            carry = value >> 8;
        }
        while carry > 0 {
            bytes.push((carry & 0xff) as u8);
            carry >>= 8;
        }
    }

    let leading_ones = encoded.bytes().take_while(|&byte| byte == b'1').count();
    if bytes.len().saturating_add(leading_ones) > PUBKEY_BYTES {
        return Err(DecodeError::new(
            "invalid_lookup_account",
            "Base58 pubkey exceeds 32 bytes.",
        ));
    }

    let mut key = [0u8; PUBKEY_BYTES];
    for (offset, byte) in bytes.iter().enumerate() {
        let position = PUBKEY_BYTES - 1 - offset;
        key[position] = *byte;
    }
    if encode_pubkey(&key) != encoded {
        return Err(DecodeError::new(
            "invalid_lookup_account",
            "Base58 pubkey is not a canonical 32-byte key.",
        ));
    }
    Ok(key)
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

/// Parses the v0 Address Lookup Table section into table sections and returns
/// the total number of declared lookup accounts (writable plus readonly).
/// Table account contents are not part of the transaction and are never loaded
/// here. Table and declared-account counts are capped to prevent memory
/// exhaustion from adversarial payloads.
fn read_address_table_lookups(
    cursor: &mut Cursor<'_>,
) -> Result<(Vec<LookupTableSection>, usize), DecodeError> {
    let lookup_count = usize::from(cursor.read_compact_u16("address lookup table count")?);
    if lookup_count > MAX_LOOKUP_TABLES {
        return Err(DecodeError::new(
            "too_many_lookup_tables",
            format!(
                "Transaction declares {lookup_count} Address Lookup Tables; the maximum is {MAX_LOOKUP_TABLES}."
            ),
        ));
    }

    let mut tables = Vec::with_capacity(lookup_count);
    let mut declared_lookup_accounts: usize = 0;

    for _ in 0..lookup_count {
        let key_bytes = cursor.read_slice(PUBKEY_BYTES, "address lookup table key")?;
        let key: [u8; PUBKEY_BYTES] = key_bytes.try_into().map_err(|_| {
            DecodeError::new(
                "invalid_header",
                "Malformed address lookup table key in message.",
            )
        })?;

        let writable_count =
            usize::from(cursor.read_compact_u16("address lookup table writable index count")?);
        declared_lookup_accounts = declared_lookup_accounts
            .checked_add(writable_count)
            .ok_or_else(|| {
                DecodeError::new(
                    "invalid_header",
                    "Address lookup table account count overflows the input buffer.",
                )
            })?;
        if declared_lookup_accounts > MAX_LOOKUP_ACCOUNTS {
            return Err(too_many_lookup_accounts_error(declared_lookup_accounts));
        }
        let writable_indexes =
            cursor.read_slice(writable_count, "address lookup table writable indexes")?;

        let readonly_count =
            usize::from(cursor.read_compact_u16("address lookup table readonly index count")?);
        declared_lookup_accounts = declared_lookup_accounts
            .checked_add(readonly_count)
            .ok_or_else(|| {
                DecodeError::new(
                    "invalid_header",
                    "Address lookup table account count overflows the input buffer.",
                )
            })?;
        if declared_lookup_accounts > MAX_LOOKUP_ACCOUNTS {
            return Err(too_many_lookup_accounts_error(declared_lookup_accounts));
        }
        let readonly_indexes =
            cursor.read_slice(readonly_count, "address lookup table readonly indexes")?;

        tables.push(LookupTableSection {
            key,
            writable_indexes: writable_indexes.to_vec(),
            readonly_indexes: readonly_indexes.to_vec(),
        });
    }

    Ok((tables, declared_lookup_accounts))
}

fn too_many_lookup_accounts_error(declared: usize) -> DecodeError {
    DecodeError::new(
        "too_many_lookup_accounts",
        format!(
            "Transaction declares {declared} lookup accounts; the maximum is {MAX_LOOKUP_ACCOUNTS}."
        ),
    )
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
