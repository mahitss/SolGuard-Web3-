//! SolGuard engine CLI and local HTTP evaluation boundary.
//!
//! Modes:
//! * `--stdin`: read one JSON `EvaluateRequest` from stdin, write a JSON
//!   `RiskReport` to stdout, and exit.
//! * `--health`: write a JSON health payload to stdout and exit.
//! * `--serve [ADDR]`: run a local, zero-framework HTTP server. `ADDR` defaults
//!   to `127.0.0.1:8080`. `GET /health`, `POST /evaluate`, and
//!   `POST /decode-evaluate` are supported. When `ENGINE_AUTH_TOKEN` is set and
//!   non-empty, `POST` routes require a matching `X-Engine-Token` header;
//!   `GET /health` remains unauthenticated. When `SOLANA_RPC_URL` is set and
//!   `simulate_rpc: true` is passed on `POST /decode-evaluate`, the engine
//!   enriches the decoded snapshot with real pre/post SOL lamport balances
//!   from a JSON-RPC `simulateTransaction` call.
//! * `--help` / `-h`: print usage.
//!
//! Running the binary with no arguments is equivalent to `--serve` with the
//! default loopback address.

use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::process::ExitCode;
use std::thread;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use solguard_engine::{
    CpiCall, DecodeError, EvaluateRequest, RpcError, SimulationSnapshot,
    decode_base64_transaction, decode_base64_transaction_with_lookups, evaluate_risk,
    extract_lookup_table_keys, health, rpc::DEFAULT_RPC_TIMEOUT, rpc_url_from_env,
};

/// Hard cap applied before any JSON parsing (1 MiB).
const MAX_INPUT_BYTES: usize = 1024 * 1024;
const DEFAULT_HTTP_ADDR: &str = "127.0.0.1:8080";
const MAX_HEADER_BYTES: usize = 16 * 1024;
const MAX_HEADER_COUNT: usize = 100;
const IO_TIMEOUT: Duration = Duration::from_secs(5);
const AUTH_TOKEN_ENV: &str = "ENGINE_AUTH_TOKEN";
const ENGINE_TOKEN_HEADER: &str = "X-Engine-Token";
const FALLBACK_ERROR_JSON: &[u8] =
    br#"{"error":{"code":"internal_error","message":"Failed to encode error response."}}"#;

#[derive(Debug, Clone, PartialEq, Eq)]
enum CliAction {
    Stdin,
    Health,
    Serve(String),
    Help,
}

#[derive(Debug, Clone)]
enum EvaluationError {
    PayloadTooLarge,
    InvalidJson,
    InvalidDecodeJson,
    Decode(DecodeError),
    EncodeFailed,
    RpcNotConfigured,
    RpcError(RpcError),
}

impl EvaluationError {
    fn code(&self) -> &'static str {
        match self {
            Self::PayloadTooLarge => "payload_too_large",
            Self::InvalidJson | Self::InvalidDecodeJson => "invalid_json",
            Self::Decode(error) => error.code(),
            Self::EncodeFailed => "internal_error",
            Self::RpcNotConfigured => "rpc_not_configured",
            Self::RpcError(error) => error.code(),
        }
    }

    fn message(&self) -> String {
        match self {
            Self::PayloadTooLarge => {
                format!("Input exceeds the {MAX_INPUT_BYTES}-byte limit.")
            }
            Self::InvalidJson => {
                "Request body is not valid JSON for EvaluateRequest.".to_owned()
            }
            Self::InvalidDecodeJson => {
                "Request body is not valid JSON for DecodeEvaluateRequest.".to_owned()
            }
            Self::Decode(error) => error.message().to_owned(),
            Self::EncodeFailed => "Failed to encode risk report.".to_owned(),
            Self::RpcNotConfigured => {
                "RPC simulation is not configured. Set SOLANA_RPC_URL to enable simulate_rpc."
                    .to_owned()
            }
            Self::RpcError(error) => error.message(),
        }
    }
}

#[derive(Debug, Deserialize)]
struct DecodeEvaluateRequest {
    tx_base64: String,
    allowlist: Vec<String>,
    #[serde(default)]
    simulate_rpc: bool,
}

#[derive(Debug, Serialize)]
struct ErrorEnvelope {
    error: ErrorBody,
}

#[derive(Debug, Serialize)]
struct ErrorBody {
    code: &'static str,
    message: String,
}

