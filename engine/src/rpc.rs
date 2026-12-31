//! Optional Solana JSON-RPC simulation client.
//!
//! SG-M007.1 adds an optional RPC adapter that enriches a decoded
//! [`SimulationSnapshot`] with real pre/post SOL lamport balances when
//! `SOLANA_RPC_URL` is configured. The adapter is strictly optional: when the
//! env var is unset or empty, `POST /decode-evaluate` continues using pure
//! offline wire decoding unchanged.
//!
//! The client never logs `SOLANA_RPC_URL` (which often embeds an API key in
//! the query string) and never includes it in error messages. Hostnames are
//! resolved with the standard library, and `https://` endpoints are supported
//! with rustls and the bundled webpki root certificates.

use std::collections::BTreeMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpStream, ToSocketAddrs};
use std::sync::Arc;
use std::time::Duration;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use serde_json::Value;

use crate::decoder::{
    MAX_LOOKUP_TABLES, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, encode_pubkey,
    parse_lookup_table_account,
};
use crate::types::TokenBalanceDiff;

/// Maximum RPC response body size (1 MiB).
pub const MAX_RPC_RESPONSE_BYTES: usize = 1024 * 1024;
/// Default RPC request timeout.
pub const DEFAULT_RPC_TIMEOUT: Duration = Duration::from_secs(5);
/// Minimum byte length of the base SPL Token account layout: mint (32),
/// owner (32), and amount (`u64` LE, 8) occupy bytes `0..72`.
pub const SPL_TOKEN_ACCOUNT_BASE_LEN: usize = 72;
/// Maximum number of candidate token accounts inspected per simulation.
pub const MAX_TOKEN_ACCOUNTS_INSPECTED: usize = 32;

const SOLANA_RPC_URL_ENV: &str = "SOLANA_RPC_URL";
const DEFAULT_HTTP_PORT: u16 = 80;
const DEFAULT_HTTPS_PORT: u16 = 443;

/// Maximum number of log lines to parse from `simulateTransaction` logs.
const MAX_LOG_LINES: usize = 100;
/// Maximum length of a single log line to consider.
const MAX_LOG_LINE_LEN: usize = 1000;
/// Minimum invoke depth to treat as a nested CPI (depth >= 2 means not the
/// top-level transaction instruction).
const MIN_CPI_INVOKE_DEPTH: u8 = 2;

/// Structured RPC error with stable machine-readable codes and HTTP statuses.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RpcError {
    /// RPC simulation requested but `SOLANA_RPC_URL` is unset or empty.
    NotConfigured,
    /// `SOLANA_RPC_URL` is set but not a valid http:// or https:// URL.
    InvalidUrl,
    /// TCP connection or HTTP request transport failure.
    RequestFailed,
    /// RPC request exceeded the configured timeout.
    Timeout,
    /// RPC response exceeded the 1 MiB size cap.
    ResponseTooLarge,
    /// RPC response was not valid JSON-RPC or was missing expected fields.
    InvalidResponse,
    /// RPC returned missing, null, or malformed lookup table account data.
    InvalidAccountData,
}

impl RpcError {
    /// Stable machine-readable error code suitable for API error envelopes.
    #[must_use]
    pub fn code(&self) -> &'static str {
        match self {
            Self::NotConfigured => "rpc_not_configured",
            Self::InvalidUrl => "rpc_invalid_url",
            Self::RequestFailed => "rpc_request_failed",
            Self::Timeout => "rpc_timeout",
            Self::ResponseTooLarge => "rpc_response_too_large",
            Self::InvalidResponse => "rpc_invalid_response",
            Self::InvalidAccountData => "rpc_invalid_account_data",
        }
    }

    /// HTTP status code to return for this error.
    #[must_use]
    pub fn status(&self) -> u16 {
        match self {
            Self::NotConfigured => 503,
            Self::InvalidUrl => 400,
            Self::RequestFailed => 502,
            Self::Timeout => 504,
            Self::ResponseTooLarge => 502,
            Self::InvalidResponse => 502,
            Self::InvalidAccountData => 502,
        }
    }

    /// Human-readable explanation that never contains the RPC URL.
    #[must_use]
    pub fn message(&self) -> String {
        match self {
            Self::NotConfigured => {
                "RPC simulation is not configured. Set SOLANA_RPC_URL to enable simulate_rpc."
                    .to_owned()
            }
            Self::InvalidUrl => {
                "SOLANA_RPC_URL must be http:// or https:// with a host.".to_owned()
            }
            Self::RequestFailed => "RPC request failed.".to_owned(),
            Self::Timeout => "RPC request timed out.".to_owned(),
            Self::ResponseTooLarge => "RPC response exceeded the 1 MiB limit.".to_owned(),
            Self::InvalidResponse => "RPC returned an invalid response.".to_owned(),
            Self::InvalidAccountData => {
                "RPC returned missing or malformed lookup table account data.".to_owned()
            }
        }
    }
}

/// Result of an RPC simulation enrichment: pre and post SOL lamport balances,
/// nested CPI program IDs from simulation logs, and derived SPL token balance
/// diffs for touched token accounts.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RpcSimulationResult {
    /// Signer SOL balance before simulation, in lamports.
    pub pre_sol_lamports: u64,
    /// Signer SOL balance after simulation, in lamports.
    pub post_sol_lamports: u64,
    /// Program IDs invoked at depth >= 2 from `simulateTransaction` logs.
    pub cpi_calls: Vec<String>,
    /// Non-zero SPL Token / Token-2022 balance changes derived from pre
    /// (`getMultipleAccounts`) and post (`simulateTransaction`) account data.
    pub token_balance_diffs: Vec<TokenBalanceDiff>,
}

