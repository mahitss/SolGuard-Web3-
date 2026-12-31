use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use serde_json::Value;
use solguard_engine::{
    RiskReport, RiskSeverity, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, TokenBalanceDiff,
    encode_pubkey,
};

const ENGINE_BIN: &str = env!("CARGO_BIN_EXE_solguard-engine");

const TOKEN_PROGRAM_BYTES: [u8; 32] = [
    0x06, 0xdd, 0xf6, 0xe1, 0xd7, 0x65, 0xa1, 0x93, 0xd9, 0xcb, 0xe1, 0x46, 0xce, 0xeb, 0x79, 0xac,
    0x1c, 0xb4, 0x85, 0xed, 0x5f, 0x5b, 0x37, 0x91, 0x3a, 0x8c, 0xf5, 0x85, 0x7e, 0xff, 0x00, 0xa9,
];

fn key(seed: u8) -> [u8; 32] {
    let mut bytes = [0u8; 32];
    for (index, slot) in bytes.iter_mut().enumerate() {
        *slot = seed.wrapping_add((index as u8).wrapping_mul(7));
    }
    bytes
}

/// Minimal legacy transaction: 1 signer, 1 account key (all zeros), 0 instructions.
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

/// Minimal legacy transaction: 1 signer, 1 account key (all zeros), 0 instructions.
fn legacy_empty_transaction_base64() -> String {
    let mut bytes = Vec::new();
    push_compact_u16(&mut bytes, 1); // signature count = 1
    bytes.extend_from_slice(&[0u8; 64]); // signature
    bytes.extend_from_slice(&[1u8, 0u8, 0u8]); // message header
    push_compact_u16(&mut bytes, 1); // account key count = 1
    bytes.extend_from_slice(&[0u8; 32]); // account key (signer = all zeros)
    bytes.extend_from_slice(&[0u8; 32]); // blockhash
    push_compact_u16(&mut bytes, 0); // instruction count = 0
    STANDARD.encode(bytes)
}

/// Minimal legacy transaction with a non-zero signer key (key(1) pattern).
fn legacy_transaction_with_signer() -> String {
    let mut signer = [0u8; 32];
    for (i, byte) in signer.iter_mut().enumerate() {
        *byte = 1u8.wrapping_add((i as u8).wrapping_mul(7));
    }
    let mut bytes = Vec::new();
    push_compact_u16(&mut bytes, 1); // signature count = 1
    bytes.extend_from_slice(&[0u8; 64]); // signature
    bytes.extend_from_slice(&[1u8, 0u8, 0u8]); // message header
    push_compact_u16(&mut bytes, 1); // account key count = 1
    bytes.extend_from_slice(&signer); // account key (signer)
    bytes.extend_from_slice(&[0u8; 32]); // blockhash
    push_compact_u16(&mut bytes, 0); // instruction count = 0
    STANDARD.encode(bytes)
}

fn lookup_table_account_base64(addresses: &[[u8; 32]]) -> String {
    let mut data = vec![0u8; 56];
    data[0..4].copy_from_slice(&1u32.to_le_bytes());
    // Active lookup tables store u64::MAX in the deactivation slot.
    data[4..12].copy_from_slice(&u64::MAX.to_le_bytes());
    for address in addresses {
        data.extend_from_slice(address);
    }
    STANDARD.encode(data)
}

/// Builds a v0 SetAuthority transaction with:
/// * static key: signer (index 0)
/// * lookup table (key(9)) writable index 0 -> token account (index 1)
/// * lookup table (key(9)) readonly index 1 -> SPL Token program (index 2)
///
/// Returns `(tx_base64, lookup_table_account_data_base64)`.
fn v0_set_authority_transaction_with_lookup() -> (String, String) {
    let signer = key(1);
    let token_account = key(2);
    let attacker = key(3);
    let table_key = key(9);
    let mut data = vec![6u8, 0u8];
    data.extend_from_slice(&1u32.to_le_bytes());
    data.extend_from_slice(&attacker);

    let mut bytes = Vec::new();
    push_compact_u16(&mut bytes, 1); // signature count
    bytes.extend_from_slice(&[0u8; 64]); // signature
    bytes.push(0x80); // v0 message prefix
    bytes.extend_from_slice(&[1u8, 0u8, 0u8]); // message header
    push_compact_u16(&mut bytes, 1); // static account key count
    bytes.extend_from_slice(&signer);
    bytes.extend_from_slice(&[0u8; 32]); // recent blockhash
    push_compact_u16(&mut bytes, 1); // instruction count
    bytes.push(2); // program id index (lookup readonly)
    push_compact_u16(&mut bytes, 2); // account index count
    bytes.extend_from_slice(&[1, 0]); // token account (lookup writable), signer
    push_compact_u16(
        &mut bytes,
        u16::try_from(data.len()).expect("instruction data length fits in u16"),
    );
    bytes.extend_from_slice(&data);
    push_compact_u16(&mut bytes, 1); // address lookup table count
    bytes.extend_from_slice(&table_key);
    push_compact_u16(&mut bytes, 1); // writable index count
    bytes.push(0);
    push_compact_u16(&mut bytes, 1); // readonly index count
    bytes.push(1);

    let table_data = lookup_table_account_base64(&[token_account, TOKEN_PROGRAM_BYTES]);
    (STANDARD.encode(bytes), table_data)
}

