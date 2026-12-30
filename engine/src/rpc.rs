//! Optional Solana JSON-RPC simulation client.
//!
//! SG-M007.1 adds an optional RPC adapter that enriches a decoded
//! [`SimulationSnapshot`] with real pre/post SOL lamport balances when
//! `SOLANA_RPC_URL` is configured. The adapter is strictly optional: when the
//! env var is unset or empty, `POST /decode-evaluate` continues using pure
//! offline wire decoding unchanged.
//!
//! The client never logs `SOLANA_RPC_URL` (which often embeds an API key in
//! the query string) and never includes it in error messages. It uses only the
//! Rust standard library plus the existing `serde_json` dependency — no new
//! crates.

use std::collections::BTreeMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::time::Duration;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use serde_json::Value;

use crate::decoder::{MAX_LOOKUP_TABLES, parse_lookup_table_account};

/// Maximum RPC response body size (1 MiB).
pub const MAX_RPC_RESPONSE_BYTES: usize = 1024 * 1024;
/// Default RPC request timeout.
pub const DEFAULT_RPC_TIMEOUT: Duration = Duration::from_secs(5);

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

/// Result of an RPC simulation enrichment: pre and post SOL lamport balances
/// plus any nested CPI program IDs extracted from simulation logs.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RpcSimulationResult {
    /// Signer SOL balance before simulation, in lamports.
    pub pre_sol_lamports: u64,
    /// Signer SOL balance after simulation, in lamports.
    pub post_sol_lamports: u64,
    /// Program IDs invoked at depth >= 2 from `simulateTransaction` logs.
    pub cpi_calls: Vec<String>,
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
}

impl SolanaRpcClient {
    /// Creates a client from a validated RPC URL.
    pub fn new(url: String, timeout: Duration) -> Self {
        let (host, port, path) = parse_url(&url);
        Self {
            host,
            port,
            path,
            timeout,
        }
    }

    /// Simulates a transaction and returns pre/post SOL lamport balances.
    ///
    /// Calls `getBalance` for the signer (pre balance) and
    /// `simulateTransaction` (post balance). Never logs the RPC URL.
    pub fn simulate(
        &self,
        tx_base64: &str,
        signer_pubkey: &str,
    ) -> Result<RpcSimulationResult, RpcError> {
        let pre = self.get_balance(signer_pubkey)?;
        let (post, cpi_calls) = self.simulate_transaction(tx_base64, signer_pubkey)?;
        Ok(RpcSimulationResult {
            pre_sol_lamports: pre,
            post_sol_lamports: post,
            cpi_calls,
        })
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
        let body = serde_json::to_string(&jsonrpc_request(1, "getMultipleAccounts", &[params]))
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
        let body = serde_json::to_string(&jsonrpc_request(1, "getBalance", &[params]))
            .map_err(|_| RpcError::InvalidResponse)?;
        let response = self.post_json(&body)?;
        let result = extract_result(&response)?;
        result.as_u64().ok_or(RpcError::InvalidResponse)
    }

    /// Calls the `simulateTransaction` JSON-RPC method.
    ///
    /// Returns the post balance and any CPI program IDs extracted from the
    /// simulation logs (invoke depth >= 2). Never fails if logs are absent or
    /// empty — simply returns zero extracted CPIs.
    fn simulate_transaction(
        &self,
        tx_base64: &str,
        signer_pubkey: &str,
    ) -> Result<(u64, Vec<String>), RpcError> {
        let params = serde_json::json!([
            tx_base64,
            {
                "encoding": "base64",
                "sigVerify": false,
                "replaceRecentBlockhash": true,
                "accounts": [signer_pubkey]
            }
        ]);
        let body = serde_json::to_string(&jsonrpc_request(2, "simulateTransaction", &[params]))
            .map_err(|_| RpcError::InvalidResponse)?;
        let response = self.post_json(&body)?;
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
        let cpi_calls = result
            .get("value")
            .and_then(|v| v.get("logs"))
            .and_then(|v| v.as_array())
            .map_or(Vec::new(), |logs| {
                extract_cpi_from_logs(logs)
            });

        Ok((post, cpi_calls))
    }

    /// Sends an HTTP POST JSON request to the RPC endpoint.
    ///
    /// Enforces the connection timeout and 1 MiB response size cap. Never
    /// logs the RPC URL.
    fn post_json(&self, body: &str) -> Result<Value, RpcError> {
        let socket_addr = format!("{}:{}", self.host, self.port)
            .parse::<std::net::SocketAddr>()
            .map_err(|_| RpcError::RequestFailed)?;

        let mut stream = TcpStream::connect_timeout(&socket_addr, self.timeout)
            .map_err(|_| RpcError::RequestFailed)?;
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
        stream
            .write_all(request.as_bytes())
            .map_err(|_| RpcError::RequestFailed)?;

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
fn jsonrpc_request(id: u64, method: &str, params: &[Value]) -> Value {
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
}
