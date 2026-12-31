# SolGuard Changelog

All notable changes to the SolGuard project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to Semantic Versioning.

## [Unreleased]

### Added
- `gateway/internal/metrics` — zero-dependency Prometheus text exposition endpoint at `GET /metrics` (SG-M014.1)
  - Counters: `solguard_http_requests_total{route,method,status}`, `solguard_rate_limit_rejections_total{tier,status}`, `solguard_billing_webhook_outcomes_total{outcome}`, `solguard_engine_errors_total{status}`
  - Histogram: `solguard_http_request_duration_seconds{route}` with fixed buckets `0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10` seconds plus `+Inf`
  - Fixed low-cardinality route labels: `/health`, `/v1/simulate`, `/v1/decode-evaluate`, `/v1/billing/status`, `/webhooks/dodo`, `/metrics`, `other`
- Optional `METRICS_AUTH_TOKEN` protecting `GET /metrics` via `Authorization: Bearer` or `X-Metrics-Token`, compared with `crypto/subtle.ConstantTimeCompare` over SHA-256 digests (SG-M014.1)
- `scripts/smoke.ps1` — PowerShell local/live gateway smoke harness (SG-M015.1)
- `scripts/smoke.sh` — POSIX bash smoke script mirroring `scripts/smoke.ps1` exactly (SG-M015.2)
- `.github/workflows/ci.yml` `smoke` job — builds engine + gateway, runs both on localhost with ephemeral CI-only tokens, runs `scripts/smoke.sh`, asserts `GET /metrics` returns `401` without the token, tears down via `trap cleanup EXIT` (SG-M015.2)
- `render.yaml` / `docker-compose.yml` wiring for optional `SOLANA_RPC_URL`, `DATABASE_URL`, `AUTO_MIGRATE`, `PRO_RATE_LIMIT_REQUESTS`, `DODO_PAYMENTS_WEBHOOK_SECRET`, `METRICS_AUTH_TOKEN` (SG-M015.1)

### Changed
- `render.yaml` header updated to `v0.2.0-rc1`; `solguard-engine` gains optional `SOLANA_RPC_URL` (`sync: false`); `solguard-gateway` gains optional `DODO_PAYMENTS_WEBHOOK_SECRET`, `DATABASE_URL`, `AUTO_MIGRATE` (`"false"`), `PRO_RATE_LIMIT_REQUESTS` (`"300"`), `METRICS_AUTH_TOKEN` (`sync: false`)
- `docker-compose.yml` passes optional `SOLANA_RPC_URL` to engine and `PRO_RATE_LIMIT_REQUESTS`, `DATABASE_URL`, `AUTO_MIGRATE`, `DODO_PAYMENTS_WEBHOOK_SECRET`, `METRICS_AUTH_TOKEN` pass-throughs to gateway

## [v0.2.0] — 2026-12-31

### Highlights
- Decoder: legacy and versioned v0 Solana transaction decoding, Token-2022 instruction recognition and sensitive-action rule, v0 lookup-table (LUT) resolution via `getMultipleAccounts` with account-type/deactivation validation (SG-M006.2, SG-M008.1, SG-M009.1, SG-M009.2)
- RPC enrichment: `simulate_rpc` on `POST /decode-evaluate` — pre/post SOL balances, nested CPI extraction, inner-CPI, SPL token balance diffs (SG-M007.1, SG-M008.2, SG-M010.2)
- Billing: optional Dodo Payments test-mode webhook (HMAC-SHA256, idempotent in-memory events), durable PostgreSQL billing store, advisory-locked embedded migrations with `schema_migrations` ledger, authenticated entitlement status (SG-M011.1, SG-M011.2, SG-M013.1, SG-M013.2)
- Gateway: tier-aware rate limits (free default + Pro via `X-Account-ID` entitlement lookup), Pro request limit (`PRO_RATE_LIMIT_REQUESTS`), JSON access logs without keys/tokens/headers/bodies (SG-M012.1)
- Observability: zero-dependency Prometheus `/metrics` with optional `METRICS_AUTH_TOKEN`, fixed low-cardinality labels, no secrets or high-cardinality values emitted (SG-M014.1)
- SDK: `SolGuardClient.billingStatus()`, optional `simulateRpc`, typed `RiskReport` telemetry incl. `token_balance_diffs` (SG-M012.1)
- Web: Next.js console with Plans & Billing section, live plan lookup, optional `NEXT_PUBLIC_DODO_CHECKOUT_URL`, 18 Playwright E2E tests across desktop + mobile projects (SG-M009.2, SG-M011.1, SG-M012.1)
- Release hygiene: `CHANGELOG.md`, `docs/DEPLOYMENT.md`, PowerShell + POSIX smoke harnesses, 5-job GitHub Actions CI (engine, gateway, SDK, web, smoke) (SG-M015.1, SG-M015.2)
- Hosted free-tier deployment: engine + gateway on Render, PostgreSQL on Neon, console on Vercel, with live smoke, metrics auth, CORS, schema migration, Dodo webhook, and Devnet RPC verification (SG-M017.1)