fn post_request(path: &str, body: &[u8]) -> Vec<u8> {
    let head = format!(
        "POST {path} HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let mut request = head.into_bytes();
    request.extend_from_slice(body);
    request
}

fn http_exchange(addr: &str, request: &[u8]) -> (u16, Vec<u8>) {
    let mut stream = TcpStream::connect(addr).expect("connect to engine HTTP server");
    stream
        .set_read_timeout(Some(std::time::Duration::from_secs(10)))
        .expect("set read timeout");
    stream
        .set_write_timeout(Some(std::time::Duration::from_secs(10)))
        .expect("set write timeout");
    stream.write_all(request).expect("write HTTP request");
    stream.flush().expect("flush HTTP request");
    let _ = stream.shutdown(std::net::Shutdown::Write);

    let mut response = Vec::new();
    stream.read_to_end(&mut response).expect("read HTTP response");
    let split = response
        .windows(4)
        .position(|window| window == b"\r\n\r\n")
        .expect("HTTP response must contain a header terminator");
    let head = std::str::from_utf8(&response[..split]).expect("HTTP headers must be UTF-8");
    let status = head
        .lines()
        .next()
        .and_then(|line| line.split_whitespace().nth(1))
        .and_then(|code| code.parse::<u16>().ok())
        .expect("HTTP status line must contain a status code");
    let body = response[(split + 4)..].to_vec();

    (status, body)
}

#[derive(Clone)]
enum MockLookupResponse {
    /// getMultipleAccounts is not expected; return a JSON-RPC method error.
    NotFound,
    /// Return one valid base64-encoded lookup table account.
    Valid(String),
    /// Return one null account entry.
    NullAccount,
    /// Return an account entry whose data is not valid base64.
    MalformedData,
    /// Return a result object with no `value` field.
    MissingValue,
}

#[derive(Clone)]
struct MockTokenAccount {
    pubkey: String,
    pre_data_base64: String,
    post_data_base64: Option<String>,
    owner: String,
}

/// A mock JSON-RPC server that handles `getBalance`, `simulateTransaction`,
/// `getTokenAccountsByOwner`, and optionally `getMultipleAccounts`.
struct MockRpcServer {
    url: String,
    port: u16,
    stop: Arc<AtomicBool>,
    requests: Arc<Mutex<Vec<String>>>,
}

impl MockRpcServer {
    /// Spawns a mock server on a random local port.
    fn spawn(pre_lamports: u64, post_lamports: u64) -> Self {
        Self::spawn_with_lookup_mode(pre_lamports, post_lamports, MockLookupResponse::NotFound)
    }

    fn spawn_with_lookup(
        pre_lamports: u64,
        post_lamports: u64,
        lookup_data_base64: String,
    ) -> Self {
        Self::spawn_with_lookup_mode(
            pre_lamports,
            post_lamports,
            MockLookupResponse::Valid(lookup_data_base64),
        )
    }

    fn spawn_with_lookup_mode(
        pre_lamports: u64,
        post_lamports: u64,
        lookup_mode: MockLookupResponse,
    ) -> Self {
        Self::spawn_with_scenario(pre_lamports, post_lamports, lookup_mode, Vec::new())
    }

    fn spawn_with_token_accounts(
        pre_lamports: u64,
        post_lamports: u64,
        token_accounts: Vec<MockTokenAccount>,
    ) -> Self {
        Self::spawn_with_scenario(
            pre_lamports,
            post_lamports,
            MockLookupResponse::NotFound,
            token_accounts,
        )
    }

    fn spawn_with_scenario(
        pre_lamports: u64,
        post_lamports: u64,
        lookup_mode: MockLookupResponse,
        token_accounts: Vec<MockTokenAccount>,
    ) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind mock RPC server");
        let port = listener
            .local_addr()
            .expect("mock server local addr")
            .port();
        let url = format!("http://127.0.0.1:{port}");
        let stop = Arc::new(AtomicBool::new(false));
        let requests = Arc::new(Mutex::new(Vec::new()));

        let stop_clone = stop.clone();
        let requests_clone = requests.clone();
        let pre = pre_lamports;
        let post = post_lamports;

        thread::spawn(move || {
            while !stop_clone.load(Ordering::Relaxed) {
                match listener.accept() {
                    Ok((mut stream, _)) => {
                        let _ = stream.set_read_timeout(Some(std::time::Duration::from_secs(5)));
                        let _ = stream.set_write_timeout(Some(std::time::Duration::from_secs(5)));

                        let mut reader = BufReader::new(&stream);
                        let mut body = String::new();
                        // Read headers to find Content-Length and the blank line.
                        let mut content_length: Option<usize> = None;
                        loop {
                            let mut line = String::new();
                            let bytes = reader.read_line(&mut line).unwrap_or(0);
                            if bytes == 0 || line == "\r\n" || line == "\n" {
                                break;
                            }
                            if let Some((name, value)) = line.trim_end().split_once(':') {
                                if name.trim().eq_ignore_ascii_case("content-length") {
                                    content_length = value.trim().parse().ok();
                                }
                            }
                        }
                        if let Some(len) = content_length {
                            let mut buf = vec![0u8; len];
                            if reader.read_exact(&mut buf).is_ok() {
                                body = String::from_utf8_lossy(&buf).to_string();
                            }
                        }

                        if let Ok(request_value) = serde_json::from_str::<Value>(&body) {
                            let mut requests_lock = requests_clone.lock().unwrap();
                            requests_lock.push(body.clone());
                            drop(requests_lock);

                            let method = request_value
                                .get("method")
                                .and_then(Value::as_str)
                                .unwrap_or("");

                            let response_body = if method == "getBalance" {
                                serde_json::json!({
                                    "jsonrpc": "2.0",
                                    "id": request_value.get("id"),
                                    "result": {"context": {"slot": 1}, "value": pre}
                                })
                            } else if method == "simulateTransaction" {
                                let mut accounts = vec![serde_json::json!({"lamports": post})];
                                for token_account in &token_accounts {
                                    match &token_account.post_data_base64 {
                                        Some(data_base64) => accounts.push(serde_json::json!({
                                            "data": [data_base64, "base64"],
                                            "executable": false,
                                            "lamports": 2_039_280,
                                            "owner": token_account.owner,
                                            "rentEpoch": 0,
                                            "space": 165
                                        })),
                                        None => accounts.push(Value::Null),
                                    }
                                }
                                serde_json::json!({
                                    "jsonrpc": "2.0",
                                    "id": request_value.get("id"),
                                    "result": {
                                        "value": {
                                            "accounts": accounts
                                        }
                                    }
                                })
                            } else if method == "getTokenAccountsByOwner" {
                                let value: Vec<Value> = token_accounts
                                    .iter()
                                    .map(|token_account| {
                                        serde_json::json!({
                                            "pubkey": token_account.pubkey,
                                            "account": {
                                                "data": [token_account.pre_data_base64, "base64"],
                                                "executable": false,
                                                "lamports": 2_039_280,
                                                "owner": token_account.owner,
                                                "rentEpoch": 0,
                                                "space": 165
                                            }
                                        })
                                    })
                                    .collect();
                                serde_json::json!({
                                    "jsonrpc": "2.0",
                                    "id": request_value.get("id"),
                                    "result": {"context": {"slot": 1}, "value": value}
                                })
                            } else if method == "getMultipleAccounts" {
                                if !token_accounts.is_empty()
                                    && matches!(lookup_mode, MockLookupResponse::NotFound)
                                {
                                    let requested = request_value
                                        .get("params")
                                        .and_then(|params| params.get(0))
                                        .and_then(Value::as_array);
                                    let value: Vec<Value> = requested
                                        .map(|keys| {
                                            keys.iter()
                                                .map(|key| {
                                                    let key_str =
                                                        key.as_str().unwrap_or_default();
                                                    token_accounts
                                                        .iter()
                                                        .find(|account| account.pubkey == key_str)
                                                        .map(|account| {
                                                            serde_json::json!({
                                                                "data": [account.pre_data_base64, "base64"],
                                                                "executable": false,
                                                                "lamports": 2_039_280,
                                                                "owner": account.owner,
                                                                "rentEpoch": 0,
                                                                "space": 165
                                                            })
                                                        })
                                                        .unwrap_or(Value::Null)
                                                })
                                                .collect()
                                        })
                                        .unwrap_or_default();
                                    serde_json::json!({
                                        "jsonrpc": "2.0",
                                        "id": request_value.get("id"),
                                        "result": {"context": {"slot": 1}, "value": value}
                                    })
                                } else {
                                    match &lookup_mode {
                                        MockLookupResponse::Valid(data_base64) => serde_json::json!({
                                            "jsonrpc": "2.0",
                                            "id": request_value.get("id"),
                                            "result": {
                                                "context": {"slot": 1},
                                                "value": [{
                                                    "data": [data_base64, "base64"],
                                                    "executable": false,
                                                    "lamports": 1_000_000,
                                                    "owner": "AddressLookupTab1e1111111111111111111111111",
                                                    "rentEpoch": 0,
                                                    "space": 120
                                                }]
                                            }
                                        }),
                                        MockLookupResponse::NullAccount => serde_json::json!({
                                            "jsonrpc": "2.0",
                                            "id": request_value.get("id"),
                                            "result": {"context": {"slot": 1}, "value": [null]}
                                        }),
                                        MockLookupResponse::MalformedData => serde_json::json!({
                                            "jsonrpc": "2.0",
                                            "id": request_value.get("id"),
                                            "result": {
                                                "context": {"slot": 1},
                                                "value": [{"data": ["!!!not-base64!!!", "base64"]}]
                                            }
                                        }),
                                        MockLookupResponse::MissingValue => serde_json::json!({
                                            "jsonrpc": "2.0",
                                            "id": request_value.get("id"),
                                            "result": {"context": {"slot": 1}}
                                        }),
                                        MockLookupResponse::NotFound => serde_json::json!({
                                            "jsonrpc": "2.0",
                                            "id": request_value.get("id"),
                                            "error": {"code": -32601, "message": "Method not found"}
                                        }),
                                    }
                                }
                            } else {
                                serde_json::json!({
                                    "jsonrpc": "2.0",
                                    "id": request_value.get("id"),
                                    "error": {"code": -32601, "message": "Method not found"}
                                })
                            };

                            let response_text = serde_json::to_string(&response_body).unwrap();
                            let http_response = format!(
                                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                                response_text.len(),
                                response_text
                            );
                            let _ = stream.write_all(http_response.as_bytes());
                            let _ = stream.flush();
                        }
                        let _ = stream.shutdown(std::net::Shutdown::Both);
                    }
                    Err(_) => {
                        thread::sleep(std::time::Duration::from_millis(10));
                    }
                }
            }
        });

        // Give the accept thread a moment to start listening.
        thread::sleep(std::time::Duration::from_millis(200));

        Self {
            url,
            port,
            stop,
            requests,
        }
    }

    fn url(&self) -> &str {
        &self.url
    }

    fn requests(&self) -> Vec<String> {
        self.requests.lock().unwrap().clone()
    }
}

