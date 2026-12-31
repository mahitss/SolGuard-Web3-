#!/usr/bin/env bash
# scripts/smoke.sh — POSIX smoke-test harness for the SolGuard gateway.
#
# Mirrors scripts/smoke.ps1 exactly: 6 checks against a running gateway URL.
#   1. GET /health                    -> 200, status=ok
#   2. GET /metrics                   -> 200 (with -metrics-token when auth enabled)
#   3. POST /v1/simulate (benign)     -> 200, severity=Safe
#   4. POST /v1/simulate (critical)   -> 200, severity=CriticalBlock
#   5. POST /v1/decode-evaluate       -> 200, severity in {Safe,Caution,CriticalBlock}
#   6. GET /v1/billing/status?account_id=smoke-check -> 200, plan=free, status=active
#
# Secret handling: --api-key and --metrics-token (or API_KEY / METRICS_TOKEN env)
# are sent only in request headers. They are never printed, logged, or echoed
# in stdout, stderr, or failure messages.
#
# Requires: curl. JSON parsing prefers jq; falls back to python3 if jq is absent.

set -euo pipefail

gateway_url=""
api_key=""
metrics_token=""

usage() {
    cat <<EOF
Usage: $0 [--gateway-url URL] [--api-key KEY] [--metrics-token TOKEN]
  --gateway-url  Gateway base URL (default: http://127.0.0.1:8080, or GATEWAY_URL env)
  --api-key      Optional X-API-Key (default: API_KEY env)
  --metrics-token Optional metrics bearer token (default: METRICS_TOKEN env)
  --help         Show this help and exit
EOF
    exit 0
}

while [ $# -gt 0 ]; do
    case "$1" in
        --gateway-url)
            gateway_url="$2"
            shift 2
            ;;
        --api-key)
            api_key="$2"
            shift 2
            ;;
        --metrics-token)
            metrics_token="$2"
            shift 2
            ;;
        --help|-h)
            usage
            ;;
        *)
            echo "SMOKE FAIL: unknown argument: $1" >&2
            exit 2
            ;;
    esac
done

# Env fallbacks (CLI args already set take precedence).
: "${gateway_url:=${GATEWAY_URL:-http://127.0.0.1:8080}}"
: "${api_key:=${API_KEY:-}}"
: "${metrics_token:=${METRICS_TOKEN:-}}"

# Strip trailing slash from base URL.
gateway_url="${gateway_url%/}"

# Validate scheme/host (must be absolute http or https).
case "$gateway_url" in
    http://*|https://*) ;;
    *)
        echo "SMOKE FAIL: -gateway-url must be an absolute http:// or https:// URL." >&2
        exit 2
        ;;
esac

if ! command -v curl >/dev/null 2>&1; then
    echo "SMOKE FAIL: curl is required but not installed." >&2
    exit 3
fi

fail() {
    echo "SMOKE FAIL: $1" >&2
    exit 1
}

# json_get <json> <dot.path>
# Prints the value at the dot-separated path, or empty string if missing.
# Prefers jq; falls back to python3.
json_get() {
    local json="$1"
    local expr="$2"
    if command -v jq >/dev/null 2>&1; then
        printf '%s' "$json" | jq -r "$expr // empty"
    elif command -v python3 >/dev/null 2>&1; then
        printf '%s' "$json" | python3 -c '
import json, sys
data = json.load(sys.stdin)
parts = sys.argv[1].lstrip(".").split(".")
val = data
for p in parts:
    if isinstance(val, dict) and p in val:
        val = val[p]
    else:
        val = None
        break
print("" if val is None else val)
' "$expr"
    else
        fail "json_get: neither jq nor python3 is available to parse JSON."
    fi
}

# http_do <method> <path> <body-or-empty>
# Sets RESPONSE_CODE and RESPONSE_BODY globals.
http_do() {
    local method="$1"
    local path="$2"
    local body="$3"
    local tmp_body
    tmp_body="$(mktemp)"
    local -a body_args=()
    if [ -n "$body" ]; then
        body_args=(-H "Content-Type: application/json" --data-binary "$body")
    fi
    local code
    code="$(curl -s -o "$tmp_body" -w "%{http_code}" \
        -X "$method" \
        --connect-timeout 10 \
        --max-time 30 \
        ${api_headers[@]+"${api_headers[@]}"} \
        ${metrics_headers[@]+"${metrics_headers[@]}"} \
        ${body_args[@]+"${body_args[@]}"} \
        "${gateway_url}${path}" 2>/dev/null)" || code="000"
    RESPONSE_CODE="$code"
    RESPONSE_BODY="$(cat "$tmp_body")"
    rm -f "$tmp_body"
}

# Build header arrays without ever printing secret values.
api_headers=()
if [ -n "$api_key" ]; then
    api_headers=(-H "X-API-Key: $api_key")
