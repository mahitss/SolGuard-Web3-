# SolGuard

**Status: `v0.2.0` released - hosted Render + Neon + Vercel deployment and live smoke/RPC verification complete (SG-M017.1)**

SolGuard is a Solana transaction security toolkit: a deterministic Rust risk-scoring engine, a Go API gateway, a typed TypeScript SDK, and a Next.js console for evaluating decoded transaction snapshots or raw legacy and versioned v0 Solana transactions.

> This is a **released / demo-ready stack**. Optional Solana JSON-RPC simulation is wired behind `SOLANA_RPC_URL` and `simulate_rpc` (SOL balances, v0 lookup-table resolution, nested CPI extraction, and SPL token balance diffs), gateway billing and Prometheus metrics are implemented, and a local/live gateway smoke-check harness is provided in [`scripts/smoke.ps1`](scripts/smoke.ps1). There is no `litesvm` execution. A free-tier hosted deployment on Render + Neon PostgreSQL + Vercel is live and verified with a live Devnet RPC smoke test; Mainnet RPC smoke testing has not been recorded.

## Monorepo layout

```text
SolGuard(Web3)/
├── .github/workflows/ci.yml     # CI for engine, gateway, SDK, and web
├── docs/
│   ├── DEPLOYMENT.md            # INR 0/month Render + Vercel deployment runbook
│   └── ENGINEERING_LEDGER.md    # EOS v1.0 milestone ledger and evidence
├── engine/                      # Rust engine (risk rules, decoder, local HTTP server, Dockerfile)
├── gateway/                     # Go API gateway (proxy, auth, CORS, rate limits, billing, metrics, Dockerfile)
├── sdk/                         # @solguard/sdk TypeScript HTTP client
├── scripts/
│   └── smoke.ps1                # Local/live gateway smoke-test harness
├── web/                         # Next.js App Router console
├── docker-compose.yml           # Local engine + gateway containers
├── render.yaml                  # Render Free Blueprint (engine + gateway)
├── package.json                 # Root pnpm workspace scripts
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
└── .env.example                 # Empty environment placeholders
```

## What is implemented

| Component | Capabilities | Local check |
| --- | --- | --- |
| `engine/` | Deterministic 8-rule risk engine (score 0-100, severity `Safe` / `Caution` / `CriticalBlock`), bounds-checked legacy and versioned v0 Solana transaction decoder, Token-2022 instruction recognition and sensitive-action rule, optional RPC enrichment (`simulate_rpc`) for v0 lookup-table resolution (`getMultipleAccounts` with account-type/deactivation validation), pre/post SOL balances, nested CPI extraction, and SPL token balance diffs, local HTTP server: `GET /health`, `POST /evaluate`, `POST /decode-evaluate`, optional `ENGINE_AUTH_TOKEN` / `X-Engine-Token` auth on POST routes | `cargo test --locked --all-targets` (126/126 tests) |
| `gateway/` | `GET /health` with engine probe, `POST /v1/simulate`, `POST /v1/decode-evaluate`, `GET /v1/billing/status?account_id=...`, `POST /webhooks/dodo` (HMAC-SHA256, idempotent event handling), optional `X-API-Key` auth via SHA-256 digests, optional Pro-tier rate limits via `X-Account-ID` entitlement lookup, optional durable PostgreSQL billing store with advisory-locked embedded migrations (`DATABASE_URL`, `AUTO_MIGRATE`), optional `ENGINE_AUTH_TOKEN` sent as `X-Engine-Token` on engine POST calls only, exact-match CORS, `X-Request-ID` on every response, JSON access logs without keys/tokens/headers/bodies, and zero-dependency Prometheus `GET /metrics` with optional `METRICS_AUTH_TOKEN` | `go test -count=1 -v ./...` (115 top-level tests / 256 including subtests across 6 packages), `go vet ./...`, live PostgreSQL integration 5/5 |
| `sdk/` | Typed `SolGuardClient` (`health`, `simulate`, `decodeEvaluate`, `billingStatus`), optional `simulateRpc` on decode requests, typed `RiskReport` telemetry including `token_balance_diffs`, `SolGuardApiError`, optional `apiKey` sent as `X-API-Key` on POST routes only (never `/health`), default 10 s timeout | `pnpm --filter @solguard/sdk test` (29/29 tests) |
| `web/` | Next.js console with JSON snapshot and raw base64 transaction modes, presets, honest-UX `simulate_rpc` controls, risk report panel with telemetry (SOL delta, token balance diffs, CPI chips), Plans & Billing section with live plan lookup, optional in-memory-only API key field, 8 s client timeout, `NEXT_PUBLIC_GATEWAY_URL` and optional `NEXT_PUBLIC_DODO_CHECKOUT_URL` configuration | `pnpm --filter @solguard/web typecheck`, `pnpm --filter @solguard/web build`, `pnpm --filter @solguard/web test:e2e` (18/18 tests) |
| Docker | Multi-stage non-root (`10001:10001`) images for engine and gateway; compose exposes only the gateway on `8080:8080` | `docker compose config` (and optional `docker compose build`) |