impl Drop for MockRpcServer {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
        // Connect to unblock the accept loop if it is waiting.
        let _ = TcpStream::connect(format!("127.0.0.1:{}", self.port));
    }
}

fn spawn_engine_with_rpc(rpc_url: &str) -> (std::process::Child, String) {
    let mut child = Command::new(ENGINE_BIN)
        .args(["--serve", "127.0.0.1:0"])
        .env("SOLANA_RPC_URL", rpc_url)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .expect("spawn engine HTTP server");

    let stderr = child.stderr.take().expect("capture engine server stderr");
    let mut reader = BufReader::new(stderr);
    let mut readiness_line = String::new();
    reader
        .read_line(&mut readiness_line)
        .expect("read engine server readiness line");

    let prefix = "solguard-engine listening on http://";
    let addr = readiness_line
        .trim()
        .strip_prefix(prefix)
        .expect("unexpected readiness line")
        .to_owned();

    (child, addr)
}

#[test]
fn simulate_rpc_populates_balances_and_triggers_full_sol_drain() {
    // pre = 1,000,000 lamports, post = 50,000 lamports -> 95% drop > 90% threshold
    let _mock = MockRpcServer::spawn(1_000_000, 50_000);
    let rpc_url = _mock.url().to_owned();

    let (mut child, addr) = spawn_engine_with_rpc(&rpc_url);

    let request_body = serde_json::json!({
        "tx_base64": legacy_transaction_with_signer(),
        "allowlist": [],
        "simulate_rpc": true
    });
    let payload = serde_json::to_vec(&request_body).expect("serialize request");
    let (status, body) = http_exchange(&addr, &post_request("/decode-evaluate", &payload));

    let _ = child.kill();
    let _ = child.wait();

    assert_eq!(
        status,
        200,
        "decode-evaluate with simulate_rpc must return 200, got {status}"
    );

    let report: RiskReport = serde_json::from_slice(&body).expect("response must be a RiskReport");
    assert_eq!(
        report.severity,
        RiskSeverity::CriticalBlock,
        "expected CriticalBlock severity, got {:?}",
        report.severity
    );
    assert!(
        report
            .findings
            .iter()
            .any(|f| f.rule_id == "FULL_SOL_DRAIN"),
        "expected FULL_SOL_DRAIN finding, got {:?}",
        report.findings
    );

    // Verify the mock received both getBalance and simulateTransaction calls.
    let requests = _mock.requests();
    assert!(
        requests.iter().any(|r| r.contains("\"method\":\"getBalance\"")),
        "mock should receive getBalance call, got {requests:?}"
    );
    assert!(
        requests.iter().any(|r| r.contains("\"method\":\"simulateTransaction\"")),
        "mock should receive simulateTransaction call, got {requests:?}"
    );
}