/// Base fields parsed from a standard SPL Token account layout.
#[derive(Debug, Clone, PartialEq, Eq)]
struct ParsedTokenAccount {
    mint: String,
    amount: u64,
}

/// Post-simulation state for one inspected token account.
#[derive(Debug, Clone, PartialEq, Eq)]
enum TokenPostState {
    /// The RPC response did not include usable data for this account.
    Missing,
    /// The account was explicitly returned as `null` (closed/removed).
    Closed,
    /// The account data parsed as an SPL Token account.
    Parsed(ParsedTokenAccount),
}

/// Reads and validates `SOLANA_RPC_URL` from the environment.
///
/// Returns `Ok(None)` when unset or empty (RPC simulation disabled).
/// Returns `Ok(Some(url))` when set and valid.
/// Returns `Err(RpcError::InvalidUrl)` when set but not a valid http/https URL.
pub fn rpc_url_from_env() -> Result<Option<String>, RpcError> {
    match std::env::var(SOLANA_RPC_URL_ENV) {
        Ok(url) if !url.is_empty() => {
            if !validate_rpc_url(&url) {
                return Err(RpcError::InvalidUrl);
            }
            Ok(Some(url))
        }
        _ => Ok(None),
    }
}

/// Validates that the URL uses `http://` or `https://` with a non-empty host.
///
/// Never logs the URL.
fn validate_rpc_url(url: &str) -> bool {
    let Some((scheme, rest)) = url.split_once("://") else {
        return false;
    };
    if scheme != "http" && scheme != "https" {
        return false;
    }
    // Host is the portion before the first /, ?, or #.
    let host_end = rest
        .find(|c| c == '/' || c == '?' || c == '#')
        .unwrap_or(rest.len());
    let host = &rest[..host_end];
    !host.is_empty() && host.is_ascii() && !host.contains(' ')
}

/// RPC client for Solana JSON-RPC simulation.
pub struct SolanaRpcClient {
    host: String,
    port: u16,
    path: String,
    timeout: Duration,
    use_tls: bool,
}

impl SolanaRpcClient {
    /// Creates a client from a validated RPC URL.
    pub fn new(url: String, timeout: Duration) -> Self {
        let (host, port, path) = parse_url(&url);
        let use_tls = url.starts_with("https://");
        Self {
            host,
            port,
            path,
            timeout,
            use_tls,
        }
    }

    /// Simulates a transaction and returns pre/post SOL lamport balances plus
    /// derived SPL token balance diffs for the signer's token accounts.
    ///
    /// Calls `getBalance` for the signer (pre balance), discovers the signer's
    /// SPL Token / Token-2022 accounts, fetches their pre balances via
    /// `getMultipleAccounts`, and simulates the transaction to obtain post
    /// balances. Never logs the RPC URL.
    pub fn simulate(
        &self,
        tx_base64: &str,
        signer_pubkey: &str,
    ) -> Result<RpcSimulationResult, RpcError> {
        self.simulate_with_referenced_accounts(tx_base64, signer_pubkey, &[])
    }

    /// Simulates a transaction and additionally inspects signer-associated
    /// token accounts plus any address referenced by the decoded transaction.
    ///
    /// Token discovery and token-account RPC enrichment are best-effort: a
    /// failed discovery call, malformed account data, non-SPL accounts, or
    /// unchanged balances are skipped without failing the simulation. SOL
    /// balance retrieval and `simulateTransaction` remain fatal on RPC failure.
    /// Never logs or returns the RPC URL.
    pub fn simulate_with_referenced_accounts(
        &self,
        tx_base64: &str,
        signer_pubkey: &str,
        referenced_accounts: &[String],
    ) -> Result<RpcSimulationResult, RpcError> {
        let pre = self.get_balance(signer_pubkey)?;
        let token_accounts =
            self.discover_token_accounts(signer_pubkey, referenced_accounts);
        let pre_token_accounts = self.get_token_accounts_pre(&token_accounts);
        let (post, cpi_calls, post_token_states) =
            self.simulate_transaction(tx_base64, signer_pubkey, &token_accounts)?;
        let token_balance_diffs = derive_token_balance_diffs(
            &token_accounts,
            &pre_token_accounts,
            &post_token_states,
        );
        Ok(RpcSimulationResult {
            pre_sol_lamports: pre,
            post_sol_lamports: post,
            cpi_calls,
            token_balance_diffs,
        })
    }

    /// Discovers candidate token account addresses from the signer's SPL Token
    /// and Token-2022 accounts plus addresses referenced by the transaction.
    /// Caps the total number of inspected accounts and deduplicates entries.
    fn discover_token_accounts(
        &self,
        signer_pubkey: &str,
        referenced_accounts: &[String],
    ) -> Vec<String> {
        let mut accounts: Vec<String> = Vec::new();
        for program_id in [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID] {
            for pubkey in self.get_token_accounts_by_owner(signer_pubkey, program_id) {
                push_unique_token_account(
                    &mut accounts,
                    signer_pubkey,
                    &pubkey,
                );
            }
        }
        for account in referenced_accounts {
            push_unique_token_account(&mut accounts, signer_pubkey, account);
        }
        accounts
    }