### Gateway endpoints and metrics

- `GET /health` - gateway liveness plus engine probe; unauthenticated.
- `POST /v1/simulate` - forwards a snapshot evaluation request to the engine.
- `POST /v1/decode-evaluate` - decodes a base64 transaction and evaluates it, optionally with `simulate_rpc`.
- `GET /v1/billing/status?account_id=...` - read-only entitlement lookup; defaults fresh accounts to `free` / `active`.
- `POST /webhooks/dodo` - optional Dodo Payments webhook with HMAC-SHA256 verification before JSON parsing.
- `GET /metrics` - Prometheus text exposition format (`text/plain; version=0.0.4; charset=utf-8`) with fixed low-cardinality route/method/status labels, request-duration histograms (`0.005` through `10` seconds plus `+Inf`), rate-limit rejection counters, webhook outcome counters, and engine `502`/`504` error counters. Non-GET requests return `405`. When `METRICS_AUTH_TOKEN` is set, requires `Authorization: Bearer <token>` or `X-Metrics-Token: <token>` in constant time; tokens and high-cardinality values are never emitted.

### Intentionally not implemented yet

- `litesvm` execution and live account state beyond the optional JSON-RPC simulation adapter. No live Devnet/Mainnet RPC smoke test or hosted deployment URL smoke test has been executed and recorded.
- Token-2022 extension state (transfer hooks, permanent delegates, transfer fees) beyond the base SPL token account layout, and full token-account discovery beyond the documented signer/reference 32-account cap.
- Live Dodo Payments API checkout/cancellation calls; webhook verification, idempotent event processing, and entitlements are implemented, while the checkout URL is a public configuration link.
- OAuth/JWT, per-key quotas or audit identity, key-rotation tooling, distributed rate limiting, or Grafana/tracing dashboards.
- Firefox/WebKit browser E2E projects or real mobile-device testing (Playwright currently covers Chromium desktop and Pixel 5 emulation).

## Quick start (local)

Install JavaScript dependencies once from the repository root:

```sh
pnpm install --frozen-lockfile
```

Run the engine and gateway locally, or use containers:

```sh
docker compose up --build
# gateway: http://127.0.0.1:8080   engine: internal only on the compose network
```

With `ENGINE_AUTH_TOKEN` empty, engine auth is disabled. To enable it, export the same high-entropy value before starting compose; the gateway sends it as `X-Engine-Token` on engine POST calls only (never on `/health`):

```sh
export ENGINE_AUTH_TOKEN="$(openssl rand -hex 32)"
docker compose up --build
```

With `API_KEYS_SHA256` empty, gateway auth is disabled. To enable it, compute a digest of a raw key and set it in your untracked environment before starting the gateway:

```sh
# Raw key: keep private, use as X-API-Key in requests or the console field
API_KEY="$(openssl rand -hex 32)"
printf '%s' "$API_KEY" | sha256sum   # paste the 64-char digest into API_KEYS_SHA256
```

Run the web console against a local gateway:

```sh
NEXT_PUBLIC_GATEWAY_URL=http://127.0.0.1:8080 pnpm --filter @solguard/web dev
```

The console's optional API key field is memory-only for the current tab and is never persisted or logged.

Run the local/live gateway smoke checks against a running stack:

```powershell
./scripts/smoke.ps1 -GatewayUrl http://127.0.0.1:8080
# If gateway API-key auth is enabled:
./scripts/smoke.ps1 -GatewayUrl http://127.0.0.1:8080 -ApiKey "<raw-api-key>"
# If metrics auth is enabled:
./scripts/smoke.ps1 -GatewayUrl http://127.0.0.1:8080 -MetricsToken "<metrics-token>"
```