#[test]
fn simulate_rpc_without_url_returns_503_rpc_not_configured() {
    // Ensure SOLANA_RPC_URL is not set in the environment.
    unsafe { std::env::remove_var("SOLANA_RPC_URL") };

    let (mut child, addr) = {
        let mut child = Command::new(ENGINE_BIN)
            .args(["--serve", "127.0.0.1:0"])
            .env_remove("SOLANA_RPC_URL")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .expect("spawn engine HTTP server");

        let stderr = child.stderr.take().expect("capture engine server stderr");
        let mut reader = BufReader::new(stderr);
        let mut readiness_line = String::new();
        reader
            .read_line(&mut readiness_line)
            .expect("read engine server readiness line");

        let prefix = "solguard-engine listening on http://";
        let addr = readiness_line
            .trim()
            .strip_prefix(prefix)
            .expect("unexpected readiness line")
            .to_owned();

        (child, addr)
    };

    let request_body = serde_json::json!({
        "tx_base64": legacy_empty_transaction_base64(),
        "allowlist": [],
        "simulate_rpc": true
    });
    let payload = serde_json::to_vec(&request_body).expect("serialize request");
    let (status, body) = http_exchange(&addr, &post_request("/decode-evaluate", &payload));

    let _ = child.kill();
    let _ = child.wait();

    assert_eq!(
        status,
        503,
        "simulate_rpc without SOLANA_RPC_URL must return 503, got {status}"
    );

    let text = String::from_utf8_lossy(&body);
    assert!(
        text.contains("\"code\":\"rpc_not_configured\""),
        "response must contain rpc_not_configured code, got {text}"
    );
    assert!(
        text.contains("RPC simulation is not configured"),
        "response must contain rpc_not_configured message, got {text}"
    );
}