    /// Calls `getTokenAccountsByOwner` for one token program and extracts
    /// candidate token account pubkeys.
    ///
    /// Best-effort: any RPC/transport error or malformed result returns an
    /// empty list so token enrichment never fails the underlying simulation.
    fn get_token_accounts_by_owner(
        &self,
        owner_pubkey: &str,
        program_id: &str,
    ) -> Vec<String> {
        let params = serde_json::json!([
            owner_pubkey,
            {"programId": program_id},
            {"encoding": "base64"}
        ]);
        let body = match serde_json::to_string(&jsonrpc_request(
            3,
            "getTokenAccountsByOwner",
            &params,
        )) {
            Ok(body) => body,
            Err(_) => return Vec::new(),
        };
        let response = match self.post_json(&body) {
            Ok(response) => response,
            Err(_) => return Vec::new(),
        };
        let result = match extract_result(&response) {
            Ok(result) => result,
            Err(_) => return Vec::new(),
        };
        let Some(value) = result.get("value").and_then(Value::as_array) else {
            return Vec::new();
        };
        value
            .iter()
            .take(MAX_TOKEN_ACCOUNTS_INSPECTED)
            .filter_map(|entry| entry.get("pubkey").and_then(Value::as_str))
            .map(str::to_owned)
            .collect()
    }

    /// Fetches pre-simulation account data for candidate token accounts via
    /// `getMultipleAccounts` with base64 encoding.
    ///
    /// Returns `None` entries for missing/null/malformed/non-SPL accounts.
    /// Best-effort: any RPC/transport error returns an all-`None` vector.
    fn get_token_accounts_pre(
        &self,
        token_accounts: &[String],
    ) -> Vec<Option<ParsedTokenAccount>> {
        let empty = vec![None; token_accounts.len()];
        if token_accounts.is_empty() {
            return empty;
        }
        let params = serde_json::json!([token_accounts, {"encoding": "base64"}]);
        let body = match serde_json::to_string(&jsonrpc_request(
            4,
            "getMultipleAccounts",
            &params,
        )) {
            Ok(body) => body,
            Err(_) => return empty,
        };
        let response = match self.post_json(&body) {
            Ok(response) => response,
            Err(_) => return empty,
        };
        let result = match extract_result(&response) {
            Ok(result) => result,
            Err(_) => return empty,
        };
        let Some(accounts) = result.get("value").and_then(Value::as_array) else {
            return empty;
        };
        if accounts.len() != token_accounts.len() {
            return empty;
        }
        accounts
            .iter()
            .map(parse_token_account_entry)
            .collect()
    }

    /// Fetches and parses Address Lookup Table accounts via the
    /// `getMultipleAccounts` JSON-RPC method with `encoding: "base64"`.
    ///
    /// Reuses the existing 5-second timeout, 1 MiB response cap, and secret-safe
    /// URL handling. Missing, null, or malformed account data maps to
    /// [`RpcError::InvalidAccountData`] (HTTP 502). Never logs or returns the
    /// RPC URL.
    pub fn get_multiple_accounts(
        &self,
        table_keys: &[String],
    ) -> Result<BTreeMap<String, Vec<String>>, RpcError> {
        if table_keys.is_empty() {
            return Ok(BTreeMap::new());
        }
        if table_keys.len() > MAX_LOOKUP_TABLES {
            return Err(RpcError::InvalidAccountData);
        }

        let params = serde_json::json!([table_keys, {"encoding": "base64"}]);
        let body = serde_json::to_string(&jsonrpc_request(1, "getMultipleAccounts", &params))
            .map_err(|_| RpcError::InvalidResponse)?;
        let response = self.post_json(&body)?;
        let result = extract_result(&response)?;
        let accounts = result
            .get("value")
            .and_then(Value::as_array)
            .ok_or(RpcError::InvalidAccountData)?;
        if accounts.len() != table_keys.len() {
            return Err(RpcError::InvalidAccountData);
        }

        let mut resolved = BTreeMap::new();
        for (table_key, account) in table_keys.iter().zip(accounts.iter()) {
            let data = account.get("data").ok_or(RpcError::InvalidAccountData)?;
            let data_parts = data.as_array().ok_or(RpcError::InvalidAccountData)?;
            let [encoded_value, encoding_value] = data_parts.as_slice() else {
                return Err(RpcError::InvalidAccountData);
            };
            let encoded = encoded_value
                .as_str()
                .ok_or(RpcError::InvalidAccountData)?;
            let encoding = encoding_value
                .as_str()
                .ok_or(RpcError::InvalidAccountData)?;
            if encoding != "base64" {
                return Err(RpcError::InvalidAccountData);
            }
            let account_bytes = STANDARD
                .decode(encoded)
                .map_err(|_| RpcError::InvalidAccountData)?;
            let addresses = parse_lookup_table_account(&account_bytes)
                .map_err(|_| RpcError::InvalidAccountData)?;
            resolved.insert(table_key.clone(), addresses);
        }
        Ok(resolved)
    }

    /// Calls the `getBalance` JSON-RPC method for a pubkey.
    fn get_balance(&self, pubkey: &str) -> Result<u64, RpcError> {
        let params = serde_json::json!([pubkey, {}]);
        let body = serde_json::to_string(&jsonrpc_request(1, "getBalance", &params))
            .map_err(|_| RpcError::InvalidResponse)?;
        let response = self.post_json(&body)?;
        let result = extract_result(&response)?;
        result
            .get("value")
            .and_then(Value::as_u64)
            .ok_or(RpcError::InvalidResponse)
    }