### Fixed
- `scripts/smoke.sh` now sends the JSON request body and `Content-Type: application/json`, fixing the hosted CI smoke failure on `v0.2.0-rc1` (SG-M017.1)
- Engine JSON-RPC client now resolves hostnames and supports `https://` RPC endpoints via rustls with bundled webpki roots (SG-M017.1)
- Engine `getBalance` parsing now reads the standard `{context, value}` result shape (SG-M017.1)
- Engine `simulateTransaction` retries with signer-only accounts when a public RPC endpoint caps the per-simulation account list, preserving SOL balance enrichment while treating token balance diffs as best-effort (SG-M017.1)

### Release verification (SG-M017.1)
- Hosted GitHub Actions CI: all 5 jobs (Engine, Gateway, SDK, Web, Gateway smoke test) pass on `114ecc7` and `18c6a36`; `v0.2.0-rc1` (`29b4f62`) failed only the smoke job before the `smoke.sh` fix (run `52824353687`).
- Live smoke: `scripts/smoke.ps1` passes 6/6 against `https://solguard-gateway.onrender.com`.
- Metrics auth: `GET /metrics` returns `401` without a token and `200` with `X-Metrics-Token`.
- Database: Neon PostgreSQL migrated via `AUTO_MIGRATE=true`; `schema_migrations` contains `001_billing`.
- Webhook: synthetic signed Dodo-format `payment.succeeded` event returns `200 processed`, replay returns `200 duplicate`, invalid signature returns `401 invalid_signature`, and entitlement persists as `pro/active`.
- RPC: `POST /v1/decode-evaluate` with `simulate_rpc: true` against Devnet returns `200 Safe` with pre/post SOL lamports populated.
- Hosted URLs: `https://solguard-engine.onrender.com`, `https://solguard-gateway.onrender.com`, `https://solguard-web.vercel.app`.

### Security
- No real credentials, API keys, webhook secrets, tokens, or `DATABASE_URL` values are stored in the repository.
- `ENGINE_AUTH_TOKEN`, `METRICS_AUTH_TOKEN`, `DODO_PAYMENTS_WEBHOOK_SECRET`, `DATABASE_URL`, `SOLANA_RPC_URL`, `API_KEYS_SHA256` use `sync: false` in `render.yaml` (entered in Render Dashboard) or empty-shell pass-throughs in `docker-compose.yml`.
- Token comparisons use constant-time operations (`crypto/subtle.ConstantTimeCompare` in Go; constant-time in Rust).
- Metric labels are fixed allowlists; raw paths, query strings, API keys, account IDs, event IDs, client IPs, and request bodies are never stored or emitted.
- `NEXT_PUBLIC_GATEWAY_URL` and `NEXT_PUBLIC_DODO_CHECKOUT_URL` are public build-time values; no secrets belong in `NEXT_PUBLIC_*` variables.

### Breaking changes
- None.

### Test totals (recorded locally + hosted CI, v0.2.0)
- Engine (Rust): 128/128 tests pass (`cargo test --locked --all-targets`)
- Gateway (Go): 115 top-level / 256 including subtests across 6 packages pass (`go test -count=1 -v ./...`); `go vet ./...` clean; 5/5 live PostgreSQL integration tests pass
- SDK (TypeScript): 29/29 tests pass
- Web (Next.js + Playwright): typecheck, production build, and 18/18 E2E tests pass

## [v0.1.0-rc1] — 2026-12-31

Pre-release baseline tagged on `main` at `6bf060e`. See prior milestone ledger entries in `docs/ENGINEERING_LEDGER.md`.
