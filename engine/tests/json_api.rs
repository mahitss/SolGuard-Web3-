use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Shutdown, TcpStream};
use std::process::{Child, Command, Output, Stdio};
use std::time::Duration;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use serde_json::Value;
use solguard_engine::{
    AuthorityType, ClosedAccount, CpiCall, EvaluateRequest, InstructionSummary, RiskReport,
    RiskSeverity, RiskTelemetry, SimulationSnapshot, TokenBalanceDiff,
    UNLIMITED_APPROVAL_THRESHOLD, evaluate_risk,
};

const ENGINE_BIN: &str = env!("CARGO_BIN_EXE_solguard-engine");
const MAX_INPUT_BYTES: usize = 1024 * 1024;
const TOKEN_PROGRAM: &str = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const SIGNER: &str = "SignerPubkey111111111111111111111111111111";
const VERIFIED: &str = "VerifiedPubkey1111111111111111111111111111";
const ATTACKER: &str = "AttackerPubkey1111111111111111111111111111";

fn evaluate_request(request: &EvaluateRequest) -> RiskReport {
    let allowlist: Vec<&str> = request.allowlist.iter().map(String::as_str).collect();
    evaluate_risk(&request.snapshot, &allowlist)
}

fn clean_request() -> EvaluateRequest {
    EvaluateRequest {
        snapshot: SimulationSnapshot {
            signer_pubkey: SIGNER.to_owned(),
            pre_sol_lamports: 1_000_000_000,
            post_sol_lamports: 999_999_000,
            has_incoming_asset_swap: false,
            instructions: vec![
                InstructionSummary {
                    program_id: TOKEN_PROGRAM.to_owned(),
                    instruction_name: "SetAuthority".to_owned(),
                    authority_type: Some(AuthorityType::MintTokens),
                    authority_target: Some(SIGNER.to_owned()),
                    ..InstructionSummary::default()
                },
                InstructionSummary {
                    program_id: TOKEN_PROGRAM.to_owned(),
                    instruction_name: "SetAuthority".to_owned(),
                    authority_type: Some(AuthorityType::FreezeAccount),
                    authority_target: Some(VERIFIED.to_owned()),
                    ..InstructionSummary::default()
                },
                InstructionSummary {
                    program_id: TOKEN_PROGRAM.to_owned(),
                    instruction_name: "SetAuthority".to_owned(),
                    authority_type: Some(AuthorityType::AccountOwner),
                    authority_target: Some(SIGNER.to_owned()),
                    ..InstructionSummary::default()
                },
                InstructionSummary {
                    program_id: TOKEN_PROGRAM.to_owned(),
                    instruction_name: "ApproveChecked".to_owned(),
                    delegate_amount: Some(UNLIMITED_APPROVAL_THRESHOLD - 1),
                    spender: Some(VERIFIED.to_owned()),
                    ..InstructionSummary::default()
                },
                InstructionSummary {
                    program_id: TOKEN_PROGRAM.to_owned(),
                    instruction_name: "Transfer".to_owned(),
                    destination: Some(VERIFIED.to_owned()),
                    ..InstructionSummary::default()
                },
            ],
            cpi_calls: vec![CpiCall {
                program_id: VERIFIED.to_owned(),
            }],
            closed_token_accounts: vec![ClosedAccount {
                destination: SIGNER.to_owned(),
                rent_lamports: 2_039_280,
            }],
            token_balance_diffs: Vec::new(),
        },
        allowlist: vec![VERIFIED.to_owned()],
    }
}

fn drain_request() -> EvaluateRequest {
    EvaluateRequest {
        snapshot: SimulationSnapshot {
            signer_pubkey: SIGNER.to_owned(),
            pre_sol_lamports: 1_000_000,
            post_sol_lamports: 0,
            ..SimulationSnapshot::default()
        },
        allowlist: Vec::new(),
    }
}