    /// Calls the `simulateTransaction` JSON-RPC method.
    ///
    /// Requests the signer account first (for post SOL balance) followed by
    /// any inspected token accounts, all with base64 account data. Returns the
    /// post SOL balance, CPI program IDs extracted from logs (invoke depth
    /// >= 2), and parsed post states for the token accounts. Never fails if
    /// logs are absent or empty.
    fn simulate_transaction(
        &self,
        tx_base64: &str,
        signer_pubkey: &str,
        token_accounts: &[String],
    ) -> Result<(u64, Vec<String>, Vec<TokenPostState>), RpcError> {
        let mut addresses = Vec::with_capacity(1 + token_accounts.len());
        addresses.push(Value::String(signer_pubkey.to_owned()));
        addresses.extend(token_accounts.iter().cloned().map(Value::String));
        let params = serde_json::json!([
            tx_base64,
            {
                "encoding": "base64",
                "sigVerify": false,
                "replaceRecentBlockhash": true,
                "accounts": {
                    "encoding": "base64",
                    "addresses": addresses
                }
            }
        ]);
        let body = serde_json::to_string(&jsonrpc_request(2, "simulateTransaction", &params))
            .map_err(|_| RpcError::InvalidResponse)?;
        let mut response = self.post_json(&body)?;

        // Some public RPC endpoints cap the per-simulation account list (for
        // example devnet allows only the signer). Token balance enrichment is
        // best-effort, so retry with just the signer to still obtain SOL
        // pre/post balances instead of failing the whole simulation.
        if response.get("error").is_some() && !token_accounts.is_empty() {
            let signer_only_params = serde_json::json!([
                tx_base64,
                {
                    "encoding": "base64",
                    "sigVerify": false,
                    "replaceRecentBlockhash": true,
                    "accounts": {
                        "encoding": "base64",
                        "addresses": [signer_pubkey]
                    }
                }
            ]);
            let signer_only_body =
                serde_json::to_string(&jsonrpc_request(2, "simulateTransaction", &signer_only_params))
                    .map_err(|_| RpcError::InvalidResponse)?;
            response = self.post_json(&signer_only_body)?;
        }

        let result = extract_result(&response)?;
        let accounts = result
            .get("value")
            .and_then(|v| v.get("accounts"))
            .and_then(|v| v.as_array())
            .ok_or(RpcError::InvalidResponse)?;
        let first = accounts.first().ok_or(RpcError::InvalidResponse)?;
        let post = first
            .get("lamports")
            .and_then(Value::as_u64)
            .ok_or(RpcError::InvalidResponse)?;

        // Extract nested CPI program IDs from simulation logs, if present.
        // Never fail if logs are absent or empty.
        let post_token_states = token_accounts
            .iter()
            .enumerate()
            .map(|(index, _)| match accounts.get(index + 1) {
                None => TokenPostState::Missing,
                Some(account) if account.is_null() => TokenPostState::Closed,
                Some(account) => match parse_token_account_entry(account) {
                    Some(parsed) => TokenPostState::Parsed(parsed),
                    None => TokenPostState::Missing,
                },
            })
            .collect();

        let cpi_calls = result
            .get("value")
            .and_then(|v| v.get("logs"))
            .and_then(|v| v.as_array())
            .map_or(Vec::new(), |logs| {
                extract_cpi_from_logs(logs)
            });

        Ok((post, cpi_calls, post_token_states))
    }

    /// Sends an HTTP POST JSON request to the RPC endpoint.
    ///
    /// Resolves hostnames via the system resolver, supports both `http://`
    /// and `https://` endpoints, enforces the connection timeout and 1 MiB
    /// response size cap. Never logs the RPC URL.
    fn post_json(&self, body: &str) -> Result<Value, RpcError> {
        let resolved: Vec<SocketAddr> = (self.host.as_str(), self.port)
            .to_socket_addrs()
            .map_err(|_| RpcError::RequestFailed)?
            .collect();

        let mut connected = None;
        for socket_addr in resolved {
            if let Ok(stream) = TcpStream::connect_timeout(&socket_addr, self.timeout) {
                connected = Some(stream);
                break;
            }
        }
        let stream = connected.ok_or(RpcError::RequestFailed)?;
        stream
            .set_read_timeout(Some(self.timeout))
            .map_err(|_| RpcError::RequestFailed)?;
        stream
            .set_write_timeout(Some(self.timeout))
            .map_err(|_| RpcError::RequestFailed)?;

        let request = format!(
            "POST {} HTTP/1.1\r\nHost: {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            self.path, self.host, body.len(), body
        );

        if self.use_tls {
            let server_name = rustls::pki_types::ServerName::try_from(self.host.clone())
                .map_err(|_| RpcError::RequestFailed)?;
            let config = tls_client_config()?;
            let connection = rustls::ClientConnection::new(Arc::new(config), server_name)
                .map_err(|_| RpcError::RequestFailed)?;
            let tls_stream = rustls::StreamOwned::new(connection, stream);
            exchange_json(tls_stream, &request)
        } else {
            exchange_json(stream, &request)
        }
    }
}

/// Builds a rustls client configuration with the bundled Mozilla root store.
///
/// Uses the `ring` provider (no extra build toolchain needed in the runtime
/// image). rustls marks the ring provider deprecated only because it lacks
/// post-quantum key exchange; classical TLS is appropriate for JSON-RPC here.
#[allow(deprecated)]
fn tls_client_config() -> Result<rustls::ClientConfig, RpcError> {
    let mut roots = rustls::RootCertStore::empty();
    roots.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
    let provider = Arc::new(rustls::crypto::ring::default_provider());
    let config = rustls::ClientConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()
        .map_err(|_| RpcError::RequestFailed)?
        .with_root_certificates(roots)
        .with_no_client_auth();
    Ok(config)
}

