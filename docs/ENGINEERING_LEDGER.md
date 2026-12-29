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
| SG-M002.2 | Engine JSON API & Local Evaluation Server | Complete (merged to `main`) |
| SG-M003.1 | Go API Gateway Core & Engine Client | Complete (merged to `main`) |
| SG-M003.2 | TypeScript SDK & Next.js Console Integration | Complete |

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

**Status:** Complete (merged to `main`)

**Date:** 2026-12-29

**Branch:** `feat/sg-m002-2-engine-json-api` (created from `main` at `8b1ef7c834dedc7e861ade59f99f2dd7246c26ec`; pushed to `origin` at `https://github.com/mahitss/SolGuard-Web3-`; fast-forward merged into `main` at `4abb3c2051632f8409da308805515ce2e0d4e469` on 2026-12-29 as the SG-M003.1 prerequisite)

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
- SG-M002.2 was approved, fast-forward merged into `main` at `4abb3c2`, and then used as the base for `feat/sg-m003-1-gateway-core`. Its code commit `3b7003a` passed hosted CI (`CI` run `52498589071`); the subsequent ledger-only commit `4abb3c2` was not separately dispatched.

## SG-M003.1 — Go API Gateway Core & Engine Client

**Status:** Complete (merged to `main`)

**Date:** 2026-12-29

**Branch:** `feat/sg-m003-1-gateway-core` (created from `main` at `4abb3c2051632f8409da308805515ce2e0d4e469`; commit `69625a1ed62e6621db4dcdfd5a53a43bd8a95b33`; approved and fast-forward merged into `main` on 2026-12-29 as the SG-M003.2 prerequisite; not pushed)

**Prerequisite merge:** `feat/sg-m002-2-engine-json-api` was fast-forward merged into `main` (`main` moved from `8b1ef7c834dedc7e861ade59f99f2dd7246c26ec` to `4abb3c2051632f8409da308805515ce2e0d4e469`) before creating this feature branch.

**Scope:** Go standard-library-only API gateway inside `gateway/` with a bounded Rust engine HTTP client, per-IP sliding-window rate limiter, `POST /v1/simulate`, hardened health handling, CORS configuration, server timeouts, and tests. `engine/`, `sdk/`, and `web/` were not modified; `gateway/go.mod` gained no dependencies.

**Delivered:**

- `gateway/internal/engine/client.go`: `engine.Client` with `ENGINE_URL` (default `http://127.0.0.1:8080`) and `ENGINE_TIMEOUT` (default `5s`, Go duration, configurable via `engine.New`), explicit `http.Client.Timeout`, context propagation, redirects disabled, `POST /evaluate` with `Content-Type: application/json`, and `Health(ctx)` calling `GET /health`. Responses are read through a `1 MiB + 1` byte `io.LimitReader` cap and must be non-empty valid JSON. Transport errors map to sentinel errors (`ErrUnavailable`, `ErrTimeout`, `ErrResponseTooLarge`, `ErrInvalidResponse`) without exposing raw transport text.
- `gateway/internal/ratelimit/limiter.go`: thread-safe in-memory sliding-window limiter using `sync.Mutex`, per-key timestamp slices, `Decision{Allowed, Remaining, RetryAfter}`, defaults `60` requests per `60s`, configurable limit/window, lazy pruning, and periodic stale-key sweeping.
- `gateway/main.go`: routes `GET /health`, `POST /v1/simulate`, and structured `404` fallback. Client key is the direct socket IP (`RemoteAddr` host; `X-Forwarded-For` is not trusted). Server timeouts: `ReadHeaderTimeout 5s`, `ReadTimeout 10s`, `WriteTimeout 15s`, `IdleTimeout 60s`, `MaxHeaderBytes 16 KiB`.
- `gateway/main_test.go`, `gateway/internal/engine/client_test.go`, `gateway/internal/ratelimit/limiter_test.go`: `httptest.NewServer` mock Rust engine tests for clean `Safe` and `CriticalBlock` reports, engine structured-error passthrough, 1 MiB request boundary and overflow (declared and unknown `Content-Length`), malformed JSON, wrong methods, unreachable engine (`502`), engine timeout (`504`), oversized engine response (`502`), invalid upstream response (`502`), rate limiting (`429` + `Retry-After`), CORS default/configured/preflight behavior, health liveness when engine is down, server timeouts, engine client limits/env config, and concurrent limiter access.

**Gateway configuration:**

