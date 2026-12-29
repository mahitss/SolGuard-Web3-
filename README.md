# SolGuard

**Status: Release Candidate `v0.1.0-rc1` (tagged on `main` at `6bf060e`)**

SolGuard is a Solana transaction security toolkit: a deterministic Rust risk-scoring engine, a Go API gateway, a typed TypeScript SDK, and a Next.js console for evaluating decoded transaction snapshots or raw legacy and versioned v0 Solana transactions.

> This is a **release candidate / demo-ready local stack**. No live Solana RPC or `litesvm` simulation is wired in yet; the engine evaluates deterministic snapshots and wire-byte-derived snapshots only. Hosted deployment manifests exist, but a live cloud deployment has not yet been executed and verified.

## Monorepo layout

```text
SolGuard(Web3)/
├── .github/workflows/ci.yml     # CI for engine, gateway, SDK, and web
├── docs/
│   ├── DEPLOYMENT.md            # ₹0/month Render + Vercel deployment runbook
│   └── ENGINEERING_LEDGER.md    # EOS v1.0 milestone ledger and evidence
├── engine/                      # Rust engine (risk rules, decoder, local HTTP server, Dockerfile)
├── gateway/                     # Go API gateway (proxy, auth, CORS, rate limits, logs, Dockerfile)
├── sdk/                         # @solguard/sdk TypeScript HTTP client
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
| `engine/` | Deterministic 5-rule risk engine (score 0–100, severity `Safe` / `Caution` / `CriticalBlock`), bounds-checked legacy and versioned v0 Solana transaction decoder (v0 static-key instructions decoded; LUT-backed account references return `unresolved_lookup_account`), local HTTP server: `GET /health`, `POST /evaluate`, `POST /decode-evaluate`, optional `ENGINE_AUTH_TOKEN` / `X-Engine-Token` auth on POST routes | `cargo test --locked --all-targets` |
| `gateway/` | `GET /health` with engine probe, `POST /v1/simulate`, `POST /v1/decode-evaluate`, optional `X-API-Key` auth via SHA-256 digests, optional `ENGINE_AUTH_TOKEN` sent as `X-Engine-Token` on engine POST calls only, exact-match CORS, in-memory per-client rate limiting, `X-Request-ID` on every response, JSON access logs without keys/tokens/headers/bodies | `go test -count=1 -v ./...`, `go vet ./...` |
| `sdk/` | Typed `SolGuardClient` (`health`, `simulate`, `decodeEvaluate`), structured `SolGuardApiError`, optional `apiKey` sent as `X-API-Key` on POST routes only (never `/health`), default 10 s timeout | `pnpm --filter @solguard/sdk test` |
| `web/` | Next.js console with JSON snapshot and raw base64 transaction modes, presets, risk report panel, optional in-memory-only API key field, 8 s client timeout, `NEXT_PUBLIC_GATEWAY_URL` configuration | `pnpm --filter @solguard/web typecheck`, `pnpm --filter @solguard/web build` |
| Docker | Multi-stage non-root (`10001:10001`) images for engine and gateway; compose exposes only the gateway on `8080:8080` | `docker compose build` (optional) |

### Intentionally not implemented yet

- Live Solana RPC calls (Helius/Alchemy), `litesvm` execution, or live account state. Versioned v0 messages are decoded structurally, but Address Lookup Table contents are not loaded, so instructions referencing lookup-table accounts return `unresolved_lookup_account` until live table resolution is wired in.
- PostgreSQL persistence and Dodo Payments / webhook billing.
- OAuth/JWT, per-key quotas or audit identity, key-rotation tooling, distributed rate limiting, or metrics/tracing dashboards.
- Automated browser end-to-end tests.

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

## Local verification

| Component | Working directory | Command |
| --- | --- | --- |
| Engine | `engine/` | `cargo test --locked --all-targets` |
| Gateway | `gateway/` | `go test -count=1 -v ./...` |
| Gateway static analysis | `gateway/` | `go vet ./...` |
| SDK typecheck + tests | `sdk/` | `pnpm test` (builds, then runs 20 unit tests) |
| SDK / web typecheck | repository root | `pnpm typecheck` |
| Web production build | repository root | `pnpm build` |

Latest recorded local evidence (SG-M005.2, unchanged by SG-M006.1): engine 62 tests pass, gateway 64 tests + 64 subtests pass with clean `go vet`, SDK 20/20 tests pass, web typecheck and production build pass. See [`docs/ENGINEERING_LEDGER.md`](docs/ENGINEERING_LEDGER.md).

## Configuration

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
| `ENGINE_TIMEOUT` | `5s` | Gateway-to-engine request timeout. |

### Web environment variables

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_GATEWAY_URL` | Public gateway base URL, inlined into the browser bundle at build time. Never place secrets in `NEXT_PUBLIC_*` variables. |

`.env.example` also lists future integration placeholders (`HELIUS_RPC_URL`, `DATABASE_URL`, `DODO_PAYMENTS_API_KEY`, `DODO_WEBHOOK_SECRET`) that are not loaded by any service yet. `.env` and `.env.*` are ignored by Git except `.env.example`; never commit real credentials.

## Deployment (₹0/month)

The release candidate includes a free-tier deployment path:

- **Render Free Blueprint** ([`render.yaml`](render.yaml)): `solguard-engine` and `solguard-gateway` Docker web services.
- **Vercel Hobby**: `web/` Next.js console configured with `NEXT_PUBLIC_GATEWAY_URL`.

Step-by-step instructions, environment variables, CORS wiring, cold-start guidance, curl smoke tests, and troubleshooting are in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

Important caveats of the free-tier topology:

- Render Free has no private services and Free web services cannot receive private-network traffic, so the engine is deployed as a public web service. Set `ENGINE_AUTH_TOKEN` on both services to require `X-Engine-Token` on engine POST routes; `GET /health` stays unauthenticated for probes. Gateway API-key auth does not protect the engine URL itself.
- Free services cold-start in about one minute; warm them before using the console.
- Live deployment and URL smoke tests are still pending.

## Continuous integration

`.github/workflows/ci.yml` runs on pushes to `main`, on pull requests, and via manual dispatch with read-only repository permissions:

- `engine`: `cargo test --locked --all-targets` in `engine/`
- `gateway`: `go test -v ./...` in `gateway/`
- `sdk`: frozen pnpm install, then `pnpm --filter @solguard/sdk test`
- `web`: frozen pnpm install, then `pnpm --filter @solguard/web typecheck` and `pnpm --filter @solguard/web build`

## Release and milestone record

- Release candidate tag: `v0.1.0-rc1` (annotated, pushed to `origin/main` at `6bf060e`).
- Deployment manifests (SG-M006.1) were fast-forward merged into local `main`; v0 decoding and engine auth (SG-M006.2) are developed on `feat/sg-m006-2-v0-and-engine-auth`.
- Full milestone history and verification evidence: [`docs/ENGINEERING_LEDGER.md`](docs/ENGINEERING_LEDGER.md).