/// Writes one HTTP/1.1 request over `stream` and parses its JSON response.
///
/// Enforces the 1 MiB response size cap. Works for both plain TCP and TLS
/// streams. Never logs the request or response body.
fn exchange_json<S: Read + Write>(mut stream: S, request: &str) -> Result<Value, RpcError> {
    stream
        .write_all(request.as_bytes())
        .map_err(|_| RpcError::RequestFailed)?;
    stream.flush().map_err(|_| RpcError::RequestFailed)?;

    let mut reader = BufReader::new(stream);

    // Read and discard the status line.
    let mut status_line = String::new();
    reader
        .read_line(&mut status_line)
        .map_err(|_| RpcError::RequestFailed)?;

    // Read and discard headers until the blank line.
    loop {
        let mut line = String::new();
        let bytes = reader
            .read_line(&mut line)
            .map_err(|_| RpcError::RequestFailed)?;
        if bytes == 0 || line == "\r\n" || line == "\n" {
            break;
        }
    }

    // Read the body with a 1 MiB cap.
    let mut body = Vec::new();
    let mut limited = reader.take(MAX_RPC_RESPONSE_BYTES as u64 + 1);
    limited
        .read_to_end(&mut body)
        .map_err(|_| RpcError::RequestFailed)?;
    if body.len() > MAX_RPC_RESPONSE_BYTES {
        return Err(RpcError::ResponseTooLarge);
    }

    serde_json::from_slice(&body).map_err(|_| RpcError::InvalidResponse)
}

/// Adds a non-empty candidate token account address if it is not the signer,
/// not already present, and the inspected-account cap has not been reached.
fn push_unique_token_account(accounts: &mut Vec<String>, signer_pubkey: &str, candidate: &str) {
    if candidate.is_empty()
        || candidate == signer_pubkey
        || accounts.len() >= MAX_TOKEN_ACCOUNTS_INSPECTED
        || accounts.iter().any(|existing| existing == candidate)
    {
        return;
    }
    accounts.push(candidate.to_owned());
}

/// Bounds-checked parser for the base SPL Token account layout.
///
/// Layout (little-endian):
/// * `0..32`: mint pubkey bytes
/// * `32..64`: owner pubkey bytes
/// * `64..72`: token amount (`u64` LE)
///
/// Slices shorter than [`SPL_TOKEN_ACCOUNT_BASE_LEN`] (72 bytes) are rejected
/// without panicking. The all-zero mint is rejected as an uninitialized account.
fn parse_spl_token_account(data: &[u8]) -> Option<ParsedTokenAccount> {
    if data.len() < SPL_TOKEN_ACCOUNT_BASE_LEN {
        return None;
    }
    let mint: [u8; 32] = data.get(0..32)?.try_into().ok()?;
    if mint == [0u8; 32] {
        return None;
    }
    let _owner: [u8; 32] = data.get(32..64)?.try_into().ok()?;
    let amount_bytes: [u8; 8] = data.get(64..72)?.try_into().ok()?;
    Some(ParsedTokenAccount {
        mint: encode_pubkey(&mint),
        amount: u64::from_le_bytes(amount_bytes),
    })
}

/// Parses one `getMultipleAccounts` / `simulateTransaction` account JSON entry
/// into a token account when its owner is SPL Token or Token-2022 (when the
/// `owner` field is present) and its base64 `data` matches the base SPL Token
/// layout. Any missing, null, malformed, or non-SPL entry returns `None`.
fn parse_token_account_entry(account: &Value) -> Option<ParsedTokenAccount> {
    if let Some(owner_value) = account.get("owner") {
        let owner = owner_value.as_str()?;
        if owner != TOKEN_PROGRAM_ID && owner != TOKEN_2022_PROGRAM_ID {
            return None;
        }
    }
    let data = account.get("data")?;
    let encoded = match data {
        Value::Array(parts) => {
            let [encoded_value, encoding_value] = parts.as_slice() else {
                return None;
            };
            if encoding_value.as_str()? != "base64" {
                return None;
            }
            encoded_value.as_str()?
        }
        Value::String(encoded) => encoded.as_str(),
        _ => return None,
    };
    let bytes = STANDARD.decode(encoded).ok()?;
    parse_spl_token_account(&bytes)
}

/// Derives exact per-mint token balance diffs from aligned candidate addresses,
/// parsed pre states, and post states. Missing pre/post data and mint
/// mismatches are skipped. Accounts sharing a mint are summed with `i128`
/// before the unchanged check so unchanged accounts still contribute to the
/// mint total; any total that overflows `u64` is skipped rather than truncated.
fn derive_token_balance_diffs(
    token_accounts: &[String],
    pre_accounts: &[Option<ParsedTokenAccount>],
    post_states: &[TokenPostState],
) -> Vec<TokenBalanceDiff> {
    let mut totals: Vec<(String, i128, i128)> = Vec::new();

    for (index, _account) in token_accounts.iter().enumerate() {
        let Some(Some(pre)) = pre_accounts.get(index) else {
            continue;
        };
        let post_amount = match post_states.get(index) {
            Some(TokenPostState::Parsed(post)) => {
                if post.mint != pre.mint {
                    continue;
                }
                post.amount
            }
            Some(TokenPostState::Closed) => 0,
            Some(TokenPostState::Missing) | None => continue,
        };
        let pre_delta = i128::from(pre.amount);
        let post_delta = i128::from(post_amount);
        if let Some((_, total_pre, total_post)) = totals
            .iter_mut()
            .find(|(mint, _, _)| mint == &pre.mint)
        {
            *total_pre += pre_delta;
            *total_post += post_delta;
        } else {
            totals.push((pre.mint.clone(), pre_delta, post_delta));
        }
    }

    totals
        .into_iter()
        .filter_map(|(mint, total_pre, total_post)| {
            if total_pre == total_post {
                return None;
            }
            let pre_amount = u64::try_from(total_pre).ok()?;
            let post_amount = u64::try_from(total_post).ok()?;
            Some(TokenBalanceDiff {
                mint,
                pre_amount,
                post_amount,
                delta: total_post - total_pre,
            })
        })
        .collect()
}