| Env var | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8080` | Gateway listen port (`:PORT`) |
| `ENGINE_URL` | `http://127.0.0.1:8080` | Rust engine base URL (must be `http://` or `https://` with host) |
| `ENGINE_TIMEOUT` | `5s` | Engine call timeout as a positive Go duration (e.g. `5s`, `500ms`) |
| `RATE_LIMIT_REQUESTS` | `60` | Requests allowed per client key per window |
| `RATE_LIMIT_WINDOW` | `60s` | Sliding window as a positive Go duration |
| `ALLOWED_ORIGIN` | empty (CORS disabled) | Exact origin to allow; explicit `*` permits wildcard. No wildcard is emitted unless configured |

**HTTP contract and error codes:**

- `GET /health` always returns `200` JSON `{"service":"solguard-gateway","status":"ok","engine":"ok|unavailable"}`; engine unavailability does not fail gateway liveness. Non-GET returns `405` with `Allow: GET`.
- `POST /v1/simulate` validates a JSON object body of at most `1,048,576` bytes, applies the per-IP rate limit, forwards the exact payload to `POST /evaluate`, and returns the engine's exact status code and JSON body (`RiskReport` or the engine's structured JSON error) with `Content-Type: application/json` and `Cache-Control: no-store`.
- Structured gateway errors use `{"error":{"code":"...","message":"..."}}`: `400 invalid_json`, `400 invalid_request`, `404 not_found`, `405 method_not_allowed` (with `Allow`), `413 payload_too_large`, `429 rate_limited` (with `Retry-After` in integer seconds, minimum 1), `502 engine_unavailable`, `502 engine_response_too_large`, `502 engine_invalid_response`, `504 engine_timeout`.
- `OPTIONS /v1/simulate` preflight returns `204` only when CORS is configured and the `Origin` matches; otherwise it falls through to `405 method_not_allowed`.

**Security controls:**

- Request cap of `1 MiB` enforced with `http.MaxBytesReader`; declared `Content-Length > 1 MiB` is rejected with `413` before reading, and streaming/chunked bodies are capped by `MaxBytesReader`. Exactly `1 MiB` is accepted and forwarded.
- Engine response cap of `1 MiB` enforced before JSON validation; responses beyond the cap or non-JSON/empty responses become clean `502` errors. Engine transport errors and timeouts become clean `502`/`504` JSON without internal error strings, stack traces, or file paths.
- Rate limiting is checked before body parsing/engine forwarding; `429` includes `Retry-After` and does not call the engine. `sync.Mutex` protects all limiter state; no data race by construction.
- JSON validation requires a top-level JSON object (`{...}`) with valid syntax; full `EvaluateRequest` schema validation remains in the Rust engine and its `400` JSON error is forwarded verbatim.
- HTTP server has explicit read-header, read, write, and idle timeouts plus a 16 KiB header cap to mitigate slowloris connections.
- CORS headers are not emitted by default; configured origin is echoed only when the request `Origin` exactly matches, with `Vary: Origin`; wildcard only appears when `ALLOWED_ORIGIN=*` is explicitly set.
- Standard library only: `gateway/go.mod` remains `go 1.27.0` with no `require` block; no Fiber, Chi, PostgreSQL driver, or Dodo SDK.

**Local verification evidence:**

| Check | Working directory | Command | Result |
| --- | --- | --- | --- |
| Gateway tests | `gateway/` | `go test -v ./...` | Pass — 3 packages; 37 top-level tests (60 including subtests), 0 failures (`gateway`, `internal/engine`, `internal/ratelimit`) |
| Race detector attempt | `gateway/` | `go test -race -v ./...` | Unavailable — default `CGO_ENABLED=0` reports `-race requires cgo`; with `CGO_ENABLED=1`, `gcc` fails with `cannot execute 'cc1'` (incomplete C toolchain). Fell back to `go test -v ./...` per milestone rule. |
| Go static analysis | `gateway/` | `go vet ./...` | Pass — exit 0, no findings |
| Go build | `gateway/` | `go build ./...` | Pass — exit 0, no output |
| Scope check | repository root | `git diff --stat main...HEAD` | Only `gateway/` and this ledger changed |
| Git cleanliness | repository root | `git status` | Clean after milestone commit |

**Remaining limitations / deferred to SG-M003.2:**