The script checks `GET /health`, `GET /metrics`, benign and critical `POST /v1/simulate`, `POST /v1/decode-evaluate`, and `GET /v1/billing/status?account_id=smoke-check`. It never prints or logs `-ApiKey` or `-MetricsToken`.

## Local verification

| Component | Working directory | Command |
| --- | --- | --- |
| Engine | `engine/` | `cargo test --locked --all-targets` (126/126 tests) |
| Gateway | `gateway/` | `go test -count=1 -v ./...` (115 top-level tests / 256 including subtests across 6 packages) |
| Gateway static analysis | `gateway/` | `go vet ./...` |
| Gateway live PostgreSQL integration | `gateway/` | `go test -tags=integration -count=1 -v ./internal/billing` against `postgres:16-alpine` (5/5 tests) |
| SDK typecheck + tests | `sdk/` | `pnpm test` (builds, then runs 29/29 unit tests) |
| SDK / web typecheck | repository root | `pnpm typecheck` |
| Web production build | repository root | `pnpm build` |
| Playwright browser E2E | `web/` | `pnpm test:e2e` (after `pnpm build`; 18/18 tests across desktop and mobile projects) |
| Gateway smoke checks | repository root | `./scripts/smoke.ps1 -GatewayUrl http://127.0.0.1:8080` |

Latest recorded local evidence: engine 126/126 Rust tests, gateway 115 top-level tests (256 including subtests) across 6 packages with `go vet` clean, live PostgreSQL integration 5/5, SDK 29/29 tests, web typecheck and production build passing, and Playwright 18/18 tests passing. See [`docs/ENGINEERING_LEDGER.md`](docs/ENGINEERING_LEDGER.md) for milestone-by-milestone raw evidence.

## Configuration

### Engine environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `SOLANA_RPC_URL` | empty (RPC disabled) | Optional Solana JSON-RPC endpoint used only when `simulate_rpc: true` on `POST /decode-evaluate`. Enables lookup-table resolution, SOL balance enrichment, CPI extraction, and SPL token balance diffs. Never logged or echoed in errors. |
| `ENGINE_AUTH_TOKEN` | empty (auth off) | Optional shared token required via `X-Engine-Token` on engine `POST` routes. |

### Gateway environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `ENGINE_URL` | `http://127.0.0.1:8080` | Base URL of the engine (`http://` or `https://` with a host). |
| `ENGINE_AUTH_TOKEN` | empty (auth off) | Optional shared token for gateway-to-engine auth. When non-empty, the engine requires the same `ENGINE_AUTH_TOKEN` and checks `X-Engine-Token` on `POST /evaluate` and `POST /decode-evaluate`; the gateway attaches it on engine POST calls only. Never logged. |
| `PORT` | `8080` | Gateway listen port (`:<PORT>`). Render injects `10000`. |
| `API_KEYS_SHA256` | empty (auth off) | Comma-separated lowercase hex SHA-256 digests of accepted raw `X-API-Key` values. Malformed values abort startup. |
| `ALLOWED_ORIGIN` | empty (CORS off) | Exact-match browser `Origin` (no trailing slash), or `*` to allow any origin. |
| `RATE_LIMIT_REQUESTS` | `60` | Requests per client key per window (in-memory, per instance). |
| `RATE_LIMIT_WINDOW` | `60s` | Rate-limit window as a positive Go duration. |
| `PRO_RATE_LIMIT_REQUESTS` | `300` | Positive request limit per window for active Pro accounts identified by `X-Account-ID`; other accounts use `RATE_LIMIT_REQUESTS`. |
| `ENGINE_TIMEOUT` | `5s` | Gateway-to-engine request timeout. |
| `DODO_PAYMENTS_WEBHOOK_SECRET` | empty (webhook disabled) | Optional Dodo Payments webhook signing secret for `POST /webhooks/dodo`. When empty, the endpoint returns `503 billing_not_configured`; signatures are verified with HMAC-SHA256 before JSON parsing and are never logged. |
| `DATABASE_URL` | empty (in-memory store) | Optional PostgreSQL-compatible connection URL for durable webhook event deduplication and entitlements. Malformed or unreachable URLs fail startup with a sanitized error; never logged or echoed. |
| `AUTO_MIGRATE` | `false` | Accepts `true`/`false`/`1`/`0`; when true and `DATABASE_URL` is set, runs the embedded idempotent billing migrations with a PostgreSQL advisory lock and `schema_migrations` ledger before serving. Harmless no-op without `DATABASE_URL`. |
| `METRICS_AUTH_TOKEN` | empty (metrics open) | Optional token protecting `GET /metrics`. When set, requires `Authorization: Bearer <token>` or `X-Metrics-Token: <token>` and rejects missing/invalid tokens with `401` before rendering. Compared in constant time; never logged or emitted. |