#[derive(Debug)]
struct RequestHead {
    method: String,
    path: String,
    content_length: Option<u64>,
    engine_token: Option<String>,
}

#[derive(Debug)]
struct HttpError {
    status: u16,
    code: &'static str,
    message: String,
}

impl HttpError {
    fn new(status: u16, code: &'static str, message: impl Into<String>) -> Self {
        Self {
            status,
            code,
            message: message.into(),
        }
    }

    fn bad_request(message: impl Into<String>) -> Self {
        Self::new(400, "invalid_request", message)
    }
}

#[derive(Debug)]
struct HttpResponse {
    status: u16,
    body: Vec<u8>,
    allow: Option<&'static str>,
}

impl HttpResponse {
    fn json(status: u16, body: Vec<u8>) -> Self {
        Self {
            status,
            body,
            allow: None,
        }
    }

    fn error(status: u16, code: &'static str, message: &str) -> Self {
        Self::json(status, error_json(code, message))
    }

    fn method_not_allowed(allow: &'static str) -> Self {
        Self {
            status: 405,
            body: error_json(
                "method_not_allowed",
                "HTTP method is not allowed for this route.",
            ),
            allow: Some(allow),
        }
    }
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();

    match parse_args(&args) {
        Ok(CliAction::Help) => {
            if write_stdout_line(usage().as_bytes()).is_ok() {
                ExitCode::SUCCESS
            } else {
                write_error_stderr("io_error", "Failed to write usage to stdout.");
                ExitCode::from(1)
            }
        }
        Ok(CliAction::Health) => run_health(),
        Ok(CliAction::Stdin) => run_stdin(),
        Ok(CliAction::Serve(addr)) => run_server(&addr),
        Err(message) => {
            write_error_stderr("invalid_arguments", &message);
            ExitCode::from(2)
        }
    }
}

fn usage() -> &'static str {
    "Usage:\n  solguard-engine --stdin\n  solguard-engine --health\n  solguard-engine --serve [ADDR]\n  solguard-engine --help\n\nModes:\n  --stdin         Read EvaluateRequest JSON from stdin and write RiskReport JSON to stdout\n  --health        Print the JSON health payload\n  --serve [ADDR]  Run local HTTP server (default 127.0.0.1:8080) with GET /health, POST /evaluate, and POST /decode-evaluate\n  --help, -h      Show this help\n\nNo arguments starts --serve with the default loopback address."
}

fn parse_args(args: &[String]) -> Result<CliAction, String> {
    match args {
        [] => Ok(CliAction::Serve(DEFAULT_HTTP_ADDR.to_owned())),
        [flag] => match flag.as_str() {
            "--stdin" => Ok(CliAction::Stdin),
            "--health" => Ok(CliAction::Health),
            "--serve" => Ok(CliAction::Serve(DEFAULT_HTTP_ADDR.to_owned())),
            "--help" | "-h" => Ok(CliAction::Help),
            _ => Err("Unsupported arguments. Use --help to list supported modes.".to_owned()),
        },
        [flag, addr] if flag.as_str() == "--serve" && !addr.starts_with('-') => {
            Ok(CliAction::Serve(addr.clone()))
        }
        _ => Err("Unsupported arguments. Use --help to list supported modes.".to_owned()),
    }
}

fn run_health() -> ExitCode {
    let payload = match serde_json::to_vec(&health()) {
        Ok(payload) => payload,
        Err(_) => {
            write_error_stderr("internal_error", "Failed to encode health payload.");
            return ExitCode::from(1);
        }
    };

    if write_stdout_line(&payload).is_ok() {
        ExitCode::SUCCESS
    } else {
        write_error_stderr("io_error", "Failed to write health payload to stdout.");
        ExitCode::from(1)
    }
}

fn run_stdin() -> ExitCode {
    let mut input = Vec::new();
    let mut limited = io::stdin()
        .lock()
        .take((MAX_INPUT_BYTES as u64).saturating_add(1));

    if limited.read_to_end(&mut input).is_err() {
        write_error_stderr("io_error", "Failed to read request from stdin.");
        return ExitCode::from(1);
    }

    let output = match evaluate_request_bytes(&input) {
        Ok(output) => output,
        Err(error) => {
            write_error_stderr(error.code(), &error.message());
            return ExitCode::from(1);
        }
    };

    if write_stdout_line(&output).is_ok() {
        ExitCode::SUCCESS
    } else {
        write_error_stderr("io_error", "Failed to write risk report to stdout.");
        ExitCode::from(1)
    }
}