#[test]
fn malformed_rpc_response_returns_502_without_leaking_url() {
    // A mock server that returns a malformed (non-JSON) response.
    let listener = TcpListener::bind("127.0.0.1:0").expect("bind mock RPC server");
    let port = listener.local_addr().expect("mock server local addr").port();
    let rpc_url = format!("http://127.0.0.1:{port}/rpc?api-key=secret-key-12345");

    let stop = Arc::new(AtomicBool::new(false));
    let stop_clone = stop.clone();
    thread::spawn(move || {
        listener.set_nonblocking(true).expect("set nonblocking");
        while !stop_clone.load(Ordering::Relaxed) {
            match listener.accept() {
                Ok((mut stream, _)) => {
                    let _ = stream.set_read_timeout(Some(std::time::Duration::from_secs(5)));
                    let _ = stream.set_write_timeout(Some(std::time::Duration::from_secs(5)));

                    let mut reader = BufReader::new(&stream);
                    // Read and discard the entire request.
                    let mut buffer = [0u8; 4096];
                    let _ = reader.read(&mut buffer);

                    let http_response = "HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: 13\r\nConnection: close\r\n\r\nnot valid json";
                    let _ = stream.write_all(http_response.as_bytes());
                    let _ = stream.flush();
                    let _ = stream.shutdown(std::net::Shutdown::Both);
                }
                Err(_) => {
                    thread::sleep(std::time::Duration::from_millis(10));
                }
            }
        }
    });

    let (mut child, addr) = spawn_engine_with_rpc(&rpc_url);

    let request_body = serde_json::json!({
        "tx_base64": legacy_empty_transaction_base64(),
        "allowlist": [],
        "simulate_rpc": true
    });
    let payload = serde_json::to_vec(&request_body).expect("serialize request");
    let (status, body) = http_exchange(&addr, &post_request("/decode-evaluate", &payload));

    let _ = child.kill();
    let _ = child.wait();

    assert_eq!(
        status,
        502,
        "malformed RPC response must return 502, got {status}"
    );

    let text = String::from_utf8_lossy(&body);
    // Must not leak the RPC URL (which contains an API key).
    assert!(!text.contains("secret-key-12345"), "response leaked API key: {text}");
    assert!(!text.contains("127.0.0.1"), "response leaked RPC URL host: {text}");
    assert!(!text.contains("/rpc"), "response leaked RPC URL path: {text}");
    assert!(
        text.contains("\"code\":\"rpc_invalid_response\""),
        "response must contain rpc_invalid_response code, got {text}"
    );

    stop.store(true, Ordering::Relaxed);
}