### Web environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_GATEWAY_URL` | `http://127.0.0.1:8080` in dev fallback; set explicitly for builds | Public gateway base URL, inlined into the browser bundle at build time. Never place secrets in `NEXT_PUBLIC_*` variables. |
| `NEXT_PUBLIC_DODO_CHECKOUT_URL` | empty (upgrade button disabled with guidance) | Optional public Dodo Payments test-mode checkout URL rendered by the Plans & Billing section. This is a public link only; never put API keys or webhook secrets in `NEXT_PUBLIC_*` variables. |

All supported variables are documented in `.env.example`; `HELIUS_RPC_URL` and `DODO_PAYMENTS_API_KEY` remain legacy/future placeholders not loaded by current services. `.env` and `.env.*` are ignored by Git except `.env.example`; never commit real credentials, API keys, tokens, or connection strings.

## Deployment (INR 0/month)

The release includes a free-tier deployment path:

- **Render Free Blueprint** ([`render.yaml`](render.yaml)): `solguard-engine` and `solguard-gateway` Docker web services. Optional `SOLANA_RPC_URL`, `DODO_PAYMENTS_WEBHOOK_SECRET`, `DATABASE_URL`, `AUTO_MIGRATE` (`"false"` default), `PRO_RATE_LIMIT_REQUESTS` (`"300"` default), and `METRICS_AUTH_TOKEN` are wired; secret values use `sync: false` and are entered in the Render Dashboard.
- **Vercel Hobby**: `web/` Next.js console configured with `NEXT_PUBLIC_GATEWAY_URL` and optional `NEXT_PUBLIC_DODO_CHECKOUT_URL`.

Step-by-step instructions, environment variables, CORS wiring, cold-start guidance, curl smoke tests, and troubleshooting are in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md). Local/live gateway smoke checks can also be run with [`scripts/smoke.ps1`](scripts/smoke.ps1).

Important caveats of the free-tier topology:

- Render Free has no private services and Free web services cannot receive private-network traffic, so the engine is deployed as a public web service. Set `ENGINE_AUTH_TOKEN` on both services to require `X-Engine-Token` on engine POST routes; `GET /health` stays unauthenticated for probes. Gateway API-key auth does not protect the engine URL itself.
- Free services cold-start in about one minute; warm them before using the console.
- Live deployment URLs: `https://solguard-engine.onrender.com`, `https://solguard-gateway.onrender.com`, and `https://solguard-web.vercel.app`. Live smoke, metrics auth, CORS, migration, webhook, and Devnet RPC checks passed in SG-M017.1. Render Free cold starts still apply.

## Continuous integration

`.github/workflows/ci.yml` runs on pushes to `main`, on pull requests, and via manual dispatch with read-only repository permissions:

- `engine`: `cargo check --locked --all-targets` and `cargo test --locked --all-targets` in `engine/`
- `gateway`: `go test -count=1 -v ./...` and `go vet ./...` in `gateway/`, plus `go test -tags=integration -count=1 -v ./internal/billing` against a `postgres:16-alpine` service
- `sdk`: frozen pnpm install, then `pnpm typecheck` and `pnpm test` in `sdk/`
- `web`: frozen pnpm install, then `pnpm typecheck`, `pnpm build`, Chromium install, and `pnpm test:e2e` in `web/`

## Release and milestone record

- Current release tag: `v0.2.0` (annotated, pushed to `origin/main`), cutting over from `v0.2.0-rc1` at `29b4f62` and hosted CI smoke fix `114ecc7`.
- SG-M017.1 verification and release cutover: hosted CI 5/5 jobs, Render + Neon + Vercel live deployment, live smoke 6/6, metrics auth, CORS, PostgreSQL migration, Dodo webhook, and Devnet RPC smoke.
- Full milestone history and verification evidence: [`docs/ENGINEERING_LEDGER.md`](docs/ENGINEERING_LEDGER.md).