fn run_server(addr: &str) -> ExitCode {
    let listener = match TcpListener::bind(addr) {
        Ok(listener) => listener,
        Err(_) => {
            write_error_stderr(
                "bind_failed",
                &format!("Failed to bind HTTP server to {addr}."),
            );
            return ExitCode::from(1);
        }
    };

    let local_addr = match listener.local_addr() {
        Ok(local_addr) => local_addr,
        Err(_) => {
            write_error_stderr("bind_failed", "Failed to determine HTTP server address.");
            return ExitCode::from(1);
        }
    };

    {
        let stderr = io::stderr();
        let mut lock = stderr.lock();
        let _ = writeln!(lock, "solguard-engine listening on http://{local_addr}");
        let _ = lock.flush();
    }

    for incoming in listener.incoming() {
        let stream = match incoming {
            Ok(stream) => stream,
            Err(_) => {
                thread::sleep(Duration::from_millis(10));
                continue;
            }
        };

        let _ = thread::Builder::new()
            .name("solguard-http".to_owned())
            .spawn(move || handle_connection(stream));
    }

    ExitCode::SUCCESS
}

fn write_stdout_line(bytes: &[u8]) -> io::Result<()> {
    let stdout = io::stdout();
    let mut lock = stdout.lock();
    lock.write_all(bytes)?;
    lock.write_all(b"\n")?;
    lock.flush()
}

fn error_json(code: &'static str, message: &str) -> Vec<u8> {
    let envelope = ErrorEnvelope {
        error: ErrorBody {
            code,
            message: message.to_owned(),
        },
    };

    match serde_json::to_vec(&envelope) {
        Ok(bytes) => bytes,
        Err(_) => FALLBACK_ERROR_JSON.to_vec(),
    }
}

fn write_error_stderr(code: &'static str, message: &str) {
    let bytes = error_json(code, message);
    let stderr = io::stderr();
    let mut lock = stderr.lock();
    let _ = lock.write_all(&bytes);
    let _ = lock.write_all(b"\n");
    let _ = lock.flush();
}

/// Enforces the 1 MiB cap before parsing and evaluates a JSON
/// `EvaluateRequest` into JSON `RiskReport` bytes.
fn evaluate_request_bytes(input: &[u8]) -> Result<Vec<u8>, EvaluationError> {
    if input.len() > MAX_INPUT_BYTES {
        return Err(EvaluationError::PayloadTooLarge);
    }

    let request: EvaluateRequest =
        serde_json::from_slice(input).map_err(|_| EvaluationError::InvalidJson)?;
    let allowlist: Vec<&str> = request.allowlist.iter().map(String::as_str).collect();
    let report = evaluate_risk(&request.snapshot, &allowlist);

    serde_json::to_vec(&report).map_err(|_| EvaluationError::EncodeFailed)
}

