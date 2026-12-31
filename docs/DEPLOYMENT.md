# SolGuard Deployment Runbook — v0.2.0 (₹0/month)

This runbook deploys the SolGuard release using free tiers only:

- **Render Free** — `solguard-engine` and `solguard-gateway` Docker web services defined in [`render.yaml`](../render.yaml)
- **Vercel Hobby** — the Next.js console in `web/`

> **Verification status:** these manifests and instructions were validated locally (YAML parse, Render schema check, scope check, and the local test suites) and executed live in SG-M017.1 on Render Free (engine + gateway), Neon PostgreSQL, and Vercel Hobby. Live verification covered the 6-check smoke harness, `/metrics` 401/200 auth, CORS preflight, `001_billing` migration, Dodo webhook idempotency, and a Devnet `simulate_rpc` request. Provider free-tier terms and limits can change; confirm them before relying on this setup.

---

## 1. Architecture and cost

```text
Browser
  │  HTTPS POST /v1/simulate or /v1/decode-evaluate
  │  optional X-API-Key (console password field, memory only)
  ▼
Vercel Hobby — web/ Next.js console
  │  HTTPS, NEXT_PUBLIC_GATEWAY_URL
  ▼
Render Free web service — solguard-gateway (Docker, rootDir: gateway)
  │  HTTPS, ENGINE_URL
  │  X-Engine-Token on POST /evaluate and /decode-evaluate only
  │  (from ENGINE_AUTH_TOKEN; GET /health is unauthenticated)
  ▼
Render Free web service — solguard-engine (Docker, rootDir: engine)
```

| Component | Platform / plan | Public surface | Cost |
| --- | --- | --- | --- |
| `web/` console | Vercel Hobby | Vercel production domain (HTTPS) | ₹0 |
| `solguard-gateway` | Render Free web service (Docker) | `https://<gateway-service>.onrender.com` | ₹0 |
| `solguard-engine` | Render Free web service (Docker) | `https://<engine-service>.onrender.com` | ₹0 |

### Engine authentication (`ENGINE_AUTH_TOKEN`)

SG-M006.2 adds an optional shared token between the gateway and the engine:

- When `ENGINE_AUTH_TOKEN` is set and non-empty on the engine, `POST /evaluate` and `POST /decode-evaluate` require `X-Engine-Token` with the same value. Missing or invalid tokens receive `401 Unauthorized` with `{"error":{"code":"unauthorized","message":"Missing or invalid engine token."}}` before the request body is read. `GET /health` stays unauthenticated so Render health checks and cold-start warm-ups work.
- The gateway reads `ENGINE_AUTH_TOKEN` and attaches `X-Engine-Token` only on its engine `POST` calls (`/evaluate` and `/decode-evaluate`). It never attaches the header to the engine `GET /health` probe, and neither service logs the token or the header.
- Set the **same** high-entropy `ENGINE_AUTH_TOKEN` value on both `solguard-engine` and `solguard-gateway`. If the value is empty or unset on the engine, engine auth is disabled (local development only). If the gateway's token is empty or does not match, engine POST calls fail with `401 unauthorized` and the gateway forwards that response to the caller.
- The comparison is constant-time over the token bytes. Rotation is manual: generate a new value and update both Render services together.

### Why the engine is a public Render web service

On Render, **private services, background workers, and cron jobs are not part of the Free plan**, and a Free web service can *send* private-network requests but **cannot receive** them. To keep the deployment at ₹0/month, `render.yaml` defines **both** services as `type: web` with `plan: free`.

The gateway reaches the engine over the engine's public HTTPS URL (`ENGINE_URL`).

> **Security consequence:** because the engine is a public web service, set `ENGINE_AUTH_TOKEN` on both services so callers without the token cannot use the engine's `POST /evaluate` or `POST /decode-evaluate` endpoints. `API_KEYS_SHA256` protects the **gateway** routes (`POST /v1/simulate`, `POST /v1/decode-evaluate`) only. The engine token is a static shared secret with no per-caller identity or rate limiting; treat this as a release-candidate/demo deployment. On a paid Render workspace, change `solguard-engine` to a `pserv` (private service) and point `ENGINE_URL` at its internal address instead.