/// Parses a validated RPC URL into (host, port, path).
///
/// Never logs the URL.
fn parse_url(url: &str) -> (String, u16, String) {
    let rest = url.split_once("://").map_or(url, |(_, r)| r);
    let (host_part, path) = rest.split_once('/').unwrap_or((rest, ""));
    let path = if path.is_empty() { "/".to_owned() } else { format!("/{path}") };
    let (host, port) = if let Some((h, p)) = host_part.split_once(':') {
        (h.to_owned(), p.parse().unwrap_or(DEFAULT_HTTP_PORT))
    } else {
        let default_port = if url.starts_with("https://") {
            DEFAULT_HTTPS_PORT
        } else {
            DEFAULT_HTTP_PORT
        };
        (host_part.to_owned(), default_port)
    };
    (host, port, path)
}

/// Builds a JSON-RPC 2.0 request value.
fn jsonrpc_request(id: u64, method: &str, params: &Value) -> Value {
    serde_json::json!({
        "jsonrpc": "2.0",
        "id": id,
        "method": method,
        "params": params,
    })
}

/// Parses nested CPI program IDs from `simulateTransaction` value.logs.
///
/// Solana RPC logs contain lines like:
///   `Program <pubkey> invoke [1]`       (top-level instruction)
///   `Program <pubkey> invoke [2]`       (nested CPI, depth 2)
///   `Program <pubkey> invoke [3]`       (nested CPI, depth 3)
///
/// Only lines with invoke depth >= MIN_CPI_INVOKE_DEPTH (2) are extracted,
/// since depth 1 is the top-level transaction instruction itself.
///
/// Log parsing is bounds-checked: at most MAX_LOG_LINES lines are considered,
/// and each line is truncated to MAX_LOG_LINE_LEN characters. Malformed lines
/// are safely skipped. If logs are absent or not an array, returns empty.
///
/// Never logs or returns the RPC URL.
fn extract_cpi_from_logs(logs: &[Value]) -> Vec<String> {
    let mut cpi_calls: Vec<String> = Vec::new();

    for log in logs.iter().take(MAX_LOG_LINES) {
        let Some(line) = log.as_str() else {
            continue;
        };
        let truncated = &line[..line.len().min(MAX_LOG_LINE_LEN)];

        // Match: "Program <base58-pubkey> invoke [<depth>]"
        let Some(rest) = truncated.strip_prefix("Program ") else {
            continue;
        };
        let Some((pubkey_part, after_pubkey)) = rest.split_once(' ') else {
            continue;
        };
        // pubkey_part should be a base58-encoded 32-byte key (43-44 chars).
        if pubkey_part.len() < 32 || pubkey_part.len() > 44 {
            continue;
        }
        let Some(depth_str) = after_pubkey.strip_prefix("invoke [") else {
            continue;
        };
        let Some(depth_end) = depth_str.find(']') else {
            continue;
        };
        let depth_str = &depth_str[..depth_end];
        let Ok(depth) = depth_str.parse::<u8>() else {
            continue;
        };
        if depth < MIN_CPI_INVOKE_DEPTH {
            continue;
        }

        if !cpi_calls.contains(&pubkey_part.to_owned()) {
            cpi_calls.push(pubkey_part.to_owned());
        }
    }

    cpi_calls
}