/// Enforces the 1 MiB cap before parsing and decodes a JSON
/// `DecodeEvaluateRequest` into JSON `RiskReport` bytes.
///
/// When `simulate_rpc` is true and `SOLANA_RPC_URL` is configured, a v0
/// transaction that references Address Lookup Table accounts first resolves
/// its declared tables via JSON-RPC `getMultipleAccounts` (`encoding: base64`)
/// and re-decodes with the resolved addresses. The decoded snapshot is then
/// enriched with real pre/post SOL lamport balances from a JSON-RPC
/// `simulateTransaction` call before risk evaluation. When `simulate_rpc` is
/// true but `SOLANA_RPC_URL` is unset, returns a `503 rpc_not_configured`
/// error. RPC failures return `502`/`504` structured errors and never
/// fabricate zero balances as if simulation succeeded. Offline requests
/// (`simulate_rpc: false`) never perform RPC calls and still return
/// `unresolved_lookup_account` for unloaded tables.
fn decode_evaluate_request_bytes(input: &[u8]) -> Result<Vec<u8>, EvaluationError> {
    if input.len() > MAX_INPUT_BYTES {
        return Err(EvaluationError::PayloadTooLarge);
    }

    let request: DecodeEvaluateRequest =
        serde_json::from_slice(input).map_err(|_| EvaluationError::InvalidDecodeJson)?;
    let decoded = decode_base64_transaction(&request.tx_base64);
    let mut snapshot = match decoded {
        Ok(snapshot) => snapshot,
        Err(error) if request.simulate_rpc && error.code() == "unresolved_lookup_account" => {
            let table_keys = extract_lookup_table_keys(&request.tx_base64)
                .map_err(EvaluationError::Decode)?;
            let rpc_url = rpc_url_from_env()
                .map_err(|_| EvaluationError::RpcError(RpcError::InvalidUrl))?;
            let Some(rpc_url) = rpc_url else {
                return Err(EvaluationError::RpcNotConfigured);
            };
            let client =
                solguard_engine::rpc::SolanaRpcClient::new(rpc_url, DEFAULT_RPC_TIMEOUT);
            let lookup_accounts = client
                .get_multiple_accounts(&table_keys)
                .map_err(EvaluationError::RpcError)?;
            decode_base64_transaction_with_lookups(&request.tx_base64, &lookup_accounts)
                .map_err(EvaluationError::Decode)?
        }
        Err(error) => return Err(EvaluationError::Decode(error)),
    };

    if request.simulate_rpc {
        let rpc_url = rpc_url_from_env().map_err(|_| EvaluationError::RpcError(RpcError::InvalidUrl))?;
        let Some(rpc_url) = rpc_url else {
            return Err(EvaluationError::RpcNotConfigured);
        };
        let client = solguard_engine::rpc::SolanaRpcClient::new(rpc_url, DEFAULT_RPC_TIMEOUT);
        let referenced_accounts = referenced_token_accounts(&snapshot);
        let result = client
            .simulate_with_referenced_accounts(
                &request.tx_base64,
                &snapshot.signer_pubkey,
                &referenced_accounts,
            )
            .map_err(EvaluationError::RpcError)?;
        snapshot.pre_sol_lamports = result.pre_sol_lamports;
        snapshot.post_sol_lamports = result.post_sol_lamports;
        snapshot.token_balance_diffs = result.token_balance_diffs;
        for program_id in &result.cpi_calls {
            snapshot.cpi_calls.push(CpiCall {
                program_id: program_id.clone(),
            });
        }
    }

    let allowlist: Vec<&str> = request.allowlist.iter().map(String::as_str).collect();
    let report = evaluate_risk(&snapshot, &allowlist);

    serde_json::to_vec(&report).map_err(|_| EvaluationError::EncodeFailed)
}

/// Collects addresses referenced by decoded instructions that may identify SPL
/// Token / Token-2022 accounts (destinations, delegates, and authority
/// targets), preserving first-seen order. The RPC adapter deduplicates these
/// with owner-discovered token accounts and enforces its own inspection cap.
fn referenced_token_accounts(snapshot: &SimulationSnapshot) -> Vec<String> {
    let mut accounts = Vec::new();
    let mut push = |address: &str| {
        if !address.is_empty() && !accounts.iter().any(|existing| existing == address) {
            accounts.push(address.to_owned());
        }
    };
    for instruction in &snapshot.instructions {
        if let Some(destination) = &instruction.destination {
            push(destination);
        }
        if let Some(spender) = &instruction.spender {
            push(spender);
        }
        if let Some(authority_target) = &instruction.authority_target {
            push(authority_target);
        }
    }
    for closed_account in &snapshot.closed_token_accounts {
        push(&closed_account.destination);
    }
    accounts
}

fn evaluation_error_response(error: EvaluationError) -> HttpResponse {
    let status = match &error {
        EvaluationError::PayloadTooLarge => 413,
        EvaluationError::InvalidJson
        | EvaluationError::InvalidDecodeJson
        | EvaluationError::Decode(_) => 400,
        EvaluationError::EncodeFailed => 500,
        EvaluationError::RpcNotConfigured => 503,
        EvaluationError::RpcError(error) => error.status(),
    };

    HttpResponse::error(status, error.code(), &error.message())
}

fn handle_connection(mut stream: TcpStream) {
    let _ = stream.set_read_timeout(Some(IO_TIMEOUT));
    let _ = stream.set_write_timeout(Some(IO_TIMEOUT));

    let response = match stream.try_clone() {
        Ok(read_stream) => {
            let mut reader = BufReader::new(read_stream);
            match read_request_head(&mut reader) {
                Ok(head) => route_request(&head, &mut reader),
                Err(error) => HttpResponse::error(error.status, error.code, &error.message),
            }
        }
        Err(_) => HttpResponse::error(
            500,
            "io_error",
            "Failed to prepare the connection for reading.",
        ),
    };

    let _ = write_http_response(&mut stream, &response);
}