### Render Free behavior

- **Cold starts:** a Free web service spins down after **15 minutes** without inbound HTTP/WebSocket traffic and takes **about one minute** to wake on the next request. Render may show a loading page in browsers while waking.
- **Instance hours:** each workspace gets **750 Free instance hours per calendar month** shared across its Free web services; spun-down services do not consume hours. Two services kept awake 24×7 would exceed 750 hours, so idle spin-down is expected.
- **Resources / storage:** Free web services get 0.1 CPU / 512 MB RAM, one instance, and no persistent disk; filesystem changes are lost on restart or spin-down.
- **Port binding:** Render routes public traffic to the port given by `PORT` (default **10000**) when the server binds `0.0.0.0`.
  - The gateway reads `PORT` from the environment and listens on `:<PORT>`.
  - The engine binary does not read `PORT`, and its Dockerfile `CMD` binds `0.0.0.0:8080`. `render.yaml` therefore overrides it with `dockerCommand: /usr/local/bin/solguard-engine --serve 0.0.0.0:10000` (Render runs `dockerCommand` in place of the image's `ENTRYPOINT`/`CMD`) and sets `PORT=10000`. Both images still build unchanged and run as non-root UID/GID `10001`.
- **Timeouts vs. cold starts:** the browser console sets an **8 s** request timeout (`web/lib/gateway.ts`), and the gateway waits **5 s** for engine POST calls by default (`ENGINE_TIMEOUT`); the gateway's engine health probe uses **1 s**. A cold gateway or engine will usually exceed these, so warm both services with `curl` before opening the console (section 5.1).
- **Rate limiting:** the gateway rate limiter (default 60 requests / 60 s) keys on the TCP peer address (`RemoteAddr`), not `X-Forwarded-For`. Behind Render's proxy that peer is the proxy, so the limit is effectively shared across visitors on the one instance and resets when the service restarts or spins down. Keep this in mind for public demos.

### Vercel Hobby behavior

- Deploy `web/` as a Next.js project with **Root Directory = `web`**. Because `web/tsconfig.json` maps `@solguard/sdk` to `../sdk/src/index.ts` and dependencies are managed by the root pnpm workspace, keep **Include source files outside of the Root Directory in the Build Step** enabled (the default) and install from the repository root.
- `NEXT_PUBLIC_GATEWAY_URL` is public and is **inlined into the browser bundle at build time**. Changing it requires a new Vercel deployment. Never put an API key or any secret in a `NEXT_PUBLIC_*` variable.
- The console's optional API key field is React state only: never written to localStorage, sessionStorage, cookies, URL parameters, logs, or build-time env.
- Vercel Hobby is intended for non-commercial personal projects and has its own usage limits; check current Vercel terms before a commercial launch.

---

## 2. Environment variables

### Render — `solguard-engine`

| Variable | Value | Notes |
| --- | --- | --- |
| `PORT` | `10000` | Set in `render.yaml`; the `dockerCommand` binds `0.0.0.0:10000`. |
| `ENGINE_AUTH_TOKEN` | `<high-entropy-shared-token>` | `sync: false` in `render.yaml`; prompted on first Blueprint sync. Set the same value on the gateway. When non-empty, `POST /evaluate` and `POST /decode-evaluate` require `X-Engine-Token`; `GET /health` stays unauthenticated. Empty disables engine auth. |

### Render — `solguard-gateway`

The four variables below use `sync: false` in `render.yaml`. Render prompts for them on the first Blueprint sync; enter values in the Render Dashboard. They are never committed to Git. `ENGINE_URL` and `ALLOWED_ORIGIN` are required; `API_KEYS_SHA256` and `ENGINE_AUTH_TOKEN` are optional but strongly recommended for a public deployment.

| Variable | Example / format | Notes |
| --- | --- | --- |
| `ENGINE_URL` | `https://solguard-engine.onrender.com` | Actual public HTTPS URL of the engine service from the Render Dashboard. A trailing slash is harmless. Must be `http://` or `https://` with a host or the gateway exits at startup. |
| `ENGINE_AUTH_TOKEN` | `<high-entropy-shared-token>` | Same value as the engine's `ENGINE_AUTH_TOKEN`. When non-empty, the gateway sends it as `X-Engine-Token` on engine `POST` calls only (never on `GET /health`) and never logs it. Empty/unset sends no header. |
| `ALLOWED_ORIGIN` | `https://<your-vercel-production-domain>` | Exact-match browser `Origin`: scheme + host + optional port, **no trailing slash or path**. The single value `*` allows any origin (not recommended); a comma-separated list is not supported. Empty/unset disables CORS headers (`curl` still works, browsers cannot call it). |
| `API_KEYS_SHA256` | `<64-char-lowercase-hex-sha256>[,<...>]` | Optional. Comma-separated lowercase hex SHA-256 digests of accepted raw `X-API-Key` values. Empty/unset disables gateway auth; malformed values abort gateway startup. |

Render injects `PORT` (default `10000`) automatically. Optional tuning variables not set by the Blueprint (defaults apply):

| Variable | Default | Notes |
| --- | --- | --- |
| `RATE_LIMIT_REQUESTS` | `60` | Positive integer requests per client key per window. |
| `RATE_LIMIT_WINDOW` | `60s` | Positive Go duration string (`60s`, `1m`). |
| `ENGINE_TIMEOUT` | `5s` | Positive Go duration for gateway-to-engine calls. Keep it below the gateway's 15 s server write timeout. Raising it does not make a ~1 min Render cold start fit in a browser request; warm the services instead. |
| `PRO_RATE_LIMIT_REQUESTS` | `300` | Positive request limit per window for active Pro accounts identified by `X-Account-ID`; other accounts use `RATE_LIMIT_REQUESTS`. |
| `AUTO_MIGRATE` | `false` | Accepts `true`/`false`/`1`/`0`; when `true` and `DATABASE_URL` is set, runs the embedded idempotent billing migrations with a PostgreSQL advisory lock and `schema_migrations` ledger before serving. |
| `METRICS_AUTH_TOKEN` | empty (metrics open) | Optional token protecting `GET /metrics`. When set, requires `Authorization: Bearer <token>` or `X-Metrics-Token: <token>`; missing/invalid tokens return `401` before rendering. Compared in constant time; never logged or emitted. |

### Database — Supabase / Neon PostgreSQL (`DATABASE_URL`, `AUTO_MIGRATE`)

The gateway supports an optional PostgreSQL-compatible billing store for durable webhook event deduplication and Free/Pro entitlements. Supabase and Neon both provide PostgreSQL connection strings compatible with `DATABASE_URL`.

1. Create a PostgreSQL database in Supabase or Neon and copy its connection string (never commit it).
2. Set `DATABASE_URL` to that connection string on `solguard-gateway` (sync: false in `render.yaml`; enter in the Render Dashboard).
3. Set `AUTO_MIGRATE=true` on `solguard-gateway` so the gateway applies the embedded idempotent `001_billing` migration inside an advisory-locked transaction at startup, then records it in `schema_migrations`.
4. With `DATABASE_URL` set, `POST /webhooks/dodo` deduplicates event IDs and `GET /v1/billing/status?account_id=...` reads persistent entitlements. Without it, the gateway falls back to the in-memory store and local development works unchanged.
5. Never put `DATABASE_URL`, `DODO_PAYMENTS_WEBHOOK_SECRET`, `ENGINE_AUTH_TOKEN`, `SOLANA_RPC_URL`, or `METRICS_AUTH_TOKEN` in any `NEXT_PUBLIC_*` variable.

### Vercel — `web/`

| Variable | Example | Environment | Notes |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_GATEWAY_URL` | `https://solguard-gateway.onrender.com` | Production (and Preview only if intended) | Public gateway base URL. Set **before** building; inlined at build time, so changes need a redeploy. No secrets belong in Vercel env vars for this app. |
| `NEXT_PUBLIC_DODO_CHECKOUT_URL` | `https://test.dodopayments.com/...` | Production (and Preview only if intended) | Optional public Dodo Payments test-mode checkout URL rendered by the Plans & Billing section. Public link only; never put `DODO_PAYMENTS_API_KEY` or webhook secrets here. |

### CORS wiring checklist

1. Deploy the Vercel project first, or note the domain Vercel assigns (for example `https://solguard-web.vercel.app`).
2. Set `ALLOWED_ORIGIN` on `solguard-gateway` to exactly that production origin (no trailing `/`, no path).
3. Preview deployments use different origins (for example `https://<project>-<hash>.vercel.app`) and will not match the production value. Demo from the production URL, or deliberately set `ALLOWED_ORIGIN=*` if any origin may call the gateway (gateway key auth still applies when configured).
4. Gateway `OPTIONS` preflight for a matching `Origin` is unauthenticated and advertises `Access-Control-Allow-Methods: POST, OPTIONS` and `Access-Control-Allow-Headers: Content-Type, X-API-Key`. `GET /health` stays unauthenticated.

---

## 3. Generate an API key digest and engine token (recommended)

Only SHA-256 digests go into `API_KEYS_SHA256`; keep the raw key in a password manager. Run in a private local shell:

```sh
# Generate a high-entropy raw key (do not commit or share it)
API_KEY="$(openssl rand -hex 32)"

# Compute the lowercase hex SHA-256 digest accepted by API_KEYS_SHA256
printf '%s' "$API_KEY" | sha256sum | awk '{print $1}'

# Generate a separate high-entropy token for ENGINE_AUTH_TOKEN
openssl rand -hex 32
```

- Paste the 64-character digest into `API_KEYS_SHA256` on Render. Multiple digests are comma-separated with no spaces.
- Paste the same high-entropy token into `ENGINE_AUTH_TOKEN` on **both** `solguard-engine` and `solguard-gateway`. Do not reuse the gateway API key as the engine token.
- Use the raw API key as the `X-API-Key` header in curl, or paste it into the console's optional API key field. The SDK sends it only on POST routes, never on `GET /health`. The engine token is only sent from the gateway to the engine over HTTPS; external clients never need `X-Engine-Token` unless they call the engine directly.
- **Rotation:** for `API_KEYS_SHA256`, add the new digest (comma-separated), move clients to the new raw key, then remove the old digest and redeploy if Render does not restart automatically. For `ENGINE_AUTH_TOKEN`, generate a new value and update both Render services together; a mismatch returns `401 unauthorized` on gateway POST routes.
- Leaving `API_KEYS_SHA256` empty disables gateway auth, and leaving `ENGINE_AUTH_TOKEN` empty disables engine auth. That is acceptable only for local development or a quick smoke test, not for a public demo.

Never commit real keys, tokens, digests, or personal credentials to `render.yaml`, `.env.example`, `README.md`, or the ledger.

---

## 4. Deploy step by step

### A. Render Blueprint (engine + gateway)

1. Ensure `main` (including `render.yaml` and tag `v0.2.0`) is pushed to GitHub.
2. In the Render Dashboard, choose **New → Blueprint**, connect the `SolGuard(Web3)` repository, and select branch `main`. Render reads [`render.yaml`](../render.yaml) from the repository root.
3. Review the two services:
   - `solguard-engine` — Docker, rootDir `engine`, plan `free`, health check `/health`
   - `solguard-gateway` — Docker, rootDir `gateway`, plan `free`, health check `/health`
4. Supply the `sync: false` variables when prompted:
   - `ENGINE_URL`: initially `https://solguard-engine.onrender.com` (replace with the actual URL shown once the engine service exists)
   - `ENGINE_AUTH_TOKEN`: the same high-entropy token (from section 3) on **both** `solguard-engine` and `solguard-gateway`
   - `ALLOWED_ORIGIN`: the exact Vercel production origin (can be filled after step B)
   - `API_KEYS_SHA256`: digest from section 3, or blank for a temporary smoke test
5. Apply the Blueprint and wait for both Docker builds. Expected logs:
   - Engine: `solguard-engine listening on http://0.0.0.0:10000`
   - Gateway: `solguard-gateway listening on :10000`
6. Open `solguard-gateway` → **Environment** and confirm `ENGINE_URL` is the engine's public HTTPS URL, `ENGINE_AUTH_TOKEN` is the same value as on `solguard-engine`, `ALLOWED_ORIGIN` is the exact Vercel origin, and `API_KEYS_SHA256` contains only lowercase hex digests. Save changes; redeploy the gateway if Render does not do it automatically.

> Render prompts for `sync: false` values only on the first Blueprint sync. Later changes to those values must be made in the Render Dashboard (or with a Blueprint re-sync that preserves them).
>
> Live SG-M017.1 deployment note: the gateway service runs with dashboard overrides `ALLOWED_ORIGIN=https://solguard-web.vercel.app` and `AUTO_MIGRATE=true` (the `render.yaml` defaults are unset and `false`). Keep these overrides when re-syncing the Blueprint, or update the Blueprint values before syncing.

### B. Vercel Hobby (web console)

1. In Vercel, choose **Add New → Project** and import the same GitHub repository.
2. Configure the project:
   - **Framework Preset:** Next.js
   - **Root Directory:** `web`
   - **Include source files outside of the Root Directory in the Build Step:** enabled (default; required to resolve `../sdk/src/index.ts`)
   - **Node.js Version:** 24.x (repository declares `>=24.11.0`)
   - **Install Command:** `cd .. && pnpm install --frozen-lockfile` (installs from the repository-root pnpm workspace lockfile)
   - **Build Command:** `cd .. && pnpm --filter @solguard/web build`
   - **Output Directory:** `.next` (default, relative to `web`)
3. Under **Settings → Environment Variables**, add for Production:
   - `NEXT_PUBLIC_GATEWAY_URL` = `https://solguard-gateway.onrender.com` (or the actual gateway URL)
4. Deploy. If the build cannot resolve `@solguard/sdk` or workspace packages, confirm Root Directory is `web`, "Include source files outside of the Root Directory" is enabled, and the install command runs at the repository root.
5. Copy the Vercel production domain (for example `https://solguard-web.vercel.app`), then return to Render and set the gateway's `ALLOWED_ORIGIN` to that exact origin. Redeploy the gateway if needed.
6. Any change to `NEXT_PUBLIC_GATEWAY_URL` requires a new Vercel deployment because the value is inlined at build time.

---

## 5. Post-deploy smoke tests

Set these variables in your shell (replace with the actual URLs; never commit the key):

```sh
export ENGINE_URL="https://solguard-engine.onrender.com"
export GATEWAY_URL="https://solguard-gateway.onrender.com"
export API_KEY="<raw-api-key-if-auth-enabled>"
export ENGINE_AUTH_TOKEN="<engine-token-if-configured>"
```

### 5.1 Warm up cold services (long timeout)

Free services can take about a minute to wake. Warm the engine first, then the gateway:

```sh
curl -sS --max-time 120 "$ENGINE_URL/health"
curl -sS --max-time 120 "$GATEWAY_URL/health"
```

Expected engine body (version `0.1.0`):

```json
{"service":"solguard-engine","version":"0.1.0","status":"ok"}
```

Expected gateway body:

```json
{"service":"solguard-gateway","status":"ok","engine":"ok"}
```

`GET /health` on the gateway returns HTTP 200 even when the engine is unreachable, so check that the JSON contains `"engine":"ok"`. Because the gateway probes the engine with a 1 s timeout while the engine takes about a minute to start, wait for the engine health call above to succeed first, then retry the gateway health call if it reports `"unavailable"`.

### 5.2 `curl /health`

```sh
curl -i --max-time 120 "$GATEWAY_URL/health"
```

Expected `HTTP/2 200` (or `HTTP/1.1 200`), the JSON above, and an `X-Request-Id` response header. Health requires no API key. The gateway's engine health probe also never sends `X-Engine-Token`, so the engine's `/health` must remain unauthenticated.

### 5.3 Engine auth check (direct engine call)

When `ENGINE_AUTH_TOKEN` is set on the engine, a direct POST without the matching header must fail:

```sh
curl -i --max-time 30 -X POST "$ENGINE_URL/evaluate" \
  -H "Content-Type: application/json" \
  -d '{"snapshot":{"signer_pubkey":"11111111111111111111111111111111","pre_sol_lamports":1000000000,"post_sol_lamports":1000000000,"has_incoming_asset_swap":false,"instructions":[],"cpi_calls":[],"closed_token_accounts":[]},"allowlist":[]}'
```

Expected `401 Unauthorized` with:

```json
{"error":{"code":"unauthorized","message":"Missing or invalid engine token."}}
```

With the header it succeeds:

```sh
curl -i --max-time 30 -X POST "$ENGINE_URL/evaluate" \
  -H "Content-Type: application/json" \
  -H "X-Engine-Token: $ENGINE_AUTH_TOKEN" \
  -d '{"snapshot":{"signer_pubkey":"11111111111111111111111111111111","pre_sol_lamports":1000000000,"post_sol_lamports":1000000000,"has_incoming_asset_swap":false,"instructions":[],"cpi_calls":[],"closed_token_accounts":[]},"allowlist":[]}'
```

Expected `200 OK` with `{"score":0,"severity":"Safe","findings":[]}`. If `ENGINE_AUTH_TOKEN` is empty on the engine, omit the header; local development leaves it empty. Never paste the real token into shell history on a shared machine.

### 5.4 `curl /v1/simulate`

```sh
curl -i --max-time 30 -X POST "$GATEWAY_URL/v1/simulate" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{"snapshot":{"signer_pubkey":"11111111111111111111111111111111","pre_sol_lamports":1000000000,"post_sol_lamports":1000000000,"has_incoming_asset_swap":false,"instructions":[],"cpi_calls":[],"closed_token_accounts":[]},"allowlist":[]}'
```

Expected `200 OK`:

```json
{"score":0,"severity":"Safe","findings":[]}
```

If gateway auth is enabled and `X-API-Key` is missing or invalid, expect `401` with:

```json
{"error":{"code":"unauthorized","message":"Missing or invalid API key."}}
```

If gateway auth passes but the engine rejects the gateway's `X-Engine-Token` (mismatched `ENGINE_AUTH_TOKEN` between services, or empty on the engine when the gateway sends one), the gateway forwards the engine's `401` with `"Missing or invalid engine token."` instead. Check that both services have the same `ENGINE_AUTH_TOKEN` value.

If `API_KEYS_SHA256` is empty, omit the `X-API-Key` header. To test the 401 path explicitly:

```sh
curl -i --max-time 30 -X POST "$GATEWAY_URL/v1/simulate" \
  -H "Content-Type: application/json" \
  -d '{"snapshot":{"signer_pubkey":"11111111111111111111111111111111","pre_sol_lamports":1000000000,"post_sol_lamports":1000000000,"has_incoming_asset_swap":false,"instructions":[],"cpi_calls":[],"closed_token_accounts":[]},"allowlist":[]}'
```

### 5.5 `curl /v1/decode-evaluate`

The payload below is a valid base64-encoded legacy transaction with one signer and zero instructions:

```sh
curl -i --max-time 30 -X POST "$GATEWAY_URL/v1/decode-evaluate" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{"tx_base64":"AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","allowlist":[]}'
```

Expected `200 OK`:

```json
{"score":0,"severity":"Safe","findings":[]}
```

Omit the `X-API-Key` header when gateway auth is disabled.

### 5.6 CORS preflight check

With `ALLOWED_ORIGIN` set to the exact Vercel production origin:

```sh
curl -i --max-time 30 -X OPTIONS "$GATEWAY_URL/v1/simulate" \
  -H "Origin: https://<your-vercel-production-domain>" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: content-type,x-api-key"
```

Expected `204 No Content` with `Access-Control-Allow-Origin` equal to that exact origin, `Access-Control-Allow-Methods: POST, OPTIONS`, and `Access-Control-Allow-Headers: Content-Type, X-API-Key`.

### 5.7 Console check

1. Open the Vercel production URL after warming both Render services.
2. Run a preset in the console (`POST /v1/simulate`).
3. If gateway auth is enabled, enter the raw API key in the optional password field ("Optional — memory only, never stored.") and run again.
4. Confirm a risk report renders and the gateway logs show JSON access lines (`method`, `path`, `status`, `duration_ms`, `request_id`) with no API keys, headers, or request bodies.

### 5.8 Smoke-script verification and metrics gating

Run the full 6-check smoke harness against the live gateway URL. The script never prints or logs your API key or metrics token.

**PowerShell (Windows):**

```pwsh
./scripts/smoke.ps1 -GatewayUrl https://solguard-gateway.onrender.com -ApiKey "<raw-api-key>" -MetricsToken "<metrics-token>"
```

**POSIX (Linux/macOS/CI):**

```sh
./scripts/smoke.sh --gateway-url https://solguard-gateway.onrender.com --api-key "<raw-api-key>" --metrics-token "<metrics-token>"
```

**Metrics 401 gating (when `METRICS_AUTH_TOKEN` is set):**

Confirm `GET /metrics` returns `401` without the token, and `200` with it:

```sh
# Without token -> expect 401
curl -s -o /dev/null -w "%{http_code}\n" https://solguard-gateway.onrender.com/metrics

# With token -> expect 200
curl -s -o /dev/null -w "%{http_code}\n" \
  -H "X-Metrics-Token: <metrics-token>" \
  https://solguard-gateway.onrender.com/metrics
```

Expected: first call `401`, second call `200`. The `401` response includes `WWW-Authenticate: Bearer realm="metrics"` and never reveals the token.

---

## 6. Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Browser request fails/times out on first try | Render Free cold start (~1 min) exceeds the console's 8 s and gateway's 5 s timeouts | Warm the engine, then the gateway, with the 120 s curl calls in 5.1; retry. |
| Gateway `/health` shows `"engine":"unavailable"` | Engine cold/starting, wrong `ENGINE_URL`, or cold-start exceeds the 1 s health probe | Wake `$ENGINE_URL/health` first, confirm `ENGINE_URL` is the engine's public HTTPS URL, retry. |
| Gateway POST returns `504 engine_timeout` | Engine cold or slow; default `ENGINE_TIMEOUT` is 5 s | Warm the engine first, check engine logs; only then consider tuning `ENGINE_TIMEOUT`. |
| Browser CORS error while curl works | `ALLOWED_ORIGIN` mismatch (trailing slash, wrong domain, preview URL) or empty | Set the exact production origin in the Render Dashboard and redeploy if needed. |
| `401 unauthorized` with `Missing or invalid API key.` | Missing/wrong raw key or digest mismatch | Use the raw key whose lowercase hex SHA-256 digest is in `API_KEYS_SHA256`. |
| `401 unauthorized` with `Missing or invalid engine token.` | Gateway and engine `ENGINE_AUTH_TOKEN` values differ, or the engine has a token while the gateway's is empty (or vice versa) | Set the same `ENGINE_AUTH_TOKEN` on both `solguard-engine` and `solguard-gateway`, then redeploy/restart both. |
| Direct engine POST returns `401` | Expected when `ENGINE_AUTH_TOKEN` is set on the engine | Send `X-Engine-Token` from the gateway (automatic) or in the direct smoke test; leave `ENGINE_AUTH_TOKEN` empty only for local development. |
| Gateway fails at startup with config error | Malformed `API_KEYS_SHA256`, invalid `ENGINE_URL`, or invalid `RATE_LIMIT_*` / `ENGINE_TIMEOUT` | Correct the Render env vars; check deploy logs. |
| Vercel build cannot find `@solguard/sdk` | Wrong Root Directory, outside-root files excluded, or install not run from repo root | Use Root Directory `web`, enable outside-root files, install command `cd .. && pnpm install --frozen-lockfile`. |
| Console calls localhost or an old gateway | `NEXT_PUBLIC_GATEWAY_URL` wrong or changed without redeploy | Set it in Vercel Production env and redeploy (build-time inline). |
| Render deploy fails "no open port detected" | Engine not bound to the routed port/interface | Keep `dockerCommand` `--serve 0.0.0.0:10000` and `PORT=10000` in `render.yaml`; check engine logs. |
| Render Blueprint rejects service type/plan | Tried to use a private service on the Free plan | Keep both services `type: web`, `plan: free` (section 1). |
| Visitors hit `429 rate_limited` quickly | Gateway rate limit keys on Render proxy peer address and is shared/in-memory | Expected on Free single-instance setup; wait for the window or tune `RATE_LIMIT_REQUESTS`/`RATE_LIMIT_WINDOW`. |

---

## 7. Security checklist and cleanup

- No real API keys, tokens, digests, or credentials are committed. `ENGINE_URL`, `ENGINE_AUTH_TOKEN`, `ALLOWED_ORIGIN`, and `API_KEYS_SHA256` are `sync: false` in `render.yaml` and set only in Render; `ENGINE_AUTH_TOKEN` must match on the engine and gateway services.
- Only SHA-256 digests are stored in `API_KEYS_SHA256`; raw keys belong in a password manager and, transiently, in the console's in-memory field. `ENGINE_AUTH_TOKEN` is a static shared secret stored only in Render's environment and, transiently, in the deploying shell; it is compared in constant time by the engine.
- Neither service logs `ENGINE_AUTH_TOKEN` or `X-Engine-Token`; the gateway attaches `X-Engine-Token` only on engine POST calls and never on `GET /health`.
- Both platforms terminate HTTPS. Always call the gateway over `https://`; `X-API-Key` and `X-Engine-Token` are plain request headers whose confidentiality depends on TLS.
- Never place `DODO_PAYMENTS_WEBHOOK_SECRET`, `ENGINE_AUTH_TOKEN`, `DATABASE_URL`, `SOLANA_RPC_URL`, `METRICS_AUTH_TOKEN`, or `API_KEYS_SHA256` in any `NEXT_PUBLIC_*` variable. `NEXT_PUBLIC_GATEWAY_URL` and `NEXT_PUBLIC_DODO_CHECKOUT_URL` are public build-time values inlined into the browser bundle; secrets must stay in Render (`sync: false`) or your local shell only.
- Free-plan caveat: the engine is publicly reachable because Render private services are not free. `ENGINE_AUTH_TOKEN` protects engine POST routes, but it is a shared static secret with no per-caller identity, audit trail, or rate limit. Do not send sensitive data through this release-candidate setup; move the engine to a paid private service for a hardened deployment.
- Gateway logs are stdout JSON lines (`method`, `path`, `status`, `duration_ms`, `request_id`) and exclude headers, API keys, engine tokens, and bodies.
- **Cleanup:** suspend or delete the Render Blueprint services and the Vercel project when finished so they stop consuming free hours. Rotate any raw key or engine token ever pasted into a shared terminal or chat.