fi

metrics_headers=()
if [ -n "$metrics_token" ]; then
    metrics_headers=(-H "X-Metrics-Token: $metrics_token")
fi

benign_payload='{"snapshot":{"signer_pubkey":"11111111111111111111111111111111","pre_sol_lamports":1000000000,"post_sol_lamports":1000000000,"has_incoming_asset_swap":false,"instructions":[],"cpi_calls":[],"closed_token_accounts":[]},"allowlist":[]}'

critical_payload='{"snapshot":{"signer_pubkey":"11111111111111111111111111111111","pre_sol_lamports":1000000,"post_sol_lamports":0,"has_incoming_asset_swap":false,"instructions":[],"cpi_calls":[],"closed_token_accounts":[]},"allowlist":[]}'

decode_payload='{"tx_base64":"AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","allowlist":[]}'

# 1. GET /health
http_do "GET" "/health" ""
if [ "$RESPONSE_CODE" != "200" ]; then
    fail "GET /health returned HTTP $RESPONSE_CODE, expected 200."
fi
health_status="$(json_get "$RESPONSE_BODY" ".status")"
if [ "$health_status" != "ok" ]; then
    fail "GET /health status expected 'ok', got '$health_status'."
fi
echo "[PASS] GET /health -> 200 (status=ok)"

# 2. GET /metrics (optional token; works unauthenticated when auth is disabled)
http_do "GET" "/metrics" ""
if [ "$RESPONSE_CODE" != "200" ]; then
    fail "GET /metrics returned HTTP $RESPONSE_CODE, expected 200. If metrics auth is enabled, pass --metrics-token."
fi
case "$RESPONSE_BODY" in
    *'# HELP solguard_http_requests_total '*) ;;
    *) fail "GET /metrics response is missing solguard_http_requests_total exposition." ;;
esac
echo "[PASS] GET /metrics -> 200"

# 3. POST /v1/simulate (benign -> Safe)
http_do "POST" "/v1/simulate" "$benign_payload"
if [ "$RESPONSE_CODE" != "200" ]; then
    fail "POST /v1/simulate (benign) returned HTTP $RESPONSE_CODE, expected 200."
fi
sim_severity="$(json_get "$RESPONSE_BODY" ".severity")"
if [ "$sim_severity" != "Safe" ]; then
    fail "POST /v1/simulate (benign) expected severity 'Safe', got '$sim_severity'."
fi
echo "[PASS] POST /v1/simulate (benign) -> 200 (severity=Safe)"

# 4. POST /v1/simulate (critical -> CriticalBlock)
http_do "POST" "/v1/simulate" "$critical_payload"
if [ "$RESPONSE_CODE" != "200" ]; then
    fail "POST /v1/simulate (critical) returned HTTP $RESPONSE_CODE, expected 200."
fi
crit_severity="$(json_get "$RESPONSE_BODY" ".severity")"
if [ "$crit_severity" != "CriticalBlock" ]; then
    fail "POST /v1/simulate (critical) expected severity 'CriticalBlock', got '$crit_severity'."
fi
echo "[PASS] POST /v1/simulate (critical) -> 200 (severity=CriticalBlock)"

# 5. POST /v1/decode-evaluate
http_do "POST" "/v1/decode-evaluate" "$decode_payload"
if [ "$RESPONSE_CODE" != "200" ]; then
    fail "POST /v1/decode-evaluate returned HTTP $RESPONSE_CODE, expected 200."
fi
decode_severity="$(json_get "$RESPONSE_BODY" ".severity")"
case "$decode_severity" in
    Safe|Caution|CriticalBlock) ;;
    *) fail "POST /v1/decode-evaluate returned an unexpected severity: '$decode_severity'." ;;
esac
echo "[PASS] POST /v1/decode-evaluate -> 200 (severity=$decode_severity)"

# 6. GET /v1/billing/status?account_id=smoke-check (new account defaults to free/active)
http_do "GET" "/v1/billing/status?account_id=smoke-check" ""
if [ "$RESPONSE_CODE" != "200" ]; then
    fail "GET /v1/billing/status returned HTTP $RESPONSE_CODE, expected 200."
fi
billing_plan="$(json_get "$RESPONSE_BODY" ".plan")"
billing_status="$(json_get "$RESPONSE_BODY" ".status")"
if [ "$billing_plan" != "free" ]; then
    fail "GET /v1/billing/status expected plan 'free', got '$billing_plan'."
fi
if [ "$billing_status" != "active" ]; then
    fail "GET /v1/billing/status expected status 'active', got '$billing_status'."
fi
echo "[PASS] GET /v1/billing/status?account_id=smoke-check -> 200 (plan=free, status=active)"

echo "SMOKE PASS: all SolGuard gateway checks succeeded at $gateway_url."