fn route_request<R: BufRead>(head: &RequestHead, reader: &mut R) -> HttpResponse {
    match head.path.as_str() {
        "/health" => {
            if head.method != "GET" {
                return HttpResponse::method_not_allowed("GET");
            }

            match serde_json::to_vec(&health()) {
                Ok(body) => HttpResponse::json(200, body),
                Err(_) => HttpResponse::error(
                    500,
                    "internal_error",
                    "Failed to encode health payload.",
                ),
            }
        }
        "/evaluate" => {
            if head.method != "POST" {
                return HttpResponse::method_not_allowed("POST");
            }
            if let Some(response) = enforce_engine_auth(head) {
                return response;
            }

            handle_evaluation(head.content_length, reader, evaluate_request_bytes)
        }
        "/decode-evaluate" => {
            if head.method != "POST" {
                return HttpResponse::method_not_allowed("POST");
            }
            if let Some(response) = enforce_engine_auth(head) {
                return response;
            }

            handle_evaluation(
                head.content_length,
                reader,
                decode_evaluate_request_bytes,
            )
        }
        _ => HttpResponse::error(
            404,
            "not_found",
            "Route not found. Use GET /health, POST /evaluate, or POST /decode-evaluate.",
        ),
    }
}

/// Enforces the optional shared engine token on POST routes. When
/// `ENGINE_AUTH_TOKEN` is unset or empty, authentication is disabled for local
/// development. Missing or mismatched tokens receive a structured 401 without
/// reading the request body and without echoing either token.
fn enforce_engine_auth(head: &RequestHead) -> Option<HttpResponse> {
    let expected = std::env::var(AUTH_TOKEN_ENV)
        .ok()
        .filter(|token| !token.is_empty())?;

    let presented = head.engine_token.as_deref().unwrap_or("");
    if constant_time_eq(presented.as_bytes(), expected.as_bytes()) {
        return None;
    }

    Some(HttpResponse::error(
        401,
        "unauthorized",
        "Missing or invalid engine token.",
    ))
}

/// Compares two byte strings without short-circuiting on the first mismatch or
/// on a length difference. The loop runs over the longer input and length
/// inequality contributes to the final comparison mask.
fn constant_time_eq(left: &[u8], right: &[u8]) -> bool {
    let max_len = left.len().max(right.len());
    let mut difference: u8 = if left.len() == right.len() { 0 } else { 1 };

    for index in 0..max_len {
        let left_byte = left.get(index).copied().unwrap_or(0);
        let right_byte = right.get(index).copied().unwrap_or(0);
        difference |= left_byte ^ right_byte;
    }

    difference == 0
}

fn handle_evaluation<R: BufRead>(
    content_length: Option<u64>,
    reader: &mut R,
    evaluator: fn(&[u8]) -> Result<Vec<u8>, EvaluationError>,
) -> HttpResponse {
    let Some(length) = content_length else {
        return HttpResponse::error(
            411,
            "length_required",
            "Content-Length header is required.",
        );
    };

    if length > MAX_INPUT_BYTES as u64 {
        return evaluation_error_response(EvaluationError::PayloadTooLarge);
    }

    // The cap check above guarantees this conversion and allocation fit within
    // 1 MiB on every supported target.
    let length = length as usize;
    let mut body = vec![0u8; length];

    if reader.read_exact(&mut body).is_err() {
        return HttpResponse::error(
            400,
            "invalid_request",
            "Request body ended before Content-Length bytes were received.",
        );
    }

    match evaluator(&body) {
        Ok(body) => HttpResponse::json(200, body),
        Err(error) => evaluation_error_response(error),
    }
}