- SDK client methods and Web Console integration are not implemented yet; callers currently use raw HTTP against the gateway, and no live browser/UI flow exists.
- Gateway validates JSON syntax/object shape only; full `EvaluateRequest` schema and all risk rules remain in the Rust engine. Contract tests use an `httptest` mock engine rather than launching the real binary.
- No raw Solana transaction decoding, `litesvm`, Anchor IDL handling, RPC calls, or live account-diff extraction; `EvaluateRequest.snapshot` must be pre-decoded.
- Rate limiter state is per-process and in-memory: it resets on restart, is not shared across replicas, and uses direct `RemoteAddr` IP (ignores `X-Forwarded-For`/proxy headers). A reverse proxy deployment would require trusted-client-IP and shared-store hardening in a later milestone.
- No authentication/API keys, TLS termination, metrics, request IDs, structured access logs, graceful shutdown, or persistence in the gateway yet; it is intended for local/trusted deployment behind a front proxy.
- No CORS credentials/cookies (`Access-Control-Allow-Credentials` is not set) and only a single exact `ALLOWED_ORIGIN` value is supported (or explicit `*`).
- Race detector evidence is not available locally because the CGO C compiler is incomplete; mutex-protected concurrent limiter behavior is covered by a concurrency test run without `-race`. Hosted CI currently runs `go test -v ./...` without `-race`.
- SG-M003.1 was approved and fast-forward merged into `main` at `69625a1ed62e6621db4dcdfd5a53a43bd8a95b33` before SG-M003.2 began; it has not been pushed to `origin`.

## SG-M003.2 — TypeScript SDK & Next.js Console Integration

**Status:** Complete

**Date:** 2026-12-29

**Branch:** `feat/sg-m003-2-sdk-web-console` (created from `main` at `69625a1ed62e6621db4dcdfd5a53a43bd8a95b33`; not merged into `main` and not pushed, per gated milestone instruction)

**Prerequisite merge:** `feat/sg-m003-1-gateway-core` was fast-forward merged into `main` (`main` moved from `4abb3c2051632f8409da308805515ce2e0d4e469` to `69625a1ed62e6621db4dcdfd5a53a43bd8a95b33`) before creating this feature branch.

**Scope:** Typed `@solguard/sdk` HTTP client and live Next.js developer console inside `sdk/` and `web/`, plus this ledger. `engine/` and `gateway/` were not modified; `gateway/go.mod`, root `package.json`, `pnpm-lock.yaml`, and `.github/workflows/ci.yml` were not modified. No component libraries, state frameworks, or other heavy dependencies were added.

**Integration approach:** `web/tsconfig.json` maps `@solguard/sdk` directly to `../sdk/src/index.ts` so Next.js/Turbopack and `tsc --noEmit` compile the workspace SDK source without a new package dependency or lockfile change, and without requiring a prebuilt `sdk/dist` in CI. SDK source uses explicit `.ts` relative imports with `rewriteRelativeImportExtensions: true` (and `allowImportingTsExtensions: true` for typecheck/bundler resolution); `tsc -p sdk/tsconfig.json` rewrites emitted JavaScript imports to `.js` for Node ESM tests.

**Delivered — SDK (`sdk/`):**

- `sdk/src/types.ts`: contract types mirroring Rust/Go wire DTOs — `AuthorityType` (`MintTokens | FreezeAccount | AccountOwner`), `RiskSeverity` (`Safe | Caution | CriticalBlock`), `InstructionSummary`, `CpiCall`, `ClosedAccount`, `SimulationSnapshot`, `EvaluateRequest`, `RiskFinding`, `RiskReport`, `GatewayErrorDetail`, `GatewayErrorResponse`, and `HealthResponse`.
- `sdk/src/client.ts`: `SolGuardClient` with `baseUrl` (explicit arg, then `NEXT_PUBLIC_GATEWAY_URL`, then `DEFAULT_GATEWAY_URL = "http://127.0.0.1:8080"`), `timeoutMs` (default `10000`, using `AbortController` and clearing the timer in `finally`), `health()` (`GET /health`), and `simulate(request: EvaluateRequest)` (`POST /v1/simulate` with `Content-Type: application/json`). Both methods validate response JSON shapes (`RiskReport` / health envelope) and throw `SolGuardApiError` with `status`, `code`, and `message`.
- Error mapping: structured gateway errors preserve the gateway `status`, `error.code`, and `error.message` (e.g. `429 rate_limited`, `502 engine_unavailable`, `400 invalid_json`); JSON error bodies without the envelope become `http_error`; non-JSON/invalid/empty success bodies become `invalid_response`; timeouts become `status: 0, code: "timeout"`; transport failures become `status: 0, code: "network_error"`; caller aborts become `code: "aborted"`. Failures are never swallowed and no mock data is returned.
- `baseUrl` validation rejects non-`http(s)` schemes, missing hostnames, embedded credentials, and query strings/fragments; invalid `timeoutMs` throws `invalid_timeout`. Trailing slashes are normalized. No secrets are read from or placed in `NEXT_PUBLIC_*` variables.
- `sdk/src/index.ts`: clean exports of `SolGuardClient`, `SolGuardApiError`, `DEFAULT_GATEWAY_URL`, `DEFAULT_TIMEOUT_MS`, `SDK_VERSION`, `SolGuardClientOptions`, and all contract types.
- `sdk/test/client.test.mjs`: Node built-in `node:test` suite mocking `fetch`; covers `simulate()` happy path, `health()`, 429 rate limit, 502 engine error, invalid JSON success body, invalid `RiskReport` shape, timeout cancellation via `AbortController`, transport failure, non-JSON gateway error, JSON error without envelope, base URL/timeout validation, `NEXT_PUBLIC_GATEWAY_URL` precedence, and default URL fallback.
- `sdk/package.json`: description updated; `test` script runs `pnpm run build && node --test test/client.test.mjs`. `sdk/tsconfig.json`: adds `DOM` lib, `allowImportingTsExtensions`, and `rewriteRelativeImportExtensions`.