#[test]
fn simulate_rpc_false_ignores_rpc_url() {
    // Even when SOLANA_RPC_URL is set, simulate_rpc: false (default) must not
    // attempt any RPC call.
    let _mock = MockRpcServer::spawn(1_000_000, 50_000);
    let rpc_url = _mock.url().to_owned();

    let (mut child, addr) = spawn_engine_with_rpc(&rpc_url);

    // simulate_rpc defaults to false when omitted.
    let request_body = serde_json::json!({
        "tx_base64": legacy_empty_transaction_base64(),
        "allowlist": []
    });
    let payload = serde_json::to_vec(&request_body).expect("serialize request");
    let (status, body) = http_exchange(&addr, &post_request("/decode-evaluate", &payload));
    assert_eq!(status, 200);

    let report: RiskReport = serde_json::from_slice(&body).expect("response must be a RiskReport");
    assert_eq!(report.score, 0);
    assert_eq!(report.severity, RiskSeverity::Safe);

    // The mock should not have received any requests.
    assert!(
        _mock.requests().is_empty(),
        "mock should not receive RPC calls when simulate_rpc is false, got {:?}",
        _mock.requests()
    );

    // Explicit simulate_rpc: false also skips RPC.
    let request_body = serde_json::json!({
        "tx_base64": legacy_empty_transaction_base64(),
        "allowlist": [],
        "simulate_rpc": false
    });
    let payload = serde_json::to_vec(&request_body).expect("serialize request");
    let (status, _body) = http_exchange(&addr, &post_request("/decode-evaluate", &payload));

    let _ = child.kill();
    let _ = child.wait();

    assert_eq!(status, 200);
    assert!(_mock.requests().is_empty());
}

#[test]
fn simulate_rpc_resolves_v0_lookup_tables_and_evaluates_set_authority() {
    let (tx_base64, table_data_base64) = v0_set_authority_transaction_with_lookup();
    let mock = MockRpcServer::spawn_with_lookup(1_000_000, 1_000_000, table_data_base64);
    let rpc_url = mock.url().to_owned();
    let (mut child, addr) = spawn_engine_with_rpc(&rpc_url);

    let request_body = serde_json::json!({
        "tx_base64": tx_base64,
        "allowlist": [],
        "simulate_rpc": true
    });
    let payload = serde_json::to_vec(&request_body).expect("serialize request");
    let (status, body) = http_exchange(&addr, &post_request("/decode-evaluate", &payload));

    let _ = child.kill();
    let _ = child.wait();

    assert_eq!(
        status,
        200,
        "v0 lookup resolution must return 200, got {status}: {}",
        String::from_utf8_lossy(&body)
    );

    let report: RiskReport = serde_json::from_slice(&body).expect("response must be a RiskReport");
    assert_eq!(report.score, 80);
    assert_eq!(report.severity, RiskSeverity::CriticalBlock);
    assert!(
        report
            .findings
            .iter()
            .any(|finding| finding.rule_id == "SET_AUTHORITY_UNAUTHORIZED"),
        "expected SET_AUTHORITY_UNAUTHORIZED finding, got {:?}",
        report.findings
    );

    let requests = mock.requests();
    let expected_table_key = encode_pubkey(&key(9));
    let multiple = requests
        .iter()
        .find(|request| request.contains("\"method\":\"getMultipleAccounts\""))
        .expect("mock should receive getMultipleAccounts");
    assert!(
        multiple.contains("\"encoding\":\"base64\""),
        "getMultipleAccounts must request base64 encoding: {multiple}"
    );
    assert!(
        multiple.contains(&expected_table_key),
        "getMultipleAccounts must include lookup table key {expected_table_key}: {multiple}"
    );
    assert!(
        requests
            .iter()
            .any(|request| request.contains("\"method\":\"getBalance\"")),
        "mock should receive getBalance after lookup resolution: {requests:?}"
    );
    assert!(
        requests
            .iter()
            .any(|request| request.contains("\"method\":\"simulateTransaction\"")),
        "mock should receive simulateTransaction after lookup resolution: {requests:?}"
    );
}