fn multi_rule_request() -> EvaluateRequest {
    let mut request = drain_request();

    request
        .snapshot
        .instructions
        .push(InstructionSummary {
            program_id: TOKEN_PROGRAM.to_owned(),
            instruction_name: "SetAuthority".to_owned(),
            authority_type: Some(AuthorityType::MintTokens),
            authority_target: Some(ATTACKER.to_owned()),
            ..InstructionSummary::default()
        });
    request
        .snapshot
        .instructions
        .push(InstructionSummary {
            program_id: TOKEN_PROGRAM.to_owned(),
            instruction_name: "ApproveChecked".to_owned(),
            delegate_amount: Some(u64::MAX),
            spender: Some(ATTACKER.to_owned()),
            ..InstructionSummary::default()
        });
    request.snapshot.cpi_calls.push(CpiCall {
        program_id: ATTACKER.to_owned(),
    });
    request
        .snapshot
        .closed_token_accounts
        .push(ClosedAccount {
            destination: ATTACKER.to_owned(),
            rent_lamports: 2_039_280,
        });
    request
        .snapshot
        .closed_token_accounts
        .push(ClosedAccount {
            destination: ATTACKER.to_owned(),
            rent_lamports: 2_039_280,
        });

    request
}

fn run_stdin(input: &[u8]) -> Output {
    let mut child = Command::new(ENGINE_BIN)
        .arg("--stdin")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("spawn engine binary");

    let mut stdin = child.stdin.take().expect("open engine stdin");
    stdin.write_all(input).expect("write stdin payload");
    drop(stdin);

    child.wait_with_output().expect("wait for engine binary")
}

fn assert_clean_error_body(bytes: &[u8], expected_code: &str) {
    let envelope: Value = serde_json::from_slice(bytes).expect("error output must be JSON");
    assert_eq!(
        envelope.pointer("/error/code").and_then(Value::as_str),
        Some(expected_code)
    );

    let message = envelope
        .pointer("/error/message")
        .and_then(Value::as_str)
        .expect("error.message must be a string");
    assert!(!message.is_empty());

    let text = String::from_utf8_lossy(bytes);
    assert!(!text.contains("panicked"));
    assert!(!text.contains("src/"));
    assert!(!text.contains("src\\"));
    assert!(!text.contains(".rs:"));
}

struct ChildGuard {
    child: Child,
}

