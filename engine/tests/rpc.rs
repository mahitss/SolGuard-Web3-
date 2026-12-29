use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use serde_json::Value;
use solguard_engine::{RiskReport, RiskSeverity};

const ENGINE_BIN: &str = env!("CARGO_BIN_EXE_solguard-engine");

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

/// A mock JSON-RPC server that handles `getBalance` and `simulateTransaction`.
struct MockRpcServer {
    url: String,
    port: u16,
    stop: Arc<AtomicBool>,
    requests: Arc<Mutex<Vec<String>>>,
}

impl MockRpcServer {
    /// Spawns a mock server on a random local port.
    fn spawn(pre_lamports: u64, post_lamports: u64) -> Self {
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
                                    "result": pre
                                })
                            } else if method == "simulateTransaction" {
                                serde_json::json!({
                                    "jsonrpc": "2.0",
                                    "id": request_value.get("id"),
                                    "result": {
                                        "value": {
                                            "accounts": [
                                                {"lamports": post}
                                            ]
                                        }
                                    }
                                })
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

    let (_child, addr) = spawn_engine_with_rpc(&rpc_url);

    let request_body = serde_json::json!({
        "tx_base64": legacy_transaction_with_signer(),
        "allowlist": [],
        "simulate_rpc": true
    });
    let payload = serde_json::to_vec(&request_body).expect("serialize request");
    let (status, body) = http_exchange(&addr, &post_request("/decode-evaluate", &payload));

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

    let (_child, addr) = {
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

    let (_child, addr) = spawn_engine_with_rpc(&rpc_url);

    let request_body = serde_json::json!({
        "tx_base64": legacy_empty_transaction_base64(),
        "allowlist": [],
        "simulate_rpc": true
    });
    let payload = serde_json::to_vec(&request_body).expect("serialize request");
    let (status, body) = http_exchange(&addr, &post_request("/decode-evaluate", &payload));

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

    let (_child, addr) = spawn_engine_with_rpc(&rpc_url);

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
    assert_eq!(status, 200);
    assert!(_mock.requests().is_empty());
}
