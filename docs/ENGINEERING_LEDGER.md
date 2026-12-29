# EOS v1.0 Engineering Ledger — SolGuard

- Initialized: 2026-12-29
- Repository: SolGuard(Web3)
- Default branch: `main`

This ledger records milestone decisions, status, and verification evidence under EOS v1.0. A milestone is marked **Complete** only after its local checks pass and the working tree is clean; hosted CI evidence is added once a remote exists.

## Milestone status

| Milestone | Scope | Status |
| --- | --- | --- |
| SG-M001.0 | Workspace Discovery & Baseline Investigation | Approved |
| SG-M001.1 | Monorepo Scaffold, Git Init & Baseline CI | Complete |
| SG-M002.1 | Rust Risk-Scoring Engine Core | Complete (merged to `main`) |
| SG-M002.2 | Engine JSON API & Local Evaluation Server | Complete |

## SG-M001.0 — Workspace Discovery & Baseline Investigation

**Status:** Approved

**Scope:** Read-only inspection of the starting workspace and local toolchain.

**Findings recorded at discovery:**

- Workspace `C:\Users\pc\OneDrive\Desktop\SolGuard(Web3)` was empty (0 items including hidden files) and was not a Git repository.
- No `.env`, config, or README files existed.
- Verified toolchain: `rustc 1.99.0`, `cargo 1.99.0`, `go1.27.0 windows/amd64`, `node v24.11.0`, `npm 11.6.1`, `pnpm 12.18.0`, `Docker 29.9.3`, `git 2.52.0.windows.1`.
- Solana CLI was not found on `PATH`, at its standard install path, or elsewhere; Anchor CLI was also not found.

**Decision:** Baseline accepted by the Principal Architect; implementation authorized for SG-M001.1.

**Evidence mode:** Read-only investigation; no files or toolchains were changed.

## SG-M001.1 — Monorepo Scaffold, Git Init & Baseline CI

**Status:** Complete

**Delivered:**

- Git repository initialized with default branch `main`.
- Monorepo workspace with `engine/`, `gateway/`, `sdk/`, and `web/` scaffolds.
- Root `.gitignore`, `.env.example`, `package.json`, `pnpm-workspace.yaml`, and `pnpm-lock.yaml`.
- `README.md` and this ledger.
- `.github/workflows/ci.yml` with `engine`, `gateway`, `sdk`, and `web` jobs.
- One initial commit: `chore: scaffold SolGuard monorepo baseline (SG-M001.1)`.

**Local verification evidence:**

| Check | Working directory | Command | Result |
| --- | --- | --- | --- |
| Engine unit test | `engine/` | `cargo test` | Pass — 1 test |
| Gateway health test | `gateway/` | `go test -v ./...` | Pass — 1 test |
| SDK typecheck | `sdk/` | `pnpm exec tsc --noEmit` | Pass |
| Web production build | `web/` | `pnpm build` | Pass |
| Web typecheck | `web/` | `pnpm typecheck` | Pass |
| Git cleanliness | repository root | `git status` | Clean after commit |

**Security evidence:**

- `.env`, `.env.local`, and other `.env.*` files are ignored; only the empty `.env.example` is tracked.
- `git ls-files` contains no `.env` file, secret, or build artifact.
- No remote was added and no `git push` was performed.

**Explicitly deferred to SG-M001.2 and later:**

- Remote repository creation, first push, and hosted CI execution evidence.
- Solana toolchain decision (`litesvm`, Anchor IDL strategy) — Solana CLI/Anchor CLI were not installed in this milestone.
- Simulation engine, risk scoring, gateway integration, SDK client methods, and persistence/payment features.

## SG-M002.1 — Rust Risk-Scoring Engine Core

**Status:** Complete (merged to `main`)

**Branch:** `feat/sg-m002-1-rust-risk-engine` (created from `main` at `0047427498563ee4df9632022f8ae296dc98838b`; fast-forward merged into `main` at `8b1ef7c834dedc7e861ade59f99f2dd7246c26ec` on 2026-12-29 and pushed to `origin` at `https://github.com/mahitss/SolGuard-Web3-`)

**Scope:** Pure deterministic risk model and five threat rules inside `engine/`, with comprehensive unit and adversarial tests. `gateway/`, `sdk/`, and `web/` were not modified.

**Delivered:**

- `engine/src/types.rs`: `SimulationSnapshot`, `InstructionSummary`, `CpiCall`, `ClosedAccount`, `AuthorityType`, `RiskSeverity`, `RiskFinding`, and `RiskReport`.
- `engine/src/rules.rs`: `evaluate_risk` implementing all five rules with fixed evaluation order and deterministic reasons.
- `engine/src/lib.rs`: clean public re-exports; the existing `health()`/`ENGINE_VERSION` API remains intact.
- `engine/tests/risk_engine.rs`: 27 integration tests covering clean inputs, each rule's positive and negative cases, scoring caps, deduplication, and malformed/boundary inputs.
- `engine/src/types.rs` unit test: severity band boundaries across the full score range.
- No new crate dependencies were added (no `serde`, no Solana crates); all balance math is integer-only.