impl Drop for ChildGuard {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn spawn_server() -> (ChildGuard, String) {
    spawn_server_with_token(None)
}

fn spawn_server_with_token(engine_auth_token: Option<&str>) -> (ChildGuard, String) {
    let mut command = Command::new(ENGINE_BIN);
    command
        .args(["--serve", "127.0.0.1:0"])
        .env_remove("ENGINE_AUTH_TOKEN")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    if let Some(token) = engine_auth_token {
        command.env("ENGINE_AUTH_TOKEN", token);
    }
    let mut child = command.spawn().expect("spawn engine HTTP server");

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
        .unwrap_or_else(|| panic!("unexpected readiness line: {readiness_line:?}"))
        .to_owned();

    (ChildGuard { child }, addr)
}

fn post_request(path: &str, body: &[u8]) -> Vec<u8> {
    post_request_with_token(path, body, None)
}

fn post_request_with_token(path: &str, body: &[u8], engine_token: Option<&str>) -> Vec<u8> {
    let token_header = match engine_token {
        Some(token) => format!("X-Engine-Token: {token}\r\n"),
        None => String::new(),
    };
    let head = format!(
        "POST {path} HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\n{token_header}Content-Length: {}\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let mut request = head.into_bytes();
    request.extend_from_slice(body);
    request
}

fn http_exchange(addr: &str, request: &[u8]) -> (u16, Vec<u8>) {
    let mut stream = TcpStream::connect(addr).expect("connect to engine HTTP server");
    stream
        .set_read_timeout(Some(Duration::from_secs(5)))
        .expect("set HTTP read timeout");
    stream
        .set_write_timeout(Some(Duration::from_secs(5)))
        .expect("set HTTP write timeout");
    stream.write_all(request).expect("write HTTP request");
    stream.flush().expect("flush HTTP request");
    let _ = stream.shutdown(Shutdown::Write);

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

#[test]
fn clean_request_and_report_round_trip_through_json() {
    let request = clean_request();
    let direct_report = evaluate_request(&request);
    assert_eq!(direct_report.score, 0);
    assert_eq!(direct_report.severity, RiskSeverity::Safe);
    assert!(direct_report.findings.is_empty());

    let request_json = serde_json::to_string(&request).expect("serialize clean request");
    assert!(request_json.contains("\"has_incoming_asset_swap\":false"));
    assert!(request_json.contains("\"authority_type\":\"MintTokens\""));
    assert!(request_json.contains("\"authority_type\":\"FreezeAccount\""));
    assert!(request_json.contains("\"authority_type\":\"AccountOwner\""));

    let decoded_request: EvaluateRequest =
        serde_json::from_str(&request_json).expect("deserialize clean request");
    assert_eq!(decoded_request, request);

    let evaluated = evaluate_request(&decoded_request);
    assert_eq!(evaluated, direct_report);

    let report_json = serde_json::to_string(&evaluated).expect("serialize clean report");
    let decoded_report: RiskReport =
        serde_json::from_str(&report_json).expect("deserialize clean report");
    assert_eq!(decoded_report, direct_report);
    assert_eq!(decoded_report.severity, RiskSeverity::Safe);
}

#[test]
fn multi_rule_request_and_report_round_trip_through_json() {
    let request = multi_rule_request();
    let direct_report = evaluate_request(&request);
    assert_eq!(direct_report.score, 100);
    assert_eq!(direct_report.severity, RiskSeverity::CriticalBlock);
    assert_eq!(direct_report.findings.len(), 6);

    let request_json = serde_json::to_string(&request).expect("serialize multi-rule request");
    let decoded_request: EvaluateRequest =
        serde_json::from_str(&request_json).expect("deserialize multi-rule request");
    assert_eq!(decoded_request, request);

    let evaluated = evaluate_request(&decoded_request);
    assert_eq!(evaluated, direct_report);

    let report_json = serde_json::to_string(&evaluated).expect("serialize multi-rule report");
    assert!(report_json.contains("\"severity\":\"CriticalBlock\""));
    let decoded_report: RiskReport =
        serde_json::from_str(&report_json).expect("deserialize multi-rule report");
    assert_eq!(decoded_report, direct_report);

    let rule_ids: Vec<&str> = decoded_report
        .findings
        .iter()
        .map(|finding| finding.rule_id.as_str())
        .collect();
    assert_eq!(
        rule_ids,
        [
            "SET_AUTHORITY_UNAUTHORIZED",
            "UNLIMITED_TOKEN_APPROVE",
            "FULL_SOL_DRAIN",
            "UNKNOWN_PROGRAM_CPI",
            "CLOSE_ACCOUNT_SWEEP",
            "MULTI_AUTHORITY_CHANGE",
        ]
    );
}

#[test]
fn stdin_evaluates_drain_payload_as_critical_block() {
    let payload = serde_json::to_vec(&drain_request()).expect("serialize drain request");
    let output = run_stdin(&payload);

    assert!(
        output.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    assert!(output.stderr.is_empty());

    let report: RiskReport =
        serde_json::from_slice(&output.stdout).expect("stdout must be a RiskReport");
    assert_eq!(report.score, 70);
    assert_eq!(report.severity, RiskSeverity::CriticalBlock);
    assert_eq!(report.findings.len(), 1);
    assert_eq!(report.findings[0].rule_id, "FULL_SOL_DRAIN");
    assert_eq!(report.findings[0].score_impact, 70);
}

#[test]
fn stdin_accepts_payload_at_exact_size_limit() {
    let mut payload = serde_json::to_vec(&clean_request()).expect("serialize clean request");
    assert!(payload.len() < MAX_INPUT_BYTES);
    payload.resize(MAX_INPUT_BYTES, b' ');

    let output = run_stdin(&payload);

    assert!(
        output.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    assert!(output.stderr.is_empty());
    let report: RiskReport =
        serde_json::from_slice(&output.stdout).expect("stdout must be a RiskReport");
    assert_eq!(report.score, 0);
    assert_eq!(report.severity, RiskSeverity::Safe);
}

#[test]
fn stdin_rejects_malformed_json_with_structured_error() {
    let output = run_stdin(b"{ this is not valid JSON");

    assert!(!output.status.success());
    assert!(output.stdout.is_empty());
    assert_clean_error_body(&output.stderr, "invalid_json");
}

#[test]
fn stdin_rejects_oversized_input_before_parsing() {
    let oversized = vec![b' '; MAX_INPUT_BYTES + 1];
    let output = run_stdin(&oversized);

    assert!(!output.status.success());
    assert!(output.stdout.is_empty());
    assert_clean_error_body(&output.stderr, "payload_too_large");

    let envelope: Value = serde_json::from_slice(&output.stderr).expect("error output must be JSON");
    let message = envelope
        .pointer("/error/message")
        .and_then(Value::as_str)
        .expect("error.message must be a string");
    assert!(message.contains("1048576"));
}

#[test]
fn health_flag_prints_json_health_payload() {
    let output = Command::new(ENGINE_BIN)
        .arg("--health")
        .output()
        .expect("run engine --health");

    assert!(output.status.success());
    assert!(output.stderr.is_empty());

    let payload: Value = serde_json::from_slice(&output.stdout).expect("health output must be JSON");
    assert_eq!(payload["service"], "solguard-engine");
    assert_eq!(payload["version"], env!("CARGO_PKG_VERSION"));
    assert_eq!(payload["status"], "ok");
}

#[test]
fn unknown_arguments_return_structured_error() {
    let output = Command::new(ENGINE_BIN)
        .arg("--unknown-flag")
        .output()
        .expect("run engine with unknown flag");

    assert_eq!(output.status.code(), Some(2));
    assert!(output.stdout.is_empty());
    assert_clean_error_body(&output.stderr, "invalid_arguments");
}

#[test]
fn http_server_exposes_health_and_evaluate_routes() {
    let (_guard, addr) = spawn_server();

    let (status, body) = http_exchange(
        &addr,
        b"GET /health HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n",
    );
    assert_eq!(status, 200);
    let health: Value = serde_json::from_slice(&body).expect("health response must be JSON");
    assert_eq!(health["service"], "solguard-engine");
    assert_eq!(health["status"], "ok");

    let payload = serde_json::to_vec(&drain_request()).expect("serialize drain request");
    let (status, body) = http_exchange(&addr, &post_request("/evaluate", &payload));
    assert_eq!(status, 200);
    let report: RiskReport =
        serde_json::from_slice(&body).expect("evaluate response must be a RiskReport");
    assert_eq!(report.score, 70);
    assert_eq!(report.severity, RiskSeverity::CriticalBlock);
    assert_eq!(report.findings[0].rule_id, "FULL_SOL_DRAIN");

    let (status, body) = http_exchange(
        &addr,
        b"GET /missing HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n",
    );
    assert_eq!(status, 404);
    assert_clean_error_body(&body, "not_found");

    let (status, body) = http_exchange(
        &addr,
        b"GET /evaluate HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n",
    );
    assert_eq!(status, 405);
    assert_clean_error_body(&body, "method_not_allowed");
}

#[test]
fn http_server_rejects_oversized_content_length_without_reading_body() {
    let (_guard, addr) = spawn_server();
    let declared_length = MAX_INPUT_BYTES + 1;
    let request = format!(
        "POST /evaluate HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: {declared_length}\r\nConnection: close\r\n\r\n"
    );

    let (status, body) = http_exchange(&addr, request.as_bytes());

    assert_eq!(status, 413);
    assert_clean_error_body(&body, "payload_too_large");
}

#[test]
fn http_server_rejects_malformed_json_with_structured_error() {
    let (_guard, addr) = spawn_server();
    let request = post_request("/evaluate", b"{\"snapshot\":");

    let (status, body) = http_exchange(&addr, &request);

    assert_eq!(status, 400);
    assert_clean_error_body(&body, "invalid_json");
}

fn legacy_empty_transaction_base64() -> String {
    let mut bytes = vec![1u8];
    bytes.extend_from_slice(&[0u8; 64]);
    bytes.extend_from_slice(&[1, 0, 0]);
    bytes.push(1);
    bytes.extend_from_slice(&[0u8; 32]);
    bytes.extend_from_slice(&[0u8; 32]);
    bytes.push(0);
    STANDARD.encode(bytes)
}

#[test]
fn http_server_decodes_base64_transaction_for_evaluation() {
    let (_guard, addr) = spawn_server();
    let request_body = serde_json::json!({
        "tx_base64": legacy_empty_transaction_base64(),
        "allowlist": [],
    });
    let payload = serde_json::to_vec(&request_body).expect("serialize decode-evaluate request");

    let (status, body) = http_exchange(&addr, &post_request("/decode-evaluate", &payload));

    assert_eq!(status, 200);
    let report: RiskReport =
        serde_json::from_slice(&body).expect("decode-evaluate response must be a RiskReport");
    assert_eq!(report.score, 0);
    assert_eq!(report.severity, RiskSeverity::Safe);
    assert!(report.findings.is_empty());
}

#[test]
fn http_server_decode_evaluate_rejects_bad_requests_with_structured_errors() {
    let (_guard, addr) = spawn_server();

    let payload = serde_json::to_vec(&serde_json::json!({
        "tx_base64": "not valid base64 %%%",
        "allowlist": [],
    }))
    .expect("serialize invalid decode-evaluate request");
    let (status, body) = http_exchange(&addr, &post_request("/decode-evaluate", &payload));
    assert_eq!(status, 400);
    assert_clean_error_body(&body, "invalid_base64");

    let (status, body) = http_exchange(
        &addr,
        b"GET /decode-evaluate HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n",
    );
    assert_eq!(status, 405);
    assert_clean_error_body(&body, "method_not_allowed");

    let declared_length = MAX_INPUT_BYTES + 1;
    let request = format!(
        "POST /decode-evaluate HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: {declared_length}\r\nConnection: close\r\n\r\n"
    );
    let (status, body) = http_exchange(&addr, request.as_bytes());
    assert_eq!(status, 413);
    assert_clean_error_body(&body, "payload_too_large");
}

#[test]
fn http_server_requires_engine_token_on_post_routes_when_configured() {
    const ENGINE_TOKEN: &str = "engine-shared-token-for-tests";
    let (_guard, addr) = spawn_server_with_token(Some(ENGINE_TOKEN));

    let (status, body) = http_exchange(
        &addr,
        b"GET /health HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n",
    );
    assert_eq!(status, 200);
    let health: Value = serde_json::from_slice(&body).expect("health response must be JSON");
    assert_eq!(health["status"], "ok");

    let evaluate_payload = serde_json::to_vec(&drain_request()).expect("serialize evaluate request");
    let decode_payload = serde_json::to_vec(&serde_json::json!({
        "tx_base64": legacy_empty_transaction_base64(),
        "allowlist": [],
    }))
    .expect("serialize decode-evaluate request");

    let routes: [(&str, &[u8]); 2] = [
        ("/evaluate", evaluate_payload.as_slice()),
        ("/decode-evaluate", decode_payload.as_slice()),
    ];

    for (path, payload) in routes {
        for presented in [None, Some("wrong-engine-token")] {
            let (status, body) = http_exchange(&addr, &post_request_with_token(path, payload, presented));
            assert_eq!(status, 401, "{path} must reject a missing or invalid token");
            assert_eq!(
                body,
                br#"{"error":{"code":"unauthorized","message":"Missing or invalid engine token."}}"#.to_vec()
            );
            let text = String::from_utf8_lossy(&body);
            assert!(!text.contains(ENGINE_TOKEN));
            if let Some(token) = presented {
                assert!(!text.contains(token));
            }
        }

        let (status, body) =
            http_exchange(&addr, &post_request_with_token(path, payload, Some(ENGINE_TOKEN)));
        assert_eq!(status, 200, "{path} must accept the configured token");
        let report: RiskReport =
            serde_json::from_slice(&body).expect("response must be a RiskReport");
        assert_eq!(report.score, if path == "/evaluate" { 70 } else { 0 });
    }
}

#[test]
fn http_server_auth_is_disabled_when_engine_token_is_empty() {
    let (_guard, addr) = spawn_server_with_token(Some(""));
    let payload = serde_json::to_vec(&drain_request()).expect("serialize evaluate request");

    let (status, body) = http_exchange(&addr, &post_request("/evaluate", &payload));
    assert_eq!(status, 200);
    let report: RiskReport = serde_json::from_slice(&body).expect("response must be a RiskReport");
    assert_eq!(report.score, 70);
}

#[test]
fn risk_report_json_includes_optional_telemetry_and_accepts_legacy_shape() {
    let request = clean_request();
    let report = evaluate_request(&request);
    let telemetry = report.telemetry.as_ref().expect("telemetry is populated");
    assert_eq!(telemetry.pre_sol_lamports, 1_000_000_000);
    assert_eq!(telemetry.post_sol_lamports, 999_999_000);
    assert_eq!(telemetry.sol_delta_lamports, -1_000);
    assert_eq!(telemetry.cpi_programs, vec![VERIFIED.to_owned()]);
    assert_eq!(telemetry.instruction_count, 5);

    let encoded = serde_json::to_value(&report).expect("serialize report");
    assert_eq!(encoded["score"], 0);
    assert_eq!(encoded["telemetry"]["pre_sol_lamports"], 1_000_000_000_u64);
    assert_eq!(encoded["telemetry"]["post_sol_lamports"], 999_999_000_u64);
    assert_eq!(encoded["telemetry"]["sol_delta_lamports"], -1_000);
    assert_eq!(encoded["telemetry"]["cpi_programs"][0], VERIFIED);
    assert_eq!(encoded["telemetry"]["instruction_count"], 5);

    let legacy: RiskReport = serde_json::from_str(
        r#"{"score":0,"severity":"Safe","findings":[]}"#,
    )
    .expect("legacy report without telemetry must deserialize");
    assert!(legacy.telemetry.is_none());
    let legacy_encoded = serde_json::to_value(&legacy).expect("serialize legacy report");
    assert!(
        legacy_encoded.get("telemetry").is_none(),
        "absent telemetry must be omitted from JSON"
    );
}

#[test]
fn risk_report_json_serializes_token_balance_diffs_and_omits_when_empty() {
    let mint = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    let diffs = vec![
        TokenBalanceDiff {
            mint: mint.to_owned(),
            pre_amount: 1_000_000,
            post_amount: 250_000,
            delta: -750_000,
        },
        TokenBalanceDiff {
            mint: "MintPositive1111111111111111111111111111111".to_owned(),
            pre_amount: 0,
            post_amount: 5_000_000_000_000_000_000,
            delta: 5_000_000_000_000_000_000,
        },
    ];

    let mut request = clean_request();
    request.snapshot.token_balance_diffs = diffs.clone();
    let report = evaluate_request(&request);
    let telemetry = report.telemetry.as_ref().expect("telemetry is populated");
    assert_eq!(telemetry.token_balance_diffs, diffs);

    let encoded = serde_json::to_value(&report).expect("serialize report");
    assert_eq!(encoded["telemetry"]["token_balance_diffs"][0]["mint"], mint);
    assert_eq!(
        encoded["telemetry"]["token_balance_diffs"][0]["pre_amount"],
        1_000_000_u64
    );
    assert_eq!(
        encoded["telemetry"]["token_balance_diffs"][0]["post_amount"],
        250_000_u64
    );
    assert_eq!(
        encoded["telemetry"]["token_balance_diffs"][0]["delta"],
        "-750000"
    );
    assert_eq!(
        encoded["telemetry"]["token_balance_diffs"][1]["delta"],
        "5000000000000000000"
    );

    let decoded: RiskTelemetry = serde_json::from_value(encoded["telemetry"].clone())
        .expect("telemetry with token_balance_diffs must round-trip");
    assert_eq!(decoded.token_balance_diffs, diffs);

    // Numeric deltas are accepted on input for forward/backward tolerance.
    let numeric: TokenBalanceDiff = serde_json::from_str(
        r#"{"mint":"MintNumeric11111111111111111111111111111111","pre_amount":10,"post_amount":4,"delta":-6}"#,
    )
    .expect("numeric delta must deserialize");
    assert_eq!(numeric.delta, -6);

    // Empty token_balance_diffs is omitted so older report shapes stay intact.
    let empty_report = evaluate_request(&clean_request());
    let empty_encoded = serde_json::to_value(&empty_report).expect("serialize report");
    assert!(
        empty_encoded["telemetry"].get("token_balance_diffs").is_none(),
        "empty token_balance_diffs must be omitted from JSON"
    );

    // Legacy telemetry JSON without token_balance_diffs remains valid.
    let legacy_telemetry: RiskTelemetry = serde_json::from_str(
        r#"{"pre_sol_lamports":0,"post_sol_lamports":0,"sol_delta_lamports":0,"cpi_programs":[],"instruction_count":0}"#,
    )
    .expect("legacy telemetry without token_balance_diffs must deserialize");
    assert!(legacy_telemetry.token_balance_diffs.is_empty());
}