fn read_request_head<R: BufRead>(reader: &mut R) -> Result<RequestHead, HttpError> {
    let mut request_line = String::new();
    let request_line_bytes = read_limited_line(reader, &mut request_line, MAX_HEADER_BYTES)?;
    if request_line_bytes == 0 {
        return Err(HttpError::bad_request("Empty HTTP request."));
    }

    let trimmed = request_line.trim_end_matches(|c| c == '\r' || c == '\n');
    let mut parts = trimmed.split_whitespace();

    let Some(method) = parts.next() else {
        return Err(HttpError::bad_request("Malformed HTTP request line."));
    };
    let Some(target) = parts.next() else {
        return Err(HttpError::bad_request("Malformed HTTP request line."));
    };
    let Some(version) = parts.next() else {
        return Err(HttpError::bad_request("Malformed HTTP request line."));
    };
    if parts.next().is_some() {
        return Err(HttpError::bad_request("Malformed HTTP request line."));
    }
    if !matches!(version, "HTTP/1.0" | "HTTP/1.1") {
        return Err(HttpError::new(
            505,
            "http_version_not_supported",
            "Only HTTP/1.0 and HTTP/1.1 are supported.",
        ));
    }

    let method = method.to_ascii_uppercase();
    let path = target
        .split_once('?')
        .map_or(target, |(path, _)| path)
        .to_owned();

    let mut content_length: Option<u64> = None;
    let mut engine_token: Option<String> = None;
    let mut header_bytes = request_line_bytes;
    let mut header_count = 0usize;

    loop {
        let mut line = String::new();
        let line_bytes = read_limited_line(reader, &mut line, MAX_HEADER_BYTES)?;
        if line_bytes == 0 {
            return Err(HttpError::bad_request("Unexpected end of HTTP headers."));
        }

        header_bytes = header_bytes.saturating_add(line_bytes);
        if header_bytes > MAX_HEADER_BYTES {
            return Err(HttpError::new(
                431,
                "request_headers_too_large",
                "Request headers exceed the 16384-byte limit.",
            ));
        }

        if line == "\r\n" || line == "\n" {
            break;
        }

        header_count = header_count.saturating_add(1);
        if header_count > MAX_HEADER_COUNT {
            return Err(HttpError::new(
                431,
                "request_headers_too_large",
                "Request contains too many headers.",
            ));
        }

        let Some((name, value)) = line.split_once(':') else {
            return Err(HttpError::bad_request("Malformed HTTP header."));
        };

        let header_name = name.trim();
        if header_name.eq_ignore_ascii_case("content-length") {
            if content_length.is_some() {
                return Err(HttpError::bad_request("Duplicate Content-Length header."));
            }

            let parsed = value
                .trim()
                .parse::<u64>()
                .map_err(|_| HttpError::bad_request("Invalid Content-Length header."))?;
            content_length = Some(parsed);
        } else if header_name.eq_ignore_ascii_case(ENGINE_TOKEN_HEADER) {
            if engine_token.is_some() {
                return Err(HttpError::bad_request("Duplicate X-Engine-Token header."));
            }
            engine_token = Some(value.trim().to_owned());
        }
    }

    Ok(RequestHead {
        method,
        path,
        content_length,
        engine_token,
    })
}

fn read_limited_line<R: BufRead>(
    reader: &mut R,
    line: &mut String,
    limit: usize,
) -> Result<usize, HttpError> {
    let mut buffer = Vec::new();
    let limit_plus_one = (limit as u64).saturating_add(1);
    let mut limited = reader.take(limit_plus_one);
    let bytes_read = limited
        .read_until(b'\n', &mut buffer)
        .map_err(|_| HttpError::bad_request("Failed to read HTTP request."))?;

    if buffer.len() > limit {
        return Err(HttpError::new(
            431,
            "request_headers_too_large",
            "HTTP request header line exceeds the 16384-byte limit.",
        ));
    }
    if bytes_read == 0 {
        return Ok(0);
    }

    let text = std::str::from_utf8(&buffer)
        .map_err(|_| HttpError::bad_request("HTTP headers must be valid UTF-8."))?;
    line.push_str(text);
    Ok(bytes_read)
}

fn write_http_response(stream: &mut TcpStream, response: &HttpResponse) -> io::Result<()> {
    let mut head = format!(
        "HTTP/1.1 {} {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n",
        response.status,
        reason_phrase(response.status),
        response.body.len()
    );

    if let Some(allow) = response.allow {
        head.push_str("Allow: ");
        head.push_str(allow);
        head.push_str("\r\n");
    }
    head.push_str("\r\n");

    stream.write_all(head.as_bytes())?;
    stream.write_all(&response.body)?;
    stream.flush()
}

const fn reason_phrase(status: u16) -> &'static str {
    match status {
        200 => "OK",
        400 => "Bad Request",
        401 => "Unauthorized",
        404 => "Not Found",
        405 => "Method Not Allowed",
        411 => "Length Required",
        413 => "Payload Too Large",
        431 => "Request Header Fields Too Large",
        500 => "Internal Server Error",
        505 => "HTTP Version Not Supported",
        _ => "Error",
    }
}