**Rule thresholds and scoring:**

| Rule ID | Impact | Trigger |
| --- | --- | --- |
| `SET_AUTHORITY_UNAUTHORIZED` | +80 | `SetAuthority` transferring mint, freeze, or account-owner authority to an address that is neither the signer nor allowlisted |
| `UNLIMITED_TOKEN_APPROVE` | +65 | `Approve` or `ApproveChecked` with `delegate_amount >= u64::MAX / 2` (`9223372036854775807`) to a spender that is neither the signer nor allowlisted |
| `FULL_SOL_DRAIN` | +70 | `pre_sol_lamports > 0`, `post < pre`, exact integer test `drop * 100 > pre * 90` (strictly more than 90%), and no incoming asset swap |
| `UNKNOWN_PROGRAM_CPI` | +35 | Any nested CPI whose program ID is absent from the allowlist |
| `CLOSE_ACCOUNT_SWEEP` | +40 | At least two token accounts closed in total and at least one routes rent to a destination other than the signer |

- Scores accumulate with `saturating_add` and are capped at `100` before severity mapping (`0–24` Safe, `25–64` Caution, `65–100` CriticalBlock).
- **Deduplication:** each rule contributes at most one finding per evaluation, in the fixed order above. Repeated matches for a rule are collapsed into that finding's reason as unique evidence and the impact is applied once (for example, two unlimited approvals add `65`, not `130`).
- **Overflow and malformed input:** SOL balances and rent totals use `u128`; there is no floating-point math. Missing optional decoded fields are skipped without panicking, and zero pre-balances and post-balance increases are handled safely.
- Incomplete decoded instructions with absent required fields are skipped rather than guessed; concrete decoding will populate these fields in SG-M002.2.

**Local verification evidence:**

| Check | Working directory | Command | Result |
| --- | --- | --- | --- |
| Risk engine tests | `engine/` | `cargo test --all-targets` | Pass — 29 tests total (2 library unit tests + 27 integration tests), 0 failed |
| All-target compilation check | `engine/` | `cargo check --all-targets` | Pass |
| Scope check | repository root | `git diff --stat main...HEAD` | Only `engine/` and this ledger changed |
| Git cleanliness | repository root | `git status` | Clean after milestone commit |

**Remaining limitations / deferred to SG-M002.2:**

- No raw base64 or versioned transaction decoding yet; the engine evaluates pre-decoded `SimulationSnapshot` values only.
- No `litesvm`, Solana SDK, Anchor IDL, RPC, or live simulation integration yet; no accounts are fetched or executed.
- Instruction summaries must be populated by a future decoder; missing decoded fields cause the related rule to skip that instruction.
- No JSON serialization layer for reports yet; no `serde` dependency was added in this milestone.
- Gateway integration, SDK client methods, and web console wiring remain future work. Hosted CI for `main` passed after the remote was configured (`CI` run `52498410704`).

## SG-M002.2 — Engine JSON API & Local Evaluation Server

**Status:** Complete

**Date:** 2026-12-29

**Branch:** `feat/sg-m002-2-engine-json-api` (created from `main` at `8b1ef7c834dedc7e861ade59f99f2dd7246c26ec`; pushed to `origin` at `https://github.com/mahitss/SolGuard-Web3-`, not merged into `main`, pending approval)

**Prerequisite merge:** `feat/sg-m002-1-rust-risk-engine` was fast-forward merged into `main` (`main` moved from `0047427498563ee4df9632022f8ae296dc98838b` to `8b1ef7c834dedc7e861ade59f99f2dd7246c26ec`) before creating this feature branch.

**Scope:** JSON serialization contract, zero-framework engine binary (`--stdin`, `--health`, local HTTP server), bounded input handling, integration tests, and ledger update. `gateway/`, `sdk/`, and `web/` were not modified.

**Delivered:**

- `engine/Cargo.toml` / `engine/Cargo.lock`: added only `serde = { version = "1", features = ["derive"] }` and `serde_json = "1"` (resolved `serde 1.0.230`, `serde_json 1.0.157`). No Tokio, Axum, Actix, `litesvm`, or Solana crates.
- `engine/src/types.rs`: `Serialize` + `Deserialize` derives on `SimulationSnapshot`, `InstructionSummary`, `CpiCall`, `ClosedAccount`, `AuthorityType`, `RiskSeverity`, `RiskFinding`, and `RiskReport`; added `EvaluateRequest { snapshot, allowlist }`. `RiskFinding.rule_id` and `title` are now `String` so reports can round-trip through JSON; rule evaluations and scores are unchanged.
- `engine/src/lib.rs`: re-exports `EvaluateRequest`; `EngineHealth` derives `Serialize`. Existing `health()`/`ENGINE_VERSION` API is intact.
- `engine/src/rules.rs`: finding construction adapted to owned `String` fields; thresholds and scoring behavior unchanged.
- `engine/src/main.rs`: zero-framework binary supporting `--stdin`, `--health`, `--serve [ADDR]` (default `127.0.0.1:8080`; no arguments also starts the server), and `--help`. HTTP routes are `GET /health` and `POST /evaluate`.
- `engine/tests/json_api.rs`: 11 integration tests covering clean and multi-rule JSON round-trips, stdin drain evaluation, exact-limit acceptance, malformed JSON, oversized CLI and HTTP input, health, argument errors, and HTTP routing.
- `engine/tests/risk_engine.rs`: one line updated for `rule_id: String`; all 27 original rule tests remain.