#[test]
fn simulate_rpc_lookup_table_missing_or_malformed_data_returns_502() {
    let (tx_base64, _) = v0_set_authority_transaction_with_lookup();

    for mode in [
        MockLookupResponse::NullAccount,
        MockLookupResponse::MalformedData,
        MockLookupResponse::MissingValue,
    ] {
        let mock = MockRpcServer::spawn_with_lookup_mode(1_000_000, 1_000_000, mode);
        let rpc_url = mock.url().to_owned();
        let (mut child, addr) = spawn_engine_with_rpc(&rpc_url);

        let request_body = serde_json::json!({
            "tx_base64": tx_base64,
            "allowlist": [],
            "simulate_rpc": true
        });
        let payload = serde_json::to_vec(&request_body).expect("serialize request");
        let (status, body) = http_exchange(&addr, &post_request("/decode-evaluate", &payload));

        let _ = child.kill();
        let _ = child.wait();

        let text = String::from_utf8_lossy(&body);
        assert_eq!(
            status, 502,
            "missing/malformed/null lookup account data must return 502, got {status}: {text}"
        );
        assert!(
            text.contains("\"code\":\"rpc_invalid_account_data\""),
            "response must contain rpc_invalid_account_data code: {text}"
        );
        assert!(
            !text.contains("127.0.0.1"),
            "response must not leak RPC URL host: {text}"
        );
        assert!(
            !text.contains("not-base64"),
            "response must not leak RPC account data: {text}"
        );
    }
}

fn spl_token_account_data(mint: &[u8; 32], owner: &[u8; 32], amount: u64) -> Vec<u8> {
    let mut data = vec![0u8; 165];
    data[0..32].copy_from_slice(mint);
    data[32..64].copy_from_slice(owner);
    data[64..72].copy_from_slice(&amount.to_le_bytes());
    data
}

#[test]
fn simulate_rpc_derives_token_balance_diffs_for_token_drain() {
    let signer = key(1);
    let token_account = key(20);
    let mint = key(21);
    let token_account_pubkey = encode_pubkey(&token_account);
    let mint_pubkey = encode_pubkey(&mint);

    let pre_data = STANDARD.encode(spl_token_account_data(&mint, &signer, 1_000));
    let post_data = STANDARD.encode(spl_token_account_data(&mint, &signer, 250));
    let mock = MockRpcServer::spawn_with_token_accounts(
        1_000_000,
        1_000_000,
        vec![MockTokenAccount {
            pubkey: token_account_pubkey.clone(),
            pre_data_base64: pre_data,
            post_data_base64: Some(post_data),
            owner: TOKEN_PROGRAM_ID.to_owned(),
        }],
    );
    let rpc_url = mock.url().to_owned();
    let (mut child, addr) = spawn_engine_with_rpc(&rpc_url);

    let request_body = serde_json::json!({
        "tx_base64": legacy_transaction_with_signer(),
        "allowlist": [],
        "simulate_rpc": true
    });
    let payload = serde_json::to_vec(&request_body).expect("serialize request");
    let (status, body) = http_exchange(&addr, &post_request("/decode-evaluate", &payload));

    let _ = child.kill();
    let _ = child.wait();

    assert_eq!(
        status,
        200,
        "token-diff simulation must return 200, got {status}: {}",
        String::from_utf8_lossy(&body)
    );
    let text = String::from_utf8_lossy(&body);
    assert!(
        text.contains("\"token_balance_diffs\""),
        "response must include token_balance_diffs: {text}"
    );
    assert!(
        text.contains("\"-750\""),
        "token delta must serialize as an exact negative decimal string: {text}"
    );

    let report: RiskReport = serde_json::from_slice(&body).expect("response must be a RiskReport");
    let telemetry = report.telemetry.as_ref().expect("telemetry is populated");
    assert_eq!(
        telemetry.token_balance_diffs,
        vec![TokenBalanceDiff {
            mint: mint_pubkey.clone(),
            pre_amount: 1_000,
            post_amount: 250,
            delta: -750,
        }]
    );

    let requests = mock.requests();
    assert!(
        requests
            .iter()
            .any(|request| request.contains("\"method\":\"getTokenAccountsByOwner\"")),
        "mock should receive getTokenAccountsByOwner for token discovery: {requests:?}"
    );
    assert!(
        requests
            .iter()
            .any(|request| request.contains("\"method\":\"getMultipleAccounts\"")
                && request.contains(&token_account_pubkey)),
        "mock should receive getMultipleAccounts for pre token balance: {requests:?}"
    );
    assert!(
        requests
            .iter()
            .any(|request| request.contains("\"method\":\"simulateTransaction\"")
                && request.contains(&token_account_pubkey)),
        "simulateTransaction must request post token account data: {requests:?}"
    );
}