**Delivered — Web Console (`web/`):**

- `web/app/page.tsx`: server page rendering the sticky status bar and client console workspace. `web/app/layout.tsx` metadata updated; `web/app/icon.svg` adds the app icon; `web/app/globals.css` keeps the dark slate theme, tab sizing, and scrollbar colors.
- `web/components/StatusBar.tsx`: calls real `GET /health` through `SolGuardClient.health()` on mount, every 15 seconds, and on demand; shows `Gateway` and `Engine` badges with `ok`, `unavailable`, or `offline` states, the resolved gateway endpoint, and a `Refresh` control. Stale async results are ignored via a request sequence guard; cleanup clears the interval and invalidates in-flight checks.
- `web/components/Console.tsx`: owns request text, validation, loading, `RiskReport`, error, and completion time; calls `POST /v1/simulate` only through `client.simulate(...)`. Reports and errors are cleared before each submission; a failed run never shows a stale or fabricated report.
- `web/components/Playground.tsx`: editable monospace JSON textarea, live byte counter against the 1 MiB gateway limit, client-side JSON syntax/object validation before submit, `Format` action, `Run simulation` button disabled while invalid or loading with spinner/loading text, `Ctrl/Cmd+Enter` submit, and preset selector.
- `web/components/RiskReportPanel.tsx`: explicit empty state before first run, loading state with no placeholder results, red error banner showing status code (or `0 · no HTTP response`), `error.code`, `error.message`, and a status-specific hint, plus report view with score `0–100`, score bar, severity badge (`Safe`, `Caution`, `CriticalBlock`), finding count, and findings list showing `rule_id`, `title`, `+score_impact`, and `reason`.
- `web/components/SeverityBadge.tsx` and `web/components/Spinner.tsx`: shared severity styling (emerald/amber/red) and accessible spinner.
- `web/lib/samples.ts`: three quick-load input templates (not results): **Benign Transfer** (0/Safe), **Full SOL Drain** (70/CriticalBlock, `FULL_SOL_DRAIN +70`), and **Unauthorized SetAuthority + Unlimited Approve** (100/CriticalBlock, `SET_AUTHORITY_UNAUTHORIZED +80` and `UNLIMITED_TOKEN_APPROVE +65`). The unlimited approval uses `10000000000000000000`, which stays within `u64`, exceeds the engine's `u64::MAX / 2` threshold, and round-trips through JSON numbers.
- `web/lib/gateway.ts`: lazily creates a single browser client with `timeoutMs: 8000` and optional `NEXT_PUBLIC_GATEWAY_URL`, converts `SolGuardApiError` and unexpected errors into a plain error shape for display, and surfaces invalid configuration as an error.
- `web/lib/validate.ts`: client-side guard for empty bodies, bodies over 1 MiB, malformed JSON, and non-object JSON; full `EvaluateRequest` schema validation stays with the Rust engine so its structured `400` errors are preserved.
- UI uses high-contrast slate surfaces with emerald/amber/red semantic accents (no purple gradients, no dark-pattern or fake data), responsive mobile-first layout, and no `dangerouslySetInnerHTML`; all gateway/engine strings render as escaped React text.

**Web configuration:**

| Variable | Default | Meaning |
| --- | --- | --- |
| `NEXT_PUBLIC_GATEWAY_URL` | `http://127.0.0.1:8080` | Public Go gateway base URL baked into the browser bundle at build time; must be an `http(s)` URL with host |
| SDK client timeout | `8000 ms` | Browser client request timeout (`GATEWAY_TIMEOUT_MS` in `web/lib/gateway.ts`) |
| Gateway `ALLOWED_ORIGIN` | unset (CORS off) | To call the gateway from the browser, set the exact console origin (for example `http://localhost:3000` or `http://127.0.0.1:3000`) when starting `gateway/`; without it the console safely shows `offline`/a network error instead of faking results |