**JSON contract:**

- Field names use Rust `snake_case` names exactly as declared on the DTOs. Enum values use variant names: `MintTokens`, `FreezeAccount`, `AccountOwner`; `Safe`, `Caution`, `CriticalBlock`.
- `EvaluateRequest`: `{ "snapshot": SimulationSnapshot, "allowlist": [String] }`.
- Success output: `RiskReport`: `{ "score": u8, "severity": RiskSeverity, "findings": [{ "rule_id": String, "title": String, "score_impact": u8, "reason": String }] }`.
- Error output on stderr (CLI) or as the HTTP response body: `{ "error": { "code": String, "message": String } }` with no stack traces or internal file paths. Key codes: `invalid_json`, `payload_too_large`, `invalid_arguments`, `length_required`, `invalid_request`, `not_found`, `method_not_allowed`, `request_headers_too_large`, `http_version_not_supported`, `bind_failed`, `io_error`, `internal_error`.

**CLI and HTTP security controls:**

- Hard input cap of `1,048,576` bytes (1 MiB) enforced before JSON parsing for both `--stdin` and `POST /evaluate`.
- `--stdin` reads at most `1 MiB + 1` bytes to detect overflow without unbounded allocation. HTTP rejects a declared `Content-Length > 1 MiB` with `413` before reading the body, and never allocates a body beyond the cap.
- HTTP request lines/headers are capped at 16 KiB total and 100 headers; connection read/write timeout is 5 seconds; server binds loopback by default and handles one request per connection with `Connection: close`.
- Exit codes: `0` success, `1` malformed/oversized input, I/O, encoding, or bind failure, `2` invalid CLI arguments.
- `engine/src` contains no `unsafe`, `unwrap`, `expect`, `panic!`, `unreachable!`, `todo!`, or `unimplemented!` tokens.

**Local verification evidence:**

| Check | Working directory | Command | Result |
| --- | --- | --- | --- |
| Full engine tests | `engine/` | `cargo test --all-targets` | Pass — 40 tests total (2 library unit tests, 27 risk-engine integration tests, 11 JSON/CLI/HTTP integration tests; binary harness 0 tests), 0 failed |
| All-target compilation check | `engine/` | `cargo check --all-targets` | Pass |
| Locked CI-equivalent engine test | `engine/` | `cargo test --locked --all-targets` | Pass |
| Scope check | repository root | `git diff --stat main...HEAD` | Only `engine/` and this ledger changed |
| Git cleanliness | repository root | `git status` | Clean after milestone commit |
| Hosted CI (feature code commit `3b7003a`) | GitHub Actions | `gh workflow run ci.yml --ref feat/sg-m002-2-engine-json-api` | Pass — run `52498589071`: Engine (Rust), Gateway (Go), SDK (TypeScript), and Web (Next.js) all green |
| Hosted CI (`main`) | GitHub Actions | push of `main` at `8b1ef7c` | Pass — run `52498410704` all jobs green |

**Remaining limitations / deferred to SG-M003.1:**

- Go gateway integration is not implemented yet; SG-M003.1 must add the gateway client for `POST /evaluate` (or process-level `--stdin`) against this contract.
- No raw base64/versioned transaction decoding, `litesvm`, Anchor IDL handling, RPC calls, or live token-account diff extraction yet; `EvaluateRequest.snapshot` must be pre-decoded.
- No generated OpenAPI/JSON Schema artifact or shared DTO codegen yet; the Rust DTOs and `engine/tests/json_api.rs` are the contract source.
- The local HTTP server is a loopback development boundary: no TLS, auth, rate limiting, chunked transfer encoding, keep-alive, or graceful shutdown. Requests require `Content-Length`; it is not intended for direct public exposure.
- SG-M002.2 remains unmerged on its feature branch pending approval. Its code commit `3b7003a` passed hosted CI (`CI` run `52498589071`); later ledger-only commits are documentation updates.

## Update protocol

1. Record each milestone with its scope, status, and date.
2. Attach raw verification evidence or the exact reproducible command plus result.
3. Record security checks for any milestone that touches configuration or credentials.
4. Do not mark a milestone Complete while the working tree is dirty or a required check fails.