/// Extracts the `result` field from a JSON-RPC response, rejecting responses
/// that contain an `error` field.
fn extract_result<'a>(response: &'a Value) -> Result<&'a Value, RpcError> {
    if response.get("error").is_some() {
        return Err(RpcError::InvalidResponse);
    }
    response.get("result").ok_or(RpcError::InvalidResponse)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validate_rpc_url_rejects_invalid_inputs() {
        assert!(!validate_rpc_url("not-a-url"));
        assert!(!validate_rpc_url("ws://example.com"));
        assert!(!validate_rpc_url("http://"));
        assert!(!validate_rpc_url("http:// "));
        assert!(validate_rpc_url("http://127.0.0.1"));
        assert!(validate_rpc_url("https://api.mainnet-beta.solana.com"));
        assert!(validate_rpc_url("http://127.0.0.1:8888/rpc"));
    }

    #[test]
    fn rpc_error_codes_and_statuses() {
        assert_eq!(RpcError::NotConfigured.code(), "rpc_not_configured");
        assert_eq!(RpcError::NotConfigured.status(), 503);
        assert_eq!(RpcError::InvalidUrl.code(), "rpc_invalid_url");
        assert_eq!(RpcError::InvalidUrl.status(), 400);
        assert_eq!(RpcError::RequestFailed.code(), "rpc_request_failed");
        assert_eq!(RpcError::RequestFailed.status(), 502);
        assert_eq!(RpcError::Timeout.code(), "rpc_timeout");
        assert_eq!(RpcError::Timeout.status(), 504);
        assert_eq!(RpcError::ResponseTooLarge.code(), "rpc_response_too_large");
        assert_eq!(RpcError::ResponseTooLarge.status(), 502);
        assert_eq!(RpcError::InvalidResponse.code(), "rpc_invalid_response");
        assert_eq!(RpcError::InvalidResponse.status(), 502);
        assert_eq!(
            RpcError::InvalidAccountData.code(),
            "rpc_invalid_account_data"
        );
        assert_eq!(RpcError::InvalidAccountData.status(), 502);
    }

    #[test]
    fn rpc_error_messages_do_not_contain_url() {
        const URL: &str = "https://api.helius.xyz/v0/?api-key=secret-key-12345";
        for error in [
            RpcError::NotConfigured,
            RpcError::InvalidUrl,
            RpcError::RequestFailed,
            RpcError::Timeout,
            RpcError::ResponseTooLarge,
            RpcError::InvalidResponse,
            RpcError::InvalidAccountData,
        ] {
            let msg = error.message();
            assert!(!msg.contains(URL), "message leaked RPC URL: {msg}");
            assert!(!msg.contains("api-key"), "message leaked API key hint: {msg}");
            assert!(!msg.contains("helius"), "message leaked host: {msg}");
        }
    }

    #[test]
    fn extract_result_rejects_jsonrpc_error() {
        let response = serde_json::json!({
            "jsonrpc": "2.0",
            "id": 1,
            "error": {"code": -32600, "message": "Internal error"}
        });
        assert_eq!(
            extract_result(&response).unwrap_err(),
            RpcError::InvalidResponse
        );
    }

    #[test]
    fn extract_result_returns_result_field() {
        let response = serde_json::json!({
            "jsonrpc": "2.0",
            "id": 1,
            "result": {"value": 1000000}
        });
        if let Ok(result) = extract_result(&response) {
            assert_eq!(result.get("value").and_then(Value::as_u64), Some(1000000));
        } else {
            assert!(false, "extract_result must succeed for a valid response");
        }
    }

    #[test]
    fn parse_url_extracts_host_port_and_path() {
        let (host, port, path) = parse_url("http://127.0.0.1:8888/rpc");
        assert_eq!(host, "127.0.0.1");
        assert_eq!(port, 8888);
        assert_eq!(path, "/rpc");

        let (host, port, path) = parse_url("https://api.mainnet-beta.solana.com");
        assert_eq!(host, "api.mainnet-beta.solana.com");
        assert_eq!(port, 443);
        assert_eq!(path, "/");

        let (host, port, path) = parse_url("http://localhost");
        assert_eq!(host, "localhost");
        assert_eq!(port, 80);
        assert_eq!(path, "/");
    }

    #[test]
    fn new_detects_tls_from_https_url() {
        let http = SolanaRpcClient::new(
            "http://127.0.0.1:8888/rpc".to_owned(),
            std::time::Duration::from_secs(5),
        );
        assert!(!http.use_tls, "http URLs must use plain TCP");

        let https = SolanaRpcClient::new(
            "https://api.devnet.solana.com".to_owned(),
            std::time::Duration::from_secs(5),
        );
        assert!(https.use_tls, "https URLs must use TLS");
        assert_eq!(https.port, 443);
    }

    #[test]
    fn tls_client_config_builds_with_bundled_roots() {
        assert!(tls_client_config().is_ok());
    }

    #[test]
    fn extract_cpi_from_logs_ignores_top_level_invoke() {
        let logs: Vec<Value> = match serde_json::from_str(
            r#"["Program 11111111111111111111111111111111 invoke [1]"]"#,
        ) {
            Ok(value) => value,
            Err(_) => {
                assert!(false, "test JSON must be valid");
                Vec::new()
            }
        };
        let cpis = extract_cpi_from_logs(&logs);
        assert!(cpis.is_empty(), "depth 1 must be ignored: {cpis:?}");
    }

    #[test]
    fn extract_cpi_from_logs_extracts_nested_cpis() {
        let logs: Vec<Value> = match serde_json::from_str(
            r#"[
                "Program 11111111111111111111111111111111 invoke [1]",
                "Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA invoke [2]",
                "Program ComputeBudget111111111111111111111111111111 invoke [3]"
            ]"#,
        ) {
            Ok(value) => value,
            Err(_) => {
                assert!(false, "test JSON must be valid");
                Vec::new()
            }
        };
        let cpis = extract_cpi_from_logs(&logs);
        assert_eq!(cpis.len(), 2);
        assert!(cpis.contains(&"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA".to_owned()));
        assert!(cpis.contains(&"ComputeBudget111111111111111111111111111111".to_owned()));
    }

    #[test]
    fn extract_cpi_from_logs_skips_malformed_lines() {
        let logs: Vec<Value> = match serde_json::from_str(
            r#"[
                "not a program log",
                "Program invoke [2]",
                "Program 11111111111111111111111111111111 invoke [xyz]",
                "Program 11111111111111111111111111111111 invoke []",
                "Program short invoke [2]"
            ]"#,
        ) {
            Ok(value) => value,
            Err(_) => {
                assert!(false, "test JSON must be valid");
                Vec::new()
            }
        };
        let cpis = extract_cpi_from_logs(&logs);
        assert!(cpis.is_empty(), "malformed lines must be skipped: {cpis:?}");
    }

    #[test]
    fn extract_cpi_from_logs_deduplicates() {
        let logs: Vec<Value> = match serde_json::from_str(
            r#"[
                "Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA invoke [2]",
                "Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA invoke [3]"
            ]"#,
        ) {
            Ok(value) => value,
            Err(_) => {
                assert!(false, "test JSON must be valid");
                Vec::new()
            }
        };
        let cpis = extract_cpi_from_logs(&logs);
        assert_eq!(cpis.len(), 1);
        assert_eq!(cpis[0], "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
    }

    #[test]
    fn extract_cpi_from_logs_caps_line_count() {
        let mut logs: Vec<Value> = Vec::new();
        for i in 0..200 {
            logs.push(serde_json::json!(format!(
                "Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA invoke [{i}]"
            )));
        }
        let cpis = extract_cpi_from_logs(&logs);
        assert_eq!(cpis.len(), 1, "should cap at MAX_LOG_LINES and deduplicate");
    }

    #[test]
    fn extract_cpi_from_logs_truncates_long_lines() {
        let long_pubkey = "A".repeat(200);
        let logs: Vec<Value> = match serde_json::from_str(
            &format!(r#"["Program {long_pubkey} invoke [2]"]"#),
        ) {
            Ok(value) => value,
            Err(_) => {
                assert!(false, "test JSON must be valid");
                Vec::new()
            }
        };
        let cpis = extract_cpi_from_logs(&logs);
        // Truncated pubkey won't be 44 chars, so it should be skipped.
        assert!(cpis.is_empty(), "overlong lines must be skipped: {cpis:?}");
    }

    #[test]
    fn extract_cpi_from_logs_handles_empty_logs() {
        let logs: Vec<Value> = Vec::new();
        let cpis = extract_cpi_from_logs(&logs);
        assert!(cpis.is_empty());
    }

    #[test]
    fn extract_cpi_from_logs_handles_non_array_logs() {
        // Not called directly here since extract_cpi_from_logs takes &[Value],
        // but the caller in simulate_transaction handles non-array gracefully.
        let logs: Vec<Value> = vec![serde_json::json!(42)];
        let cpis = extract_cpi_from_logs(&logs);
        assert!(cpis.is_empty(), "non-string log entries must be skipped");
    }

    fn token_account_bytes(mint: &[u8; 32], amount: u64) -> Vec<u8> {
        let mut data = vec![0u8; SPL_TOKEN_ACCOUNT_BASE_LEN];
        data[0..32].copy_from_slice(mint);
        data[64..72].copy_from_slice(&amount.to_le_bytes());
        data
    }

    #[test]
    fn parse_spl_token_account_parses_base_layout_and_rejects_short_data() {
        let mint = [7u8; 32];
        let data = token_account_bytes(&mint, 12_345);
        match parse_spl_token_account(&data) {
            Some(parsed) => {
                assert_eq!(parsed.mint, encode_pubkey(&mint));
                assert_eq!(parsed.amount, 12_345);
            }
            None => assert!(false, "72-byte layout must parse"),
        }

        for len in [0usize, 1, 31, 32, 63, 64, 71] {
            assert!(
                parse_spl_token_account(&data[..len]).is_none(),
                "slice of length {len} must be rejected"
            );
        }
        let zero_mint = token_account_bytes(&[0u8; 32], 1);
        assert!(parse_spl_token_account(&zero_mint).is_none());
    }

    #[test]
    fn parse_token_account_entry_skips_non_spl_and_malformed_data() {
        let mint = [9u8; 32];
        let encoded = STANDARD.encode(token_account_bytes(&mint, 42));
        let valid = serde_json::json!({
            "owner": TOKEN_PROGRAM_ID,
            "data": [encoded, "base64"]
        });
        assert_eq!(
            parse_token_account_entry(&valid).map(|parsed| parsed.amount),
            Some(42)
        );

        let non_spl = serde_json::json!({
            "owner": "11111111111111111111111111111111",
            "data": [encoded, "base64"]
        });
        assert!(parse_token_account_entry(&non_spl).is_none());

        let short = serde_json::json!({
            "owner": TOKEN_2022_PROGRAM_ID,
            "data": [STANDARD.encode([0u8; 10]), "base64"]
        });
        assert!(parse_token_account_entry(&short).is_none());

        let malformed = serde_json::json!({
            "owner": TOKEN_PROGRAM_ID,
            "data": ["!!!not-base64!!!", "base64"]
        });
        assert!(parse_token_account_entry(&malformed).is_none());
    }

    #[test]
    fn push_unique_token_account_enforces_cap() {
        let mut accounts = Vec::new();
        for index in 0..(MAX_TOKEN_ACCOUNTS_INSPECTED + 5) {
            push_unique_token_account(
                &mut accounts,
                "signer",
                &format!("token-account-{index}"),
            );
        }
        assert_eq!(accounts.len(), MAX_TOKEN_ACCOUNTS_INSPECTED);
        // Duplicates and the signer are ignored.
        let mut small = Vec::new();
        push_unique_token_account(&mut small, "signer", "signer");
        push_unique_token_account(&mut small, "signer", "token-a");
        push_unique_token_account(&mut small, "signer", "token-a");
        assert_eq!(small, vec!["token-a".to_owned()]);
    }

    #[test]
    fn derive_token_balance_diffs_skips_unchanged_and_missing_accounts() {
        let token_accounts = vec!["acct-1".to_owned(), "acct-2".to_owned()];
        let pre = vec![
            Some(ParsedTokenAccount {
                mint: "mint-a".to_owned(),
                amount: 100,
            }),
            Some(ParsedTokenAccount {
                mint: "mint-b".to_owned(),
                amount: 50,
            }),
        ];
        let post = vec![
            TokenPostState::Parsed(ParsedTokenAccount {
                mint: "mint-a".to_owned(),
                amount: 100,
            }),
            TokenPostState::Missing,
        ];
        assert!(derive_token_balance_diffs(&token_accounts, &pre, &post).is_empty());
    }

    #[test]
    fn derive_token_balance_diffs_sums_shared_mint_accounts() {
        let token_accounts = vec![
            "acct-1".to_owned(),
            "acct-2".to_owned(),
            "acct-3".to_owned(),
        ];
        let pre = vec![
            Some(ParsedTokenAccount {
                mint: "mint-a".to_owned(),
                amount: 100,
            }),
            Some(ParsedTokenAccount {
                mint: "mint-a".to_owned(),
                amount: 50,
            }),
            Some(ParsedTokenAccount {
                mint: "mint-b".to_owned(),
                amount: 7,
            }),
        ];
        let post = vec![
            TokenPostState::Parsed(ParsedTokenAccount {
                mint: "mint-a".to_owned(),
                amount: 100,
            }),
            TokenPostState::Parsed(ParsedTokenAccount {
                mint: "mint-a".to_owned(),
                amount: 20,
            }),
            TokenPostState::Parsed(ParsedTokenAccount {
                mint: "mint-b".to_owned(),
                amount: 7,
            }),
        ];
        let diffs = derive_token_balance_diffs(&token_accounts, &pre, &post);
        assert_eq!(
            diffs,
            vec![TokenBalanceDiff {
                mint: "mint-a".to_owned(),
                pre_amount: 150,
                post_amount: 120,
                delta: -30,
            }]
        );
    }
}