**Security controls:**

- No `dangerouslySetInnerHTML`, `innerHTML`, or raw HTML injection; all gateway and engine error strings are rendered as React text.
- Gateway `baseUrl` is validated to `http:`/`https:`, rejects embedded credentials and query/fragment components, and rejects malformed `NEXT_PUBLIC_GATEWAY_URL` with a visible configuration error.
- Only public configuration belongs in `NEXT_PUBLIC_GATEWAY_URL`; no secrets, API keys, or tokens are exposed to the browser bundle.
- The console never falls back to fake, cached, or example reports when the gateway is down; it clears stale reports on failure/loading and shows the explicit error banner.
- Client-side validation blocks empty, oversized, malformed, and non-object payloads before submission; the gateway and Rust engine remain the authoritative validation boundary.
- CORS remains disabled by default in the gateway; operators must explicitly allowlist the console origin.

**Verification evidence:**

| Check | Working directory | Command | Result |
| --- | --- | --- | --- |
| SDK typecheck | `sdk/` | `pnpm exec tsc --noEmit` | Pass — exit 0, no output |
| SDK unit tests | `sdk/` | `pnpm test` (runs `tsc -p tsconfig.json`, then `node --test test/client.test.mjs`) | Pass — 13 tests, 0 failures |
| Web typecheck | `web/` | `pnpm typecheck` (`tsc --noEmit`) | Pass — exit 0, no output |
| Web production build | `web/` | `pnpm build` (`next build`, Turbopack) | Pass — compiled successfully; `/` prerendered static |
| Live stack smoke test | repository root | Real `solguard-engine --serve`, gateway on `:8080`, compiled SDK with each preset | Pass — health `{service:"solguard-gateway",status:"ok",engine:"ok"}`; presets returned `0/Safe`, `70/CriticalBlock` with `FULL_SOL_DRAIN`, and `100/CriticalBlock` with `SET_AUTHORITY_UNAUTHORIZED` + `UNLIMITED_TOKEN_APPROVE` |
| Browser smoke test | Chromium via OpenCode browser | Production console on `:13000`, gateway with `ALLOWED_ORIGIN=http://127.0.0.1:13000` | Pass — live `ok/ok` badges, all three reports rendered, invalid JSON disabled submit, `{}` produced a `400 invalid_json` error banner, stopping the gateway produced `offline/offline` and a `0 network_error` banner with no stale report |
| Scope check | repository root | `git diff --name-only main...HEAD` | Only `sdk/`, `web/`, and this ledger changed |
| Git cleanliness | repository root | `git status` | Clean after milestone commit |

**Known limitations / deferred to SG-M004.1:**

- No raw Solana transaction decoding, base64 payload decoding, `litesvm` execution, Anchor IDL handling, RPC calls, or live account-diff extraction yet; the console and SDK consume pre-decoded `EvaluateRequest` snapshots.
- End-to-end integration with real RPC/simulation, authentication/API keys, TLS, shared rate-limit storage, observability, and production deployment remains deferred to SG-M004.1 and later hardening.
- JavaScript numbers cannot represent all `u64` values exactly (above `Number.MAX_SAFE_INTEGER` lamport/token amounts lose precision). The SDK mirrors the current JSON numeric contract; a future contract revision could add bigint/string amounts for exact large-value handling.
- The browser requires the gateway to allow the console origin via `ALLOWED_ORIGIN`; the console cannot bypass CORS and intentionally reports an offline/network error until configured.
- SDK unit tests are run locally via `pnpm --filter @solguard/sdk test`; the scope of this milestone excluded `.github/workflows/ci.yml` changes, so CI still runs SDK typecheck only. The web console has no component test runner (typecheck, production build, and live browser smoke checks were used).
- Gateway and engine remain local/trusted-deployment components without auth, persistence, or shared rate-limit state; browser health polling runs every 15 seconds per tab.
- SG-M003.2 remains unmerged on `feat/sg-m003-2-sdk-web-console` and was not pushed to `origin` per milestone instruction.

## Update protocol

1. Record each milestone with its scope, status, and date.
2. Attach raw verification evidence or the exact reproducible command plus result.
3. Record security checks for any milestone that touches configuration or credentials.
4. Do not mark a milestone Complete while the working tree is dirty or a required check fails.