#[test]
fn simulate_rpc_skips_short_and_non_spl_token_account_data() {
    let signer = key(1);

    // Short pre/post data (<72 bytes) must be skipped safely.
    let short_account = key(22);
    let short_data = STANDARD.encode([0u8; 40]);
    // Non-SPL owner must be skipped even when data is long enough and parseable.
    let non_spl_account = key(23);
    let non_spl_mint = key(24);
    let non_spl_pre = STANDARD.encode(spl_token_account_data(&non_spl_mint, &signer, 900));
    let non_spl_post = STANDARD.encode(spl_token_account_data(&non_spl_mint, &signer, 100));
    // Valid pre data whose post data is truncated must be skipped without panic.
    let truncated_post_account = key(25);
    let truncated_post_mint = key(26);
    let truncated_post_pre =
        STANDARD.encode(spl_token_account_data(&truncated_post_mint, &signer, 500));
    let truncated_post_data = STANDARD.encode([0u8; 71]);

    let mock = MockRpcServer::spawn_with_token_accounts(
        1_000_000,
        1_000_000,
        vec![
            MockTokenAccount {
                pubkey: encode_pubkey(&short_account),
                pre_data_base64: short_data.clone(),
                post_data_base64: Some(short_data),
                owner: TOKEN_2022_PROGRAM_ID.to_owned(),
            },
            MockTokenAccount {
                pubkey: encode_pubkey(&non_spl_account),
                pre_data_base64: non_spl_pre,
                post_data_base64: Some(non_spl_post),
                owner: "11111111111111111111111111111111".to_owned(),
            },
            MockTokenAccount {
                pubkey: encode_pubkey(&truncated_post_account),
                pre_data_base64: truncated_post_pre,
                post_data_base64: Some(truncated_post_data),
                owner: TOKEN_PROGRAM_ID.to_owned(),
            },
        ],
    );
    let rpc_url = mock.url().to_owned();
    let (mut child, addr) = spawn_engine_with_rpc(&rpc_url);

    let request_body = serde_json::json!({
        "tx_base64": legacy_transaction_with_signer(),
        "allowlist": [],
        "simulate_rpc": true
    });
    let payload = serde_json::to_vec(&request_body).expect("serialize request");
    let (status, body) = http_exchange(&addr, &post_request("/decode-evaluate", &payload));

    let _ = child.kill();
    let _ = child.wait();

    assert_eq!(
        status,
        200,
        "non-SPL/short token data must not fail simulation, got {status}: {}",
        String::from_utf8_lossy(&body)
    );
    let report: RiskReport = serde_json::from_slice(&body).expect("response must be a RiskReport");
    let telemetry = report.telemetry.as_ref().expect("telemetry is populated");
    assert!(
        telemetry.token_balance_diffs.is_empty(),
        "short/non-SPL accounts must be skipped, got {:?}",
        telemetry.token_balance_diffs
    );
    let text = String::from_utf8_lossy(&body);
    assert!(
        !text.contains("\"token_balance_diffs\""),
        "empty token diffs should be omitted from JSON: {text}"
    );
}
