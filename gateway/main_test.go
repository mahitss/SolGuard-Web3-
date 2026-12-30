package main

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/mahitss/solguard/gateway/internal/auth"
	"github.com/mahitss/solguard/gateway/internal/billing"
	"github.com/mahitss/solguard/gateway/internal/engine"
	"github.com/mahitss/solguard/gateway/internal/metrics"
	"github.com/mahitss/solguard/gateway/internal/ratelimit"
)

const (
	validJSONPayload     = `{"snapshot":{"signer_pubkey":"SignerPubkey111111111111111111111111111111","pre_sol_lamports":1000000,"post_sol_lamports":999000,"has_incoming_asset_swap":false,"instructions":[],"cpi_calls":[],"closed_token_accounts":[]},"allowlist":[]}`
	validDecodePayload   = `{"tx_base64":"AQIDBA==","allowlist":["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"]}`
	cleanReport          = `{"score":0,"severity":"Safe","findings":[]}`
	criticalReport       = `{"score":70,"severity":"CriticalBlock","findings":[{"rule_id":"FULL_SOL_DRAIN","title":"Severe SOL drain","score_impact":70,"reason":"Signer SOL balance would drop from 1000000 to 0 lamports."}]}`
	decodeCriticalReport = `{"score":80,"severity":"CriticalBlock","findings":[{"rule_id":"SET_AUTHORITY_UNAUTHORIZED","title":"Unauthorized authority change","score_impact":80,"reason":"SetAuthority targets an unauthorized authority."}]}`
)

type capturedRequest struct {
	method      string
	path        string
	contentType string
	body        []byte
}

func newTestGateway(engineURL string, timeout time.Duration, limiter *ratelimit.Limiter, allowedOrigin string) *gateway {
	if limiter == nil {
		limiter = ratelimit.New(1000, time.Minute)
	}
	client, err := engine.New(engineURL, timeout)
	if err != nil {
		// Tests only pass valid httptest URLs; keep the helper total without
		// panicking in a goroutine.
		client = engine.NewDefault()
	}
	return newGateway(gatewayConfig{
		Engine:        client,
		Limiter:       limiter,
		AllowedOrigin: allowedOrigin,
	})
}

func newTestGatewayServer(t *testing.T, gw *gateway) *httptest.Server {
	t.Helper()
	server := httptest.NewServer(gw.routes())
	t.Cleanup(server.Close)
	return server
}

func newTestHTTPClient() *http.Client {
	return &http.Client{Timeout: 5 * time.Second}
}

func doJSONRequest(t *testing.T, client *http.Client, method, url, body, origin string) (*http.Response, []byte) {
	t.Helper()
	var reader io.Reader
	if body != "" {
		reader = strings.NewReader(body)
	}
	request, err := http.NewRequest(method, url, reader)
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	if method == http.MethodPost {
		request.Header.Set("Content-Type", "application/json")
	}
	if origin != "" {
		request.Header.Set("Origin", origin)
	}
	response, err := client.Do(request)
	if err != nil {
		t.Fatalf("%s %s: %v", method, url, err)
	}
	defer response.Body.Close()
	responseBody, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatalf("read response body: %v", err)
	}
	return response, responseBody
}

func decodeErrorBody(t *testing.T, body []byte) errorBody {
	t.Helper()
	var envelope errorEnvelope
	if err := json.Unmarshal(body, &envelope); err != nil {
		t.Fatalf("error response is not JSON: %v (body=%q)", err, body)
	}
	if envelope.Error.Code == "" {
		t.Fatalf("error.code is empty (body=%q)", body)
	}
	if envelope.Error.Message == "" {
		t.Fatalf("error.message is empty (body=%q)", body)
	}
	return envelope.Error
}

func assertErrorResponse(t *testing.T, response *http.Response, body []byte, wantStatus int, wantCode string) errorBody {
	t.Helper()
	if response.StatusCode != wantStatus {
		t.Fatalf("status = %d, want %d (body=%s)", response.StatusCode, wantStatus, body)
	}
	if got := response.Header.Get("Content-Type"); got != "application/json" {
		t.Fatalf("Content-Type = %q, want application/json", got)
	}
	errorPayload := decodeErrorBody(t, body)
	if errorPayload.Code != wantCode {
		t.Fatalf("error.code = %q, want %q (body=%s)", errorPayload.Code, wantCode, body)
	}
	return errorPayload
}

func assertNoInternalLeak(t *testing.T, body []byte) {
	t.Helper()
	text := string(body)
	for _, forbidden := range []string{
		"goroutine",
		".go:",
		"panic:",
		"stack trace",
		"dial tcp",
		"127.0.0.1",
		"/srv/",
		"/internal/",
	} {
		if strings.Contains(text, forbidden) {
			t.Fatalf("response leaked %q: %s", forbidden, text)
		}
	}
}

func TestHealth(t *testing.T) {
	var healthHits atomic.Int64
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet || r.URL.Path != "/health" {
			t.Errorf("engine request = %s %s, want GET /health", r.Method, r.URL.Path)
		}
		healthHits.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"service":"solguard-engine","version":"0.1.0","status":"ok"}`))
	}))
	defer mock.Close()

	gw := newTestGateway(mock.URL, time.Second, nil, "")
	gatewayServer := newTestGatewayServer(t, gw)
	response, body := doJSONRequest(t, newTestHTTPClient(), http.MethodGet, gatewayServer.URL+"/health", "", "")

	if response.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", response.StatusCode)
	}
	if got := response.Header.Get("Content-Type"); got != "application/json" {
		t.Fatalf("Content-Type = %q, want application/json", got)
	}

	var payload healthResponse
	if err := json.Unmarshal(body, &payload); err != nil {
		t.Fatalf("decode health: %v", err)
	}
	if payload.Service != serviceName {
		t.Errorf("service = %q, want %q", payload.Service, serviceName)
	}
	if payload.Status != "ok" {
		t.Errorf("status = %q, want ok", payload.Status)
	}
	if payload.Engine != "ok" {
		t.Errorf("engine = %q, want ok", payload.Engine)
	}
	if healthHits.Load() != 1 {
		t.Errorf("engine health hits = %d, want 1", healthHits.Load())
	}
}

func TestDefaultMuxHealth(t *testing.T) {
	request := httptest.NewRequest(http.MethodGet, "/health", nil)
	recorder := httptest.NewRecorder()

	newMux().ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusOK)
	}
	if got := recorder.Header().Get("Content-Type"); got != "application/json" {
		t.Fatalf("Content-Type = %q, want application/json", got)
	}
	var body healthResponse
	if err := json.Unmarshal(recorder.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if body.Service != serviceName || body.Status != "ok" {
		t.Fatalf("health = %+v, want service %q with status ok", body, serviceName)
	}
}

func TestHealthRemainsLiveWhenEngineUnavailable(t *testing.T) {
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {}))
	mockURL := mock.URL
	mock.Close()

	gw := newTestGateway(mockURL, 100*time.Millisecond, nil, "")
	gatewayServer := newTestGatewayServer(t, gw)
	response, body := doJSONRequest(t, newTestHTTPClient(), http.MethodGet, gatewayServer.URL+"/health", "", "")

	if response.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", response.StatusCode)
	}
	var payload healthResponse
	if err := json.Unmarshal(body, &payload); err != nil {
		t.Fatalf("decode health: %v", err)
	}
	if payload.Status != "ok" {
		t.Fatalf("gateway status = %q, want ok", payload.Status)
	}
	if payload.Engine != "unavailable" {
		t.Fatalf("engine status = %q, want unavailable", payload.Engine)
	}
}

func TestHealthRejectsNonGET(t *testing.T) {
	gw := newTestGateway("http://127.0.0.1:1", time.Second, nil, "")
	request := httptest.NewRequest(http.MethodPost, "/health", nil)
	recorder := httptest.NewRecorder()
	gw.routes().ServeHTTP(recorder, request)

	if recorder.Code != http.StatusMethodNotAllowed {
		t.Fatalf("status = %d, want 405", recorder.Code)
	}
	if got := recorder.Header().Get("Allow"); got != http.MethodGet {
		t.Fatalf("Allow = %q, want GET", got)
	}
	assertErrorResponse(t, recorder.Result(), recorder.Body.Bytes(), http.StatusMethodNotAllowed, "method_not_allowed")
}

func TestSimulateHappyPath(t *testing.T) {
	cases := []struct {
		name         string
		payload      string
		report       string
		wantScore    string
		wantSeverity string
	}{
		{
			name:         "clean Safe report",
			payload:      validJSONPayload,
			report:       cleanReport,
			wantScore:    `"score":0`,
			wantSeverity: `"severity":"Safe"`,
		},
		{
			name:         "CriticalBlock report",
			payload:      validJSONPayload,
			report:       criticalReport,
			wantScore:    `"score":70`,
			wantSeverity: `"severity":"CriticalBlock"`,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			received := make(chan capturedRequest, 1)
			mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				body, _ := io.ReadAll(r.Body)
				received <- capturedRequest{
					method:      r.Method,
					path:        r.URL.Path,
					contentType: r.Header.Get("Content-Type"),
					body:        body,
				}
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(tc.report))
			}))
			defer mock.Close()

			gw := newTestGateway(mock.URL, time.Second, nil, "")
			gatewayServer := newTestGatewayServer(t, gw)
			response, body := doJSONRequest(t, newTestHTTPClient(), http.MethodPost, gatewayServer.URL+"/v1/simulate", tc.payload, "")

			if response.StatusCode != http.StatusOK {
				t.Fatalf("status = %d, want 200 (body=%s)", response.StatusCode, body)
			}
			if got := response.Header.Get("Content-Type"); got != "application/json" {
				t.Fatalf("Content-Type = %q, want application/json", got)
			}
			if string(body) != tc.report {
				t.Fatalf("body = %q, want exact report %q", body, tc.report)
			}
			if !strings.Contains(string(body), tc.wantScore) || !strings.Contains(string(body), tc.wantSeverity) {
				t.Fatalf("report body missing %s/%s: %s", tc.wantScore, tc.wantSeverity, body)
			}

			select {
			case captured := <-received:
				if captured.method != http.MethodPost {
					t.Errorf("engine method = %q, want POST", captured.method)
				}
				if captured.path != "/evaluate" {
					t.Errorf("engine path = %q, want /evaluate", captured.path)
				}
				if captured.contentType != "application/json" {
					t.Errorf("engine Content-Type = %q, want application/json", captured.contentType)
				}
				if string(captured.body) != tc.payload {
					t.Errorf("engine body = %q, want %q", captured.body, tc.payload)
				}
			case <-time.After(time.Second):
				t.Fatal("mock engine did not receive the forwarded request")
			}
		})
	}
}

func TestSimulateForwardsEngineStructuredError(t *testing.T) {
	const engineError = `{"error":{"code":"invalid_json","message":"Request body is not valid JSON for EvaluateRequest."}}`
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(engineError))
	}))
	defer mock.Close()

	gw := newTestGateway(mock.URL, time.Second, nil, "")
	gatewayServer := newTestGatewayServer(t, gw)
	response, body := doJSONRequest(t, newTestHTTPClient(), http.MethodPost, gatewayServer.URL+"/v1/simulate", `{}`, "")

	if response.StatusCode != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", response.StatusCode)
	}
	if string(body) != engineError {
		t.Fatalf("body = %q, want exact engine error %q", body, engineError)
	}
}

func TestSimulateRejectsOversizedBody(t *testing.T) {
	oversizedBody := append([]byte(validJSONPayload), bytes.Repeat([]byte(" "), maxRequestBodyBytes)...)
	if len(oversizedBody) <= maxRequestBodyBytes {
		t.Fatalf("test body length = %d, want > %d", len(oversizedBody), maxRequestBodyBytes)
	}

	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		t.Error("engine should not be called for an oversized request")
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer mock.Close()

	t.Run("declared Content-Length", func(t *testing.T) {
		gw := newTestGateway(mock.URL, time.Second, nil, "")
		request := httptest.NewRequest(http.MethodPost, "/v1/simulate", bytes.NewReader(oversizedBody))
		request.Header.Set("Content-Type", "application/json")
		recorder := httptest.NewRecorder()

		gw.routes().ServeHTTP(recorder, request)

		if got := request.ContentLength; got <= maxRequestBodyBytes {
			t.Fatalf("test setup: ContentLength = %d, want > %d", got, maxRequestBodyBytes)
		}
		assertErrorResponse(t, recorder.Result(), recorder.Body.Bytes(), http.StatusRequestEntityTooLarge, "payload_too_large")
	})

	t.Run("unknown Content-Length uses MaxBytesReader", func(t *testing.T) {
		gw := newTestGateway(mock.URL, time.Second, nil, "")
		request := httptest.NewRequest(http.MethodPost, "/v1/simulate", io.NopCloser(bytes.NewReader(oversizedBody)))
		request.ContentLength = -1
		request.Header.Set("Content-Type", "application/json")
		recorder := httptest.NewRecorder()

		gw.routes().ServeHTTP(recorder, request)

		assertErrorResponse(t, recorder.Result(), recorder.Body.Bytes(), http.StatusRequestEntityTooLarge, "payload_too_large")
	})
}

func TestSimulateAcceptsExactSizeLimit(t *testing.T) {
	body := append([]byte(validJSONPayload), bytes.Repeat([]byte(" "), maxRequestBodyBytes-len(validJSONPayload))...)
	if len(body) != maxRequestBodyBytes {
		t.Fatalf("test body length = %d, want %d", len(body), maxRequestBodyBytes)
	}

	receivedLen := make(chan int, 1)
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		payload, _ := io.ReadAll(r.Body)
		receivedLen <- len(payload)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(cleanReport))
	}))
	defer mock.Close()

	gw := newTestGateway(mock.URL, time.Second, nil, "")
	request := httptest.NewRequest(http.MethodPost, "/v1/simulate", bytes.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()

	gw.routes().ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body=%s)", recorder.Code, recorder.Body.Bytes())
	}
	if string(recorder.Body.Bytes()) != cleanReport {
		t.Fatalf("body = %q, want %q", recorder.Body.Bytes(), cleanReport)
	}
	select {
	case got := <-receivedLen:
		if got != maxRequestBodyBytes {
			t.Fatalf("forwarded body length = %d, want %d", got, maxRequestBodyBytes)
		}
	case <-time.After(time.Second):
		t.Fatal("mock engine did not receive exact-limit payload")
	}
}

func TestSimulateRejectsMalformedJSON(t *testing.T) {
	cases := map[string]string{
		"truncated":        `{"snapshot":`,
		"invalid-token":    `{not-json}`,
		"array":            `[]`,
		"null":             `null`,
		"string":           `"hello"`,
		"trailing-garbage": `{"snapshot":{}} trailing`,
		"empty":            ``,
	}

	for name, payload := range cases {
		t.Run(name, func(t *testing.T) {
			var engineHits atomic.Int64
			mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				engineHits.Add(1)
				w.WriteHeader(http.StatusInternalServerError)
			}))
			defer mock.Close()

			gw := newTestGateway(mock.URL, time.Second, nil, "")
			request := httptest.NewRequest(http.MethodPost, "/v1/simulate", strings.NewReader(payload))
			request.Header.Set("Content-Type", "application/json")
			recorder := httptest.NewRecorder()

			gw.routes().ServeHTTP(recorder, request)

			assertErrorResponse(t, recorder.Result(), recorder.Body.Bytes(), http.StatusBadRequest, "invalid_json")
			if engineHits.Load() != 0 {
				t.Fatalf("engine hits = %d, want 0", engineHits.Load())
			}
		})
	}
}

func TestSimulateRejectsWrongMethods(t *testing.T) {
	var engineHits atomic.Int64
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		engineHits.Add(1)
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer mock.Close()

	gw := newTestGateway(mock.URL, time.Second, nil, "")
	gatewayServer := newTestGatewayServer(t, gw)

	for _, method := range []string{http.MethodGet, http.MethodPut, http.MethodDelete, http.MethodPatch, http.MethodOptions} {
		t.Run(method, func(t *testing.T) {
			response, body := doJSONRequest(t, newTestHTTPClient(), method, gatewayServer.URL+"/v1/simulate", "", "")
			assertErrorResponse(t, response, body, http.StatusMethodNotAllowed, "method_not_allowed")
			if got := response.Header.Get("Allow"); got != http.MethodPost {
				t.Fatalf("Allow = %q, want POST", got)
			}
		})
	}

	if engineHits.Load() != 0 {
		t.Fatalf("engine hits = %d, want 0", engineHits.Load())
	}
}

func TestSimulateEngineUnreachableReturns502(t *testing.T) {
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {}))
	mockURL := mock.URL
	mock.Close()

	gw := newTestGateway(mockURL, 500*time.Millisecond, nil, "")
	gatewayServer := newTestGatewayServer(t, gw)
	response, body := doJSONRequest(t, newTestHTTPClient(), http.MethodPost, gatewayServer.URL+"/v1/simulate", validJSONPayload, "")

	assertErrorResponse(t, response, body, http.StatusBadGateway, "engine_unavailable")
	assertNoInternalLeak(t, body)
}

func TestSimulateEngineTimeoutReturns504(t *testing.T) {
	mock := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		select {
		case <-r.Context().Done():
		case <-time.After(300 * time.Millisecond):
		}
	}))
	defer mock.Close()

	gw := newTestGateway(mock.URL, 40*time.Millisecond, nil, "")
	gatewayServer := newTestGatewayServer(t, gw)
	start := time.Now()
	response, body := doJSONRequest(t, newTestHTTPClient(), http.MethodPost, gatewayServer.URL+"/v1/simulate", validJSONPayload, "")
	elapsed := time.Since(start)

	assertErrorResponse(t, response, body, http.StatusGatewayTimeout, "engine_timeout")
	assertNoInternalLeak(t, body)
	if elapsed > time.Second {
		t.Fatalf("gateway timeout response took %v, want well under 1s", elapsed)
	}
}

func TestSimulateRateLimiterReturns429WithRetryAfter(t *testing.T) {
	var engineHits atomic.Int64
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		engineHits.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(cleanReport))
	}))
	defer mock.Close()

	limiter := ratelimit.New(2, time.Minute)
	gw := newTestGateway(mock.URL, time.Second, limiter, "")
	gatewayServer := newTestGatewayServer(t, gw)
	client := newTestHTTPClient()

	for i := range 2 {
		response, body := doJSONRequest(t, client, http.MethodPost, gatewayServer.URL+"/v1/simulate", validJSONPayload, "")
		if response.StatusCode != http.StatusOK {
			t.Fatalf("request %d status = %d, want 200 (body=%s)", i+1, response.StatusCode, body)
		}
		if string(body) != cleanReport {
			t.Fatalf("request %d body = %q, want %q", i+1, body, cleanReport)
		}
	}

	response, body := doJSONRequest(t, client, http.MethodPost, gatewayServer.URL+"/v1/simulate", validJSONPayload, "")
	assertErrorResponse(t, response, body, http.StatusTooManyRequests, "rate_limited")
	assertNoInternalLeak(t, body)

	retryAfter := response.Header.Get("Retry-After")
	if retryAfter == "" {
		t.Fatal("Retry-After header is missing")
	}
	seconds, err := strconv.Atoi(retryAfter)
	if err != nil || seconds < 1 || seconds > 60 {
		t.Fatalf("Retry-After = %q, want integer seconds in [1,60]", retryAfter)
	}
	if engineHits.Load() != 2 {
		t.Fatalf("engine hits = %d, want 2 (rate-limited request must not be forwarded)", engineHits.Load())
	}
}

func TestSimulateEngineInvalidResponseIsCleanBadGateway(t *testing.T) {
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain")
		_, _ = w.Write([]byte("panic: runtime error: invalid memory address\n/srv/engine/src/main.rs:42\ngoroutine 1 [running]:"))
	}))
	defer mock.Close()

	gw := newTestGateway(mock.URL, time.Second, nil, "")
	gatewayServer := newTestGatewayServer(t, gw)
	response, body := doJSONRequest(t, newTestHTTPClient(), http.MethodPost, gatewayServer.URL+"/v1/simulate", validJSONPayload, "")

	assertErrorResponse(t, response, body, http.StatusBadGateway, "engine_invalid_response")
	assertNoInternalLeak(t, body)
}

func TestSimulateEngineOversizedResponseIsCleanBadGateway(t *testing.T) {
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(bytes.Repeat([]byte("a"), engine.MaxResponseBytes+1))
	}))
	defer mock.Close()

	gw := newTestGateway(mock.URL, time.Second, nil, "")
	gatewayServer := newTestGatewayServer(t, gw)
	response, body := doJSONRequest(t, newTestHTTPClient(), http.MethodPost, gatewayServer.URL+"/v1/simulate", validJSONPayload, "")

	assertErrorResponse(t, response, body, http.StatusBadGateway, "engine_response_too_large")
	assertNoInternalLeak(t, body)
}

func TestDecodeEvaluateHappyPath(t *testing.T) {
	received := make(chan capturedRequest, 1)
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		received <- capturedRequest{
			method:      r.Method,
			path:        r.URL.Path,
			contentType: r.Header.Get("Content-Type"),
			body:        body,
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(decodeCriticalReport))
	}))
	defer mock.Close()

	gw := newTestGateway(mock.URL, time.Second, nil, "")
	gatewayServer := newTestGatewayServer(t, gw)
	response, body := doJSONRequest(t, newTestHTTPClient(), http.MethodPost, gatewayServer.URL+"/v1/decode-evaluate", validDecodePayload, "")

	if response.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body=%s)", response.StatusCode, body)
	}
	if got := response.Header.Get("Content-Type"); got != "application/json" {
		t.Fatalf("Content-Type = %q, want application/json", got)
	}
	if string(body) != decodeCriticalReport {
		t.Fatalf("body = %q, want exact report %q", body, decodeCriticalReport)
	}

	select {
	case captured := <-received:
		if captured.method != http.MethodPost {
			t.Errorf("engine method = %q, want POST", captured.method)
		}
		if captured.path != "/decode-evaluate" {
			t.Errorf("engine path = %q, want /decode-evaluate", captured.path)
		}
		if captured.contentType != "application/json" {
			t.Errorf("engine Content-Type = %q, want application/json", captured.contentType)
		}
		if string(captured.body) != validDecodePayload {
			t.Errorf("engine body = %q, want %q", captured.body, validDecodePayload)
		}
	case <-time.After(time.Second):
		t.Fatal("mock engine did not receive the forwarded decode request")
	}
}

func TestDecodeEvaluateForwardsEngineStructured400(t *testing.T) {
	const engineError = `{"error":{"code":"invalid_base64","message":"Transaction payload is not valid base64."}}`
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/decode-evaluate" {
			t.Errorf("engine path = %q, want /decode-evaluate", r.URL.Path)
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(engineError))
	}))
	defer mock.Close()

	gw := newTestGateway(mock.URL, time.Second, nil, "")
	gatewayServer := newTestGatewayServer(t, gw)
	response, body := doJSONRequest(t, newTestHTTPClient(), http.MethodPost, gatewayServer.URL+"/v1/decode-evaluate", validDecodePayload, "")

	assertErrorResponse(t, response, body, http.StatusBadRequest, "invalid_base64")
	if string(body) != engineError {
		t.Fatalf("body = %q, want exact engine error %q", body, engineError)
	}
}

func TestDecodeEvaluateRejectsMalformedJSON(t *testing.T) {
	cases := map[string]string{
		"truncated":        `{"tx_base64":`,
		"invalid-token":    `{not-json}`,
		"array":            `[]`,
		"null":             `null`,
		"string":           `"hello"`,
		"trailing-garbage": `{"tx_base64":"AQID"} trailing`,
		"empty":            ``,
	}

	for name, payload := range cases {
		t.Run(name, func(t *testing.T) {
			var engineHits atomic.Int64
			mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				engineHits.Add(1)
				w.WriteHeader(http.StatusInternalServerError)
			}))
			defer mock.Close()

			gw := newTestGateway(mock.URL, time.Second, nil, "")
			request := httptest.NewRequest(http.MethodPost, "/v1/decode-evaluate", strings.NewReader(payload))
			request.Header.Set("Content-Type", "application/json")
			recorder := httptest.NewRecorder()

			gw.routes().ServeHTTP(recorder, request)

			assertErrorResponse(t, recorder.Result(), recorder.Body.Bytes(), http.StatusBadRequest, "invalid_json")
			if engineHits.Load() != 0 {
				t.Fatalf("engine hits = %d, want 0", engineHits.Load())
			}
		})
	}
}

func TestDecodeEvaluateRejectsWrongMethods(t *testing.T) {
	var engineHits atomic.Int64
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		engineHits.Add(1)
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer mock.Close()

	gw := newTestGateway(mock.URL, time.Second, nil, "")
	gatewayServer := newTestGatewayServer(t, gw)

	for _, method := range []string{http.MethodGet, http.MethodPut, http.MethodDelete, http.MethodPatch, http.MethodOptions} {
		t.Run(method, func(t *testing.T) {
			response, body := doJSONRequest(t, newTestHTTPClient(), method, gatewayServer.URL+"/v1/decode-evaluate", "", "")
			assertErrorResponse(t, response, body, http.StatusMethodNotAllowed, "method_not_allowed")
			if got := response.Header.Get("Allow"); got != http.MethodPost {
				t.Fatalf("Allow = %q, want POST", got)
			}
		})
	}

	if engineHits.Load() != 0 {
		t.Fatalf("engine hits = %d, want 0", engineHits.Load())
	}
}

func TestDecodeEvaluateRejectsOversizedBody(t *testing.T) {
	oversizedBody := append([]byte(validDecodePayload), bytes.Repeat([]byte(" "), maxRequestBodyBytes)...)
	if len(oversizedBody) <= maxRequestBodyBytes {
		t.Fatalf("test body length = %d, want > %d", len(oversizedBody), maxRequestBodyBytes)
	}

	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		t.Error("engine should not be called for an oversized request")
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer mock.Close()

	t.Run("declared Content-Length", func(t *testing.T) {
		gw := newTestGateway(mock.URL, time.Second, nil, "")
		request := httptest.NewRequest(http.MethodPost, "/v1/decode-evaluate", bytes.NewReader(oversizedBody))
		request.Header.Set("Content-Type", "application/json")
		recorder := httptest.NewRecorder()

		gw.routes().ServeHTTP(recorder, request)

		if got := request.ContentLength; got <= maxRequestBodyBytes {
			t.Fatalf("test setup: ContentLength = %d, want > %d", got, maxRequestBodyBytes)
		}
		assertErrorResponse(t, recorder.Result(), recorder.Body.Bytes(), http.StatusRequestEntityTooLarge, "payload_too_large")
	})

	t.Run("unknown Content-Length uses MaxBytesReader", func(t *testing.T) {
		gw := newTestGateway(mock.URL, time.Second, nil, "")
		request := httptest.NewRequest(http.MethodPost, "/v1/decode-evaluate", io.NopCloser(bytes.NewReader(oversizedBody)))
		request.ContentLength = -1
		request.Header.Set("Content-Type", "application/json")
		recorder := httptest.NewRecorder()

		gw.routes().ServeHTTP(recorder, request)

		assertErrorResponse(t, recorder.Result(), recorder.Body.Bytes(), http.StatusRequestEntityTooLarge, "payload_too_large")
	})
}

func TestDecodeEvaluateRateLimiterReturns429WithRetryAfter(t *testing.T) {
	var engineHits atomic.Int64
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		engineHits.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(cleanReport))
	}))
	defer mock.Close()

	limiter := ratelimit.New(2, time.Minute)
	gw := newTestGateway(mock.URL, time.Second, limiter, "")
	gatewayServer := newTestGatewayServer(t, gw)
	client := newTestHTTPClient()

	for i := range 2 {
		response, body := doJSONRequest(t, client, http.MethodPost, gatewayServer.URL+"/v1/decode-evaluate", validDecodePayload, "")
		if response.StatusCode != http.StatusOK {
			t.Fatalf("request %d status = %d, want 200 (body=%s)", i+1, response.StatusCode, body)
		}
		if string(body) != cleanReport {
			t.Fatalf("request %d body = %q, want %q", i+1, body, cleanReport)
		}
	}

	response, body := doJSONRequest(t, client, http.MethodPost, gatewayServer.URL+"/v1/decode-evaluate", validDecodePayload, "")
	assertErrorResponse(t, response, body, http.StatusTooManyRequests, "rate_limited")
	assertNoInternalLeak(t, body)

	retryAfter := response.Header.Get("Retry-After")
	if retryAfter == "" {
		t.Fatal("Retry-After header is missing")
	}
	seconds, err := strconv.Atoi(retryAfter)
	if err != nil || seconds < 1 || seconds > 60 {
		t.Fatalf("Retry-After = %q, want integer seconds in [1,60]", retryAfter)
	}
	if engineHits.Load() != 2 {
		t.Fatalf("engine hits = %d, want 2 (rate-limited request must not be forwarded)", engineHits.Load())
	}
}

func TestDecodeEvaluateEngineUnreachableReturns502(t *testing.T) {
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {}))
	mockURL := mock.URL
	mock.Close()

	gw := newTestGateway(mockURL, 500*time.Millisecond, nil, "")
	gatewayServer := newTestGatewayServer(t, gw)
	response, body := doJSONRequest(t, newTestHTTPClient(), http.MethodPost, gatewayServer.URL+"/v1/decode-evaluate", validDecodePayload, "")

	assertErrorResponse(t, response, body, http.StatusBadGateway, "engine_unavailable")
	assertNoInternalLeak(t, body)
}

func TestDecodeEvaluateEngineTimeoutReturns504(t *testing.T) {
	mock := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		select {
		case <-r.Context().Done():
		case <-time.After(300 * time.Millisecond):
		}
	}))
	defer mock.Close()

	gw := newTestGateway(mock.URL, 40*time.Millisecond, nil, "")
	gatewayServer := newTestGatewayServer(t, gw)
	start := time.Now()
	response, body := doJSONRequest(t, newTestHTTPClient(), http.MethodPost, gatewayServer.URL+"/v1/decode-evaluate", validDecodePayload, "")
	elapsed := time.Since(start)

	assertErrorResponse(t, response, body, http.StatusGatewayTimeout, "engine_timeout")
	assertNoInternalLeak(t, body)
	if elapsed > time.Second {
		t.Fatalf("gateway timeout response took %v, want well under 1s", elapsed)
	}
}

func TestDecodeEvaluateUsesConfiguredCORS(t *testing.T) {
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(cleanReport))
	}))
	defer mock.Close()

	const allowedOrigin = "https://app.example"
	gw := newTestGateway(mock.URL, time.Second, nil, allowedOrigin)
	gatewayServer := newTestGatewayServer(t, gw)
	client := newTestHTTPClient()

	response, body := doJSONRequest(t, client, http.MethodPost, gatewayServer.URL+"/v1/decode-evaluate", validDecodePayload, allowedOrigin)
	if response.StatusCode != http.StatusOK {
		t.Fatalf("matching-origin status = %d, want 200 (body=%s)", response.StatusCode, body)
	}
	if got := response.Header.Get("Access-Control-Allow-Origin"); got != allowedOrigin {
		t.Fatalf("Access-Control-Allow-Origin = %q, want %q", got, allowedOrigin)
	}

	preflight, err := http.NewRequest(http.MethodOptions, gatewayServer.URL+"/v1/decode-evaluate", nil)
	if err != nil {
		t.Fatalf("new preflight request: %v", err)
	}
	preflight.Header.Set("Origin", allowedOrigin)
	preflight.Header.Set("Access-Control-Request-Method", http.MethodPost)
	preflight.Header.Set("Access-Control-Request-Headers", "Content-Type")
	preflightResponse, err := client.Do(preflight)
	if err != nil {
		t.Fatalf("preflight request: %v", err)
	}
	defer preflightResponse.Body.Close()

	if preflightResponse.StatusCode != http.StatusNoContent {
		t.Fatalf("preflight status = %d, want 204", preflightResponse.StatusCode)
	}
	if got := preflightResponse.Header.Get("Access-Control-Allow-Origin"); got != allowedOrigin {
		t.Fatalf("preflight Access-Control-Allow-Origin = %q, want %q", got, allowedOrigin)
	}
}

func sha256Hex(value string) string {
	sum := sha256.Sum256([]byte(value))
	return hex.EncodeToString(sum[:])
}

func isGeneratedRequestID(value string) bool {
	if len(value) != 32 {
		return false
	}
	for _, char := range value {
		if !((char >= '0' && char <= '9') || (char >= 'a' && char <= 'f')) {
			return false
		}
	}
	return true
}

func newTestEngineClient(t *testing.T, engineURL string) *engine.Client {
	t.Helper()
	client, err := engine.New(engineURL, time.Second)
	if err != nil {
		t.Fatalf("engine.New(%q): %v", engineURL, err)
	}
	return client
}

func newAuthGateway(t *testing.T, engineURL, keysRaw string, allowedOrigin string, logWriter io.Writer) *gateway {
	t.Helper()
	authenticator, err := auth.Parse(keysRaw)
	if err != nil {
		t.Fatalf("auth.Parse: %v", err)
	}
	return newGateway(gatewayConfig{
		Engine:        newTestEngineClient(t, engineURL),
		Limiter:       ratelimit.New(1000, time.Minute),
		AllowedOrigin: allowedOrigin,
		Auth:          authenticator,
		LogWriter:     logWriter,
	})
}

func doRequestWithKey(
	t *testing.T,
	client *http.Client,
	method, url, body, apiKey, requestID, origin string,
) (*http.Response, []byte) {
	t.Helper()
	var reader io.Reader
	if body != "" {
		reader = strings.NewReader(body)
	}
	request, err := http.NewRequest(method, url, reader)
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	if method == http.MethodPost {
		request.Header.Set("Content-Type", "application/json")
	}
	if apiKey != "" {
		request.Header.Set("X-API-Key", apiKey)
	}
	if requestID != "" {
		request.Header.Set("X-Request-ID", requestID)
	}
	if origin != "" {
		request.Header.Set("Origin", origin)
	}
	response, err := client.Do(request)
	if err != nil {
		t.Fatalf("%s %s: %v", method, url, err)
	}
	defer response.Body.Close()
	responseBody, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatalf("read response body: %v", err)
	}
	return response, responseBody
}

func decodeRequestLogs(t *testing.T, logBuffer *bytes.Buffer) []map[string]any {
	t.Helper()
	raw := strings.TrimSuffix(logBuffer.String(), "\n")
	if raw == "" {
		return nil
	}
	lines := strings.Split(raw, "\n")
	entries := make([]map[string]any, 0, len(lines))
	for i, line := range lines {
		var entry map[string]any
		if err := json.Unmarshal([]byte(line), &entry); err != nil {
			t.Fatalf("request log line %d is not valid JSON: %v (line=%q)", i+1, err, line)
		}
		entries = append(entries, entry)
	}
	return entries
}

func assertRequestLogEntry(
	t *testing.T,
	entry map[string]any,
	wantMethod, wantPath string,
	wantStatus int,
	wantRequestID string,
) {
	t.Helper()
	if len(entry) != 5 {
		t.Fatalf("log entry has %d fields (%v), want exactly method, path, status, duration_ms, request_id", len(entry), entry)
	}
	if got := entry["method"]; got != wantMethod {
		t.Fatalf("log method = %v, want %q", got, wantMethod)
	}
	if got := entry["path"]; got != wantPath {
		t.Fatalf("log path = %v, want %q", got, wantPath)
	}
	status, ok := entry["status"].(float64)
	if !ok || int(status) != wantStatus {
		t.Fatalf("log status = %v, want %d", entry["status"], wantStatus)
	}
	duration, ok := entry["duration_ms"].(float64)
	if !ok || duration < 0 {
		t.Fatalf("log duration_ms = %v, want a non-negative number", entry["duration_ms"])
	}
	if got := entry["request_id"]; got != wantRequestID {
		t.Fatalf("log request_id = %v, want %q", got, wantRequestID)
	}
}

func TestAPIKeyAuthRejectsMissingAndInvalidKeys(t *testing.T) {
	var engineHits atomic.Int64
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.URL.Path == "/health" {
			_, _ = w.Write([]byte(`{"status":"ok"}`))
			return
		}
		engineHits.Add(1)
		_, _ = w.Write([]byte(cleanReport))
	}))
	defer mock.Close()

	gw := newAuthGateway(t, mock.URL, sha256Hex("valid-api-key"), "", io.Discard)
	gatewayServer := newTestGatewayServer(t, gw)
	client := newTestHTTPClient()

	protectedRoutes := []struct {
		path    string
		payload string
	}{
		{path: "/v1/simulate", payload: validJSONPayload},
		{path: "/v1/decode-evaluate", payload: validDecodePayload},
	}

	for _, route := range protectedRoutes {
		for name, apiKey := range map[string]string{
			"missing":     "",
			"invalid":     "wrong-api-key",
			"empty-value": "   ",
		} {
			t.Run(route.path+"/"+name, func(t *testing.T) {
				origin := ""
				if name == "invalid" {
					origin = "https://app.example"
				}
				response, body := doRequestWithKey(t, client, http.MethodPost, gatewayServer.URL+route.path, route.payload, apiKey, "", origin)
				assertErrorResponse(t, response, body, http.StatusUnauthorized, "unauthorized")
				if got := response.Header.Get("X-Request-ID"); !isGeneratedRequestID(got) {
					t.Fatalf("X-Request-ID = %q, want generated 32-char hex id", got)
				}
				if strings.Contains(string(body), apiKey) && apiKey != "" {
					t.Fatalf("401 body leaked the presented API key: %s", body)
				}
			})
		}
	}

	t.Run("auth rejects before body validation", func(t *testing.T) {
		response, body := doRequestWithKey(t, client, http.MethodPost, gatewayServer.URL+"/v1/simulate", `{`, "", "", "")
		assertErrorResponse(t, response, body, http.StatusUnauthorized, "unauthorized")
	})

	if engineHits.Load() != 0 {
		t.Fatalf("engine hits = %d, want 0 for unauthenticated requests", engineHits.Load())
	}

	t.Run("health remains unauthenticated", func(t *testing.T) {
		response, body := doJSONRequest(t, client, http.MethodGet, gatewayServer.URL+"/health", "", "")
		if response.StatusCode != http.StatusOK {
			t.Fatalf("health status = %d, want 200 (body=%s)", response.StatusCode, body)
		}
		var payload healthResponse
		if err := json.Unmarshal(body, &payload); err != nil {
			t.Fatalf("health body is not JSON: %v (body=%q)", err, body)
		}
		if payload.Status != "ok" {
			t.Fatalf("health status payload = %q, want ok", payload.Status)
		}
		if got := response.Header.Get("X-Request-ID"); !isGeneratedRequestID(got) {
			t.Fatalf("health X-Request-ID = %q, want generated 32-char hex id", got)
		}
	})
}

func TestAPIKeyAuthAcceptsValidConfiguredKeys(t *testing.T) {
	const (
		firstKey  = "first-valid-api-key"
		secondKey = "second-valid-api-key"
	)
	var engineHits atomic.Int64
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		engineHits.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(cleanReport))
	}))
	defer mock.Close()

	keys := sha256Hex(firstKey) + "," + sha256Hex(secondKey)
	gw := newAuthGateway(t, mock.URL, keys, "", io.Discard)
	gatewayServer := newTestGatewayServer(t, gw)
	client := newTestHTTPClient()

	routes := []struct {
		path    string
		payload string
	}{
		{path: "/v1/simulate", payload: validJSONPayload},
		{path: "/v1/decode-evaluate", payload: validDecodePayload},
	}

	for _, apiKey := range []string{firstKey, secondKey} {
		for _, route := range routes {
			t.Run(apiKey+"/"+route.path, func(t *testing.T) {
				response, body := doRequestWithKey(t, client, http.MethodPost, gatewayServer.URL+route.path, route.payload, apiKey, "client-request-123", "")
				if response.StatusCode != http.StatusOK {
					t.Fatalf("status = %d, want 200 (body=%s)", response.StatusCode, body)
				}
				if string(body) != cleanReport {
					t.Fatalf("body = %q, want %q", body, cleanReport)
				}
				if got := response.Header.Get("X-Request-ID"); got != "client-request-123" {
					t.Fatalf("X-Request-ID = %q, want preserved client-request-123", got)
				}
			})
		}
	}

	if engineHits.Load() != int64(len(routes)*2) {
		t.Fatalf("engine hits = %d, want %d", engineHits.Load(), len(routes)*2)
	}
}

func TestAPIKeyAuthAllowsCORSPreflightAndAdvertisesAPIKeyHeader(t *testing.T) {
	var engineHits atomic.Int64
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		engineHits.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(cleanReport))
	}))
	defer mock.Close()

	const allowedOrigin = "https://app.example"
	gw := newAuthGateway(t, mock.URL, sha256Hex("valid-api-key"), allowedOrigin, io.Discard)
	gatewayServer := newTestGatewayServer(t, gw)
	client := newTestHTTPClient()

	preflight, err := http.NewRequest(http.MethodOptions, gatewayServer.URL+"/v1/decode-evaluate", nil)
	if err != nil {
		t.Fatalf("new preflight request: %v", err)
	}
	preflight.Header.Set("Origin", allowedOrigin)
	preflight.Header.Set("Access-Control-Request-Method", http.MethodPost)
	preflight.Header.Set("Access-Control-Request-Headers", "Content-Type, X-API-Key")
	response, err := client.Do(preflight)
	if err != nil {
		t.Fatalf("preflight request: %v", err)
	}
	defer response.Body.Close()

	if response.StatusCode != http.StatusNoContent {
		t.Fatalf("preflight status = %d, want 204", response.StatusCode)
	}
	if got := response.Header.Get("Access-Control-Allow-Origin"); got != allowedOrigin {
		t.Fatalf("preflight Access-Control-Allow-Origin = %q, want %q", got, allowedOrigin)
	}
	allowHeaders := response.Header.Get("Access-Control-Allow-Headers")
	for _, header := range []string{"Content-Type", "X-API-Key", "X-Account-ID"} {
		if !strings.Contains(allowHeaders, header) {
			t.Fatalf("Access-Control-Allow-Headers = %q, want %q", allowHeaders, header)
		}
	}
	if got := response.Header.Get("X-Request-ID"); !isGeneratedRequestID(got) {
		t.Fatalf("preflight X-Request-ID = %q, want generated 32-char hex id", got)
	}
	if engineHits.Load() != 0 {
		t.Fatalf("engine hits = %d, want 0 for preflight", engineHits.Load())
	}

	unauthenticated, body := doRequestWithKey(t, client, http.MethodPost, gatewayServer.URL+"/v1/decode-evaluate", validDecodePayload, "", "", allowedOrigin)
	assertErrorResponse(t, unauthenticated, body, http.StatusUnauthorized, "unauthorized")
	if got := unauthenticated.Header.Get("Access-Control-Allow-Origin"); got != allowedOrigin {
		t.Fatalf("401 Access-Control-Allow-Origin = %q, want %q", got, allowedOrigin)
	}
	if engineHits.Load() != 0 {
		t.Fatalf("engine hits = %d, want 0 after rejected request", engineHits.Load())
	}
}

func TestRequestLoggingRecordsSafeStructuredEntry(t *testing.T) {
	const (
		apiKey    = "super-secret-api-key"
		requestID = "req-abc-123"
	)
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(cleanReport))
	}))
	defer mock.Close()

	var logBuffer bytes.Buffer
	gw := newAuthGateway(t, mock.URL, sha256Hex(apiKey), "", &logBuffer)

	request := httptest.NewRequest(http.MethodPost, "/v1/simulate", strings.NewReader(validJSONPayload))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-API-Key", apiKey)
	request.Header.Set("X-Request-ID", requestID)
	recorder := httptest.NewRecorder()

	gw.routes().ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body=%s)", recorder.Code, recorder.Body.String())
	}
	if got := recorder.Header().Get("X-Request-ID"); got != requestID {
		t.Fatalf("X-Request-ID = %q, want %q", got, requestID)
	}

	entries := decodeRequestLogs(t, &logBuffer)
	if len(entries) != 1 {
		t.Fatalf("request log lines = %d, want 1 (logs=%q)", len(entries), logBuffer.String())
	}
	assertRequestLogEntry(t, entries[0], http.MethodPost, "/v1/simulate", http.StatusOK, requestID)

	logs := logBuffer.String()
	if strings.Count(logs, "\n") != 1 {
		t.Fatalf("request log = %q, want exactly one newline-terminated line", logs)
	}
	for _, secret := range []string{apiKey, sha256Hex(apiKey), "SignerPubkey111111111111111111111111111111", "X-API-Key", validJSONPayload} {
		if strings.Contains(logs, secret) {
			t.Fatalf("request log leaked sensitive value %q: %s", secret, logs)
		}
	}
}

func TestRequestLoggingExcludesEngineAuthToken(t *testing.T) {
	const engineToken = "super-secret-engine-token"
	gotToken := make(chan string, 1)
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotToken <- r.Header.Get("X-Engine-Token")
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(cleanReport))
	}))
	defer mock.Close()

	t.Setenv("ENGINE_URL", mock.URL)
	t.Setenv("ENGINE_AUTH_TOKEN", engineToken)
	engineClient, err := engine.NewFromEnv()
	if err != nil {
		t.Fatalf("engine.NewFromEnv: %v", err)
	}

	var logBuffer bytes.Buffer
	gw := newGateway(gatewayConfig{
		Engine:    engineClient,
		Limiter:   ratelimit.New(1000, time.Minute),
		LogWriter: &logBuffer,
	})
	request := httptest.NewRequest(http.MethodPost, "/v1/simulate", strings.NewReader(validJSONPayload))
	request.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()

	gw.routes().ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body=%s)", recorder.Code, recorder.Body.String())
	}
	if token := <-gotToken; token != engineToken {
		t.Fatalf("engine X-Engine-Token = %q, want configured token", token)
	}
	entries := decodeRequestLogs(t, &logBuffer)
	if len(entries) != 1 {
		t.Fatalf("request log lines = %d, want 1", len(entries))
	}
	logs := logBuffer.String()
	for _, forbidden := range []string{engineToken, "X-Engine-Token"} {
		if strings.Contains(logs, forbidden) {
			t.Fatalf("request log leaked %q: %s", forbidden, logs)
		}
	}
}

func TestRequestLoggingCapturesStatusesAcrossRoutes(t *testing.T) {
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.URL.Path == "/health" {
			_, _ = w.Write([]byte(`{"status":"ok"}`))
			return
		}
		_, _ = w.Write([]byte(cleanReport))
	}))
	defer mock.Close()

	var logBuffer bytes.Buffer
	gw := newAuthGateway(t, mock.URL, sha256Hex("valid-api-key"), "", &logBuffer)
	handler := gw.routes()

	requests := []struct {
		method    string
		path      string
		body      string
		apiKey    string
		requestID string
		want      int
	}{
		{method: http.MethodGet, path: "/health", requestID: "health-1", want: http.StatusOK},
		{method: http.MethodPost, path: "/v1/decode-evaluate", body: validDecodePayload, requestID: "unauth-2", want: http.StatusUnauthorized},
		{method: http.MethodGet, path: "/does-not-exist", requestID: "missing-3", want: http.StatusNotFound},
		{method: http.MethodGet, path: "/v1/simulate", requestID: "method-4", want: http.StatusMethodNotAllowed},
		{method: http.MethodPost, path: "/v1/simulate", body: `{`, apiKey: "valid-api-key", requestID: "badjson-5", want: http.StatusBadRequest},
		{method: http.MethodPost, path: "/v1/decode-evaluate", body: validDecodePayload, apiKey: "valid-api-key", requestID: "decode-6", want: http.StatusOK},
	}

	for i, testCase := range requests {
		var reader io.Reader
		if testCase.body != "" {
			reader = strings.NewReader(testCase.body)
		}
		request := httptest.NewRequest(testCase.method, testCase.path, reader)
		if testCase.method == http.MethodPost {
			request.Header.Set("Content-Type", "application/json")
		}
		if testCase.apiKey != "" {
			request.Header.Set("X-API-Key", testCase.apiKey)
		}
		request.Header.Set("X-Request-ID", testCase.requestID)
		recorder := httptest.NewRecorder()

		handler.ServeHTTP(recorder, request)

		if recorder.Code != testCase.want {
			t.Fatalf("request %d %s %s status = %d, want %d (body=%s)", i, testCase.method, testCase.path, recorder.Code, testCase.want, recorder.Body.String())
		}
		if got := recorder.Header().Get("X-Request-ID"); got != testCase.requestID {
			t.Fatalf("request %d X-Request-ID = %q, want %q", i, got, testCase.requestID)
		}
	}

	entries := decodeRequestLogs(t, &logBuffer)
	if len(entries) != len(requests) {
		t.Fatalf("request log lines = %d, want %d", len(entries), len(requests))
	}
	for i, testCase := range requests {
		assertRequestLogEntry(t, entries[i], testCase.method, testCase.path, testCase.want, testCase.requestID)
	}
}

func TestRequestIDPreservedWhenSafeAndRegeneratedWhenInvalid(t *testing.T) {
	var logBuffer bytes.Buffer
	gw := newAuthGateway(t, "http://127.0.0.1:1", "", "", &logBuffer)
	handler := gw.routes()

	const validID = "Trace-ID_123.abc:9"
	validRequest := httptest.NewRequest(http.MethodGet, "/does-not-exist", nil)
	validRequest.Header.Set("X-Request-ID", validID)
	validRecorder := httptest.NewRecorder()
	handler.ServeHTTP(validRecorder, validRequest)
	if got := validRecorder.Header().Get("X-Request-ID"); got != validID {
		t.Fatalf("safe incoming X-Request-ID = %q, want preserved %q", got, validID)
	}

	longID := strings.Repeat("a", 129)
	invalidCases := map[string]string{
		"absent":     "",
		"spaces":     "contains space",
		"newline":    "line\nbreak",
		"quote":      `quote"break`,
		"too-long":   longID,
		"non-ascii":  "request-é",
		"header-sep": "trace;drop",
	}
	for name, candidate := range invalidCases {
		t.Run(name, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodGet, "/does-not-exist", nil)
			if candidate != "" {
				request.Header.Set("X-Request-ID", candidate)
			}
			recorder := httptest.NewRecorder()
			handler.ServeHTTP(recorder, request)

			generated := recorder.Header().Get("X-Request-ID")
			if !isGeneratedRequestID(generated) {
				t.Fatalf("X-Request-ID = %q, want generated 32-char lowercase hex id", generated)
			}
			if generated == candidate {
				t.Fatalf("generated X-Request-ID %q must differ from rejected incoming value", generated)
			}
		})
	}

	entries := decodeRequestLogs(t, &logBuffer)
	wantEntries := 1 + len(invalidCases)
	if len(entries) != wantEntries {
		t.Fatalf("request log lines = %d, want %d (raw logs must stay one line per request)", len(entries), wantEntries)
	}
	assertRequestLogEntry(t, entries[0], http.MethodGet, "/does-not-exist", http.StatusNotFound, validID)
	for i, entry := range entries[1:] {
		requestID, ok := entry["request_id"].(string)
		if !ok || !isGeneratedRequestID(requestID) {
			t.Fatalf("invalid-case log %d request_id = %v, want generated 32-char hex id", i, entry["request_id"])
		}
	}
	if strings.Contains(logBuffer.String(), "line\nbreak") || strings.Contains(logBuffer.String(), "contains space") {
		t.Fatalf("request log retained rejected incoming identifier: %q", logBuffer.String())
	}
}

func TestCORSDisabledByDefault(t *testing.T) {
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(cleanReport))
	}))
	defer mock.Close()

	gw := newTestGateway(mock.URL, time.Second, nil, "")
	gatewayServer := newTestGatewayServer(t, gw)

	response, body := doJSONRequest(t, newTestHTTPClient(), http.MethodPost, gatewayServer.URL+"/v1/simulate", validJSONPayload, "https://app.example")
	if response.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body=%s)", response.StatusCode, body)
	}
	if got := response.Header.Get("Access-Control-Allow-Origin"); got != "" {
		t.Fatalf("Access-Control-Allow-Origin = %q, want empty by default", got)
	}

	response, body = doJSONRequest(t, newTestHTTPClient(), http.MethodOptions, gatewayServer.URL+"/v1/simulate", "", "https://app.example")
	if response.StatusCode != http.StatusMethodNotAllowed {
		t.Fatalf("OPTIONS status = %d, want 405 when CORS is not configured (body=%s)", response.StatusCode, body)
	}
	if got := response.Header.Get("Access-Control-Allow-Origin"); got != "" {
		t.Fatalf("OPTIONS Access-Control-Allow-Origin = %q, want empty", got)
	}
}

func TestCORSConfiguredOriginAndPreflight(t *testing.T) {
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(cleanReport))
	}))
	defer mock.Close()

	const allowedOrigin = "https://app.example"
	gw := newTestGateway(mock.URL, time.Second, nil, allowedOrigin)
	gatewayServer := newTestGatewayServer(t, gw)
	client := newTestHTTPClient()

	response, body := doJSONRequest(t, client, http.MethodPost, gatewayServer.URL+"/v1/simulate", validJSONPayload, allowedOrigin)
	if response.StatusCode != http.StatusOK {
		t.Fatalf("matching-origin status = %d, want 200 (body=%s)", response.StatusCode, body)
	}
	if got := response.Header.Get("Access-Control-Allow-Origin"); got != allowedOrigin {
		t.Fatalf("Access-Control-Allow-Origin = %q, want %q", got, allowedOrigin)
	}
	if got := response.Header.Get("Vary"); !strings.Contains(got, "Origin") {
		t.Fatalf("Vary = %q, want Origin", got)
	}

	response, body = doJSONRequest(t, client, http.MethodPost, gatewayServer.URL+"/v1/simulate", validJSONPayload, "https://evil.example")
	if response.StatusCode != http.StatusOK {
		t.Fatalf("non-matching-origin status = %d, want 200 (body=%s)", response.StatusCode, body)
	}
	if got := response.Header.Get("Access-Control-Allow-Origin"); got != "" {
		t.Fatalf("non-matching origin got Access-Control-Allow-Origin = %q, want empty", got)
	}

	preflight, err := http.NewRequest(http.MethodOptions, gatewayServer.URL+"/v1/simulate", nil)
	if err != nil {
		t.Fatalf("new preflight request: %v", err)
	}
	preflight.Header.Set("Origin", allowedOrigin)
	preflight.Header.Set("Access-Control-Request-Method", http.MethodPost)
	preflight.Header.Set("Access-Control-Request-Headers", "Content-Type")
	preflightResponse, err := client.Do(preflight)
	if err != nil {
		t.Fatalf("preflight request: %v", err)
	}
	defer preflightResponse.Body.Close()

	if preflightResponse.StatusCode != http.StatusNoContent {
		t.Fatalf("preflight status = %d, want 204", preflightResponse.StatusCode)
	}
	if got := preflightResponse.Header.Get("Access-Control-Allow-Origin"); got != allowedOrigin {
		t.Fatalf("preflight Access-Control-Allow-Origin = %q, want %q", got, allowedOrigin)
	}
	if got := preflightResponse.Header.Get("Access-Control-Allow-Methods"); !strings.Contains(got, http.MethodPost) {
		t.Fatalf("Access-Control-Allow-Methods = %q, want POST", got)
	}
	if got := preflightResponse.Header.Get("Access-Control-Allow-Headers"); !strings.Contains(got, "Content-Type") || !strings.Contains(got, "X-Account-ID") {
		t.Fatalf("Access-Control-Allow-Headers = %q, want Content-Type and X-Account-ID", got)
	}

	evilPreflight, err := http.NewRequest(http.MethodOptions, gatewayServer.URL+"/v1/simulate", nil)
	if err != nil {
		t.Fatalf("new evil preflight request: %v", err)
	}
	evilPreflight.Header.Set("Origin", "https://evil.example")
	evilResponse, err := client.Do(evilPreflight)
	if err != nil {
		t.Fatalf("evil preflight request: %v", err)
	}
	defer evilResponse.Body.Close()
	if evilResponse.StatusCode != http.StatusMethodNotAllowed {
		t.Fatalf("non-matching preflight status = %d, want 405", evilResponse.StatusCode)
	}
	if got := evilResponse.Header.Get("Access-Control-Allow-Origin"); got != "" {
		t.Fatalf("non-matching preflight got Access-Control-Allow-Origin = %q, want empty", got)
	}
}

func TestCORSExplicitWildcard(t *testing.T) {
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(cleanReport))
	}))
	defer mock.Close()

	gw := newTestGateway(mock.URL, time.Second, nil, "*")
	gatewayServer := newTestGatewayServer(t, gw)
	response, body := doJSONRequest(t, newTestHTTPClient(), http.MethodPost, gatewayServer.URL+"/v1/simulate", validJSONPayload, "https://any.example")

	if response.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body=%s)", response.StatusCode, body)
	}
	if got := response.Header.Get("Access-Control-Allow-Origin"); got != "*" {
		t.Fatalf("Access-Control-Allow-Origin = %q, want explicit *", got)
	}
}

func TestServerTimeoutsConfigured(t *testing.T) {
	server := newHTTPServer(":0", http.NotFoundHandler())
	if server.ReadHeaderTimeout <= 0 {
		t.Fatalf("ReadHeaderTimeout = %v, want > 0", server.ReadHeaderTimeout)
	}
	if server.ReadTimeout <= 0 {
		t.Fatalf("ReadTimeout = %v, want > 0", server.ReadTimeout)
	}
	if server.WriteTimeout <= 0 {
		t.Fatalf("WriteTimeout = %v, want > 0", server.WriteTimeout)
	}
	if server.IdleTimeout <= 0 {
		t.Fatalf("IdleTimeout = %v, want > 0", server.IdleTimeout)
	}
	if server.MaxHeaderBytes <= 0 {
		t.Fatalf("MaxHeaderBytes = %d, want > 0", server.MaxHeaderBytes)
	}
}

func TestUnknownRouteReturnsStructured404(t *testing.T) {
	gw := newTestGateway("http://127.0.0.1:1", time.Second, nil, "")
	request := httptest.NewRequest(http.MethodGet, "/does-not-exist", nil)
	recorder := httptest.NewRecorder()

	gw.routes().ServeHTTP(recorder, request)

	assertErrorResponse(t, recorder.Result(), recorder.Body.Bytes(), http.StatusNotFound, "not_found")
}

const testDodoWebhookSecret = "whsec_test_gateway_webhook_secret"

func signDodoBody(secret string, body []byte) string {
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write(body)
	return hex.EncodeToString(mac.Sum(nil))
}

func newDodoTestGateway(secret string, logWriter io.Writer) *gateway {
	gw := newTestGateway("http://127.0.0.1:1", time.Second, nil, "")
	gw.billing = billing.New(secret)
	if logWriter != nil {
		gw.logWriter = logWriter
	}
	return gw
}

func doDodoWebhookRequest(t *testing.T, gatewayServerURL string, body []byte, headerName, signature, webhookID string) (*http.Response, []byte) {
	t.Helper()
	request, err := http.NewRequest(http.MethodPost, gatewayServerURL+"/webhooks/dodo", bytes.NewReader(body))
	if err != nil {
		t.Fatalf("new webhook request: %v", err)
	}
	request.Header.Set("Content-Type", "application/json")
	if headerName != "" {
		request.Header.Set(headerName, signature)
	}
	if webhookID != "" {
		request.Header.Set(billing.WebhookIDHeader, webhookID)
	}
	response, err := newTestHTTPClient().Do(request)
	if err != nil {
		t.Fatalf("POST /webhooks/dodo: %v", err)
	}
	defer response.Body.Close()
	responseBody, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatalf("read webhook response body: %v", err)
	}
	return response, responseBody
}

func TestDodoWebhookUnsetSecretReturns503BillingNotConfigured(t *testing.T) {
	for name, configure := range map[string]func() *gateway{
		"nil billing processor": func() *gateway {
			return newTestGateway("http://127.0.0.1:1", time.Second, nil, "")
		},
		"empty secret": func() *gateway {
			return newDodoTestGateway("", nil)
		},
	} {
		t.Run(name, func(t *testing.T) {
			gw := configure()
			gatewayServer := newTestGatewayServer(t, gw)
			body := []byte(`{"id":"evt_unconfigured","type":"payment.succeeded"}`)
			response, responseBody := doDodoWebhookRequest(t, gatewayServer.URL, body, billing.SignatureHeader, signDodoBody("any", body), "")
			assertErrorResponse(t, response, responseBody, http.StatusServiceUnavailable, "billing_not_configured")
		})
	}
}

func TestDodoWebhookProcessesCoreEventsAndDeduplicatesReplays(t *testing.T) {
	gw := newDodoTestGateway(testDodoWebhookSecret, nil)
	gatewayServer := newTestGatewayServer(t, gw)
	events := []struct {
		id          string
		eventType   string
		headerName  string
	}{
		{id: "evt_payment_1", eventType: "payment.succeeded", headerName: billing.SignatureHeader},
		{id: "evt_sub_active_1", eventType: "subscription.active", headerName: billing.AlternateSignatureHeader},
		{id: "evt_sub_cancel_1", eventType: "subscription.cancelled", headerName: billing.SignatureHeader},
	}

	for _, event := range events {
		body := []byte(`{"id":"` + event.id + `","type":"` + event.eventType + `","data":{"test_mode":true}}`)
		signature := signDodoBody(testDodoWebhookSecret, body)

		firstResponse, firstBody := doDodoWebhookRequest(t, gatewayServer.URL, body, event.headerName, signature, "")
		if firstResponse.StatusCode != http.StatusOK {
			t.Fatalf("%s first status = %d, want 200 (body=%s)", event.eventType, firstResponse.StatusCode, firstBody)
		}
		var firstOutcome billing.Outcome
		if err := json.Unmarshal(firstBody, &firstOutcome); err != nil {
			t.Fatalf("decode first outcome: %v (body=%s)", err, firstBody)
		}
		if firstOutcome.Status != "processed" || firstOutcome.EventID != event.id || firstOutcome.EventType != event.eventType {
			t.Fatalf("first outcome = %+v, want processed %s/%s", firstOutcome, event.id, event.eventType)
		}

		replayResponse, replayBody := doDodoWebhookRequest(t, gatewayServer.URL, body, event.headerName, signature, "")
		if replayResponse.StatusCode != http.StatusOK {
			t.Fatalf("%s replay status = %d, want 200 (body=%s)", event.eventType, replayResponse.StatusCode, replayBody)
		}
		var replayOutcome billing.Outcome
		if err := json.Unmarshal(replayBody, &replayOutcome); err != nil {
			t.Fatalf("decode replay outcome: %v (body=%s)", err, replayBody)
		}
		if replayOutcome.Status != "duplicate" || replayOutcome.EventID != event.id {
			t.Fatalf("replay outcome = %+v, want duplicate for %s", replayOutcome, event.id)
		}
	}
}

func TestDodoWebhookAcceptsWebhookIDHeaderForDeduplication(t *testing.T) {
	gw := newDodoTestGateway(testDodoWebhookSecret, nil)
	gatewayServer := newTestGatewayServer(t, gw)
	body := []byte(`{"type":"subscription.active"}`)
	signature := signDodoBody(testDodoWebhookSecret, body)

	firstResponse, firstBody := doDodoWebhookRequest(t, gatewayServer.URL, body, billing.SignatureHeader, signature, "evt_header_id_1")
	if firstResponse.StatusCode != http.StatusOK {
		t.Fatalf("first status = %d, want 200 (body=%s)", firstResponse.StatusCode, firstBody)
	}
	replayResponse, replayBody := doDodoWebhookRequest(t, gatewayServer.URL, body, billing.SignatureHeader, signature, "evt_header_id_1")
	if replayResponse.StatusCode != http.StatusOK {
		t.Fatalf("replay status = %d, want 200 (body=%s)", replayResponse.StatusCode, replayBody)
	}
	if !strings.Contains(string(replayBody), `"status":"duplicate"`) {
		t.Fatalf("replay body = %s, want duplicate status", replayBody)
	}
}

func TestDodoWebhookRejectsMissingAndInvalidSignaturesBeforeJSONDecoding(t *testing.T) {
	gw := newDodoTestGateway(testDodoWebhookSecret, nil)
	gatewayServer := newTestGatewayServer(t, gw)

	cases := []struct {
		name      string
		body      []byte
		signature string
	}{
		{name: "missing signature", body: []byte(`{"id":"evt_1","type":"payment.succeeded"}`), signature: ""},
		{name: "invalid signature", body: []byte(`{"id":"evt_1","type":"payment.succeeded"}`), signature: "deadbeef"},
		{name: "tampered body", body: []byte(`{"id":"evt_1","type":"payment.cancelled"}`), signature: signDodoBody(testDodoWebhookSecret, []byte(`{"id":"evt_1","type":"payment.succeeded"}`))},
		{name: "malformed JSON still rejected as signature first", body: []byte(`{"id":`), signature: ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			response, body := doDodoWebhookRequest(t, gatewayServer.URL, tc.body, billing.SignatureHeader, tc.signature, "")
			assertErrorResponse(t, response, body, http.StatusUnauthorized, "invalid_signature")
			if strings.Contains(string(body), testDodoWebhookSecret) || (tc.signature != "" && strings.Contains(string(body), tc.signature)) {
				t.Fatalf("response leaked secret or signature: %s", body)
			}
		})
	}
}

func TestDodoWebhookRejectsOversizedBodyWith413(t *testing.T) {
	gw := newDodoTestGateway(testDodoWebhookSecret, nil)
	oversizedBody := bytes.Repeat([]byte("a"), maxRequestBodyBytes+1)

	t.Run("declared Content-Length", func(t *testing.T) {
		request := httptest.NewRequest(http.MethodPost, "/webhooks/dodo", bytes.NewReader(oversizedBody))
		request.Header.Set("Content-Type", "application/json")
		recorder := httptest.NewRecorder()

		gw.routes().ServeHTTP(recorder, request)

		assertErrorResponse(t, recorder.Result(), recorder.Body.Bytes(), http.StatusRequestEntityTooLarge, "payload_too_large")
	})

	t.Run("unknown Content-Length uses MaxBytesReader", func(t *testing.T) {
		request := httptest.NewRequest(http.MethodPost, "/webhooks/dodo", io.NopCloser(bytes.NewReader(oversizedBody)))
		request.ContentLength = -1
		request.Header.Set("Content-Type", "application/json")
		recorder := httptest.NewRecorder()

		gw.routes().ServeHTTP(recorder, request)

		assertErrorResponse(t, recorder.Result(), recorder.Body.Bytes(), http.StatusRequestEntityTooLarge, "payload_too_large")
	})
}

func TestDodoWebhookRejectsMalformedJSONAndMissingEventFields(t *testing.T) {
	gw := newDodoTestGateway(testDodoWebhookSecret, nil)
	gatewayServer := newTestGatewayServer(t, gw)

	cases := []struct {
		name     string
		body     []byte
		wantCode string
	}{
		{name: "truncated JSON", body: []byte(`{"id":`), wantCode: "invalid_json"},
		{name: "array JSON", body: []byte(`[]`), wantCode: "invalid_json"},
		{name: "missing event ID", body: []byte(`{"type":"payment.succeeded"}`), wantCode: "invalid_event"},
		{name: "missing event type", body: []byte(`{"id":"evt_missing_type"}`), wantCode: "invalid_event"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			signature := signDodoBody(testDodoWebhookSecret, tc.body)
			response, body := doDodoWebhookRequest(t, gatewayServer.URL, tc.body, billing.SignatureHeader, signature, "")
			assertErrorResponse(t, response, body, http.StatusBadRequest, tc.wantCode)
		})
	}
}

func TestDodoWebhookRejectsWrongMethod(t *testing.T) {
	gw := newDodoTestGateway(testDodoWebhookSecret, nil)
	gatewayServer := newTestGatewayServer(t, gw)
	response, body := doJSONRequest(t, newTestHTTPClient(), http.MethodGet, gatewayServer.URL+"/webhooks/dodo", "", "")
	if response.StatusCode != http.StatusMethodNotAllowed {
		t.Fatalf("status = %d, want 405 (body=%s)", response.StatusCode, body)
	}
	if got := response.Header.Get("Allow"); got != http.MethodPost {
		t.Fatalf("Allow = %q, want POST", got)
	}
	assertErrorResponse(t, response, body, http.StatusMethodNotAllowed, "method_not_allowed")
}

func TestDodoWebhookDoesNotLogSecretSignatureOrPayload(t *testing.T) {
	var logBuffer bytes.Buffer
	gw := newDodoTestGateway(testDodoWebhookSecret, &logBuffer)
	gatewayServer := newTestGatewayServer(t, gw)

	body := []byte(`{"id":"evt_private_1","type":"payment.succeeded","data":{"customer_email":"alice@example.com","customer_name":"Alice Example"}}`)
	signature := signDodoBody(testDodoWebhookSecret, body)
	response, responseBody := doDodoWebhookRequest(t, gatewayServer.URL, body, billing.SignatureHeader, signature, "")
	if response.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body=%s)", response.StatusCode, responseBody)
	}

	logs := logBuffer.String()
	if logs == "" {
		t.Fatal("expected one structured access log entry")
	}
	for _, forbidden := range []string{
		testDodoWebhookSecret,
		signature,
		"alice@example.com",
		"Alice Example",
		"customer_email",
	} {
		if strings.Contains(logs, forbidden) {
			t.Fatalf("access log leaked %q: %s", forbidden, logs)
		}
	}
	for _, forbidden := range []string{testDodoWebhookSecret, signature, "alice@example.com", "Alice Example"} {
		if strings.Contains(string(responseBody), forbidden) {
			t.Fatalf("response leaked %q: %s", forbidden, responseBody)
		}
	}
}

func TestBillingStatusReflectsWebhookLifecycleAndDefaultsToFree(t *testing.T) {
	gw := newDodoTestGateway(testDodoWebhookSecret, nil)
	gatewayServer := newTestGatewayServer(t, gw)
	client := newTestHTTPClient()

	paymentBody := []byte(`{"id":"evt_status_pay","type":"payment.succeeded","data":{"account_id":"acct_status","customer_email":"private@example.com","customer_name":"Private Person"}}`)
	paymentSig := signDodoBody(testDodoWebhookSecret, paymentBody)
	response, responseBody := doDodoWebhookRequest(t, gatewayServer.URL, paymentBody, billing.SignatureHeader, paymentSig, "")
	if response.StatusCode != http.StatusOK {
		t.Fatalf("payment webhook status = %d, want 200 (body=%s)", response.StatusCode, responseBody)
	}

	statusURL := gatewayServer.URL + "/v1/billing/status?account_id=acct_status"
	response, responseBody = doJSONRequest(t, client, http.MethodGet, statusURL, "", "")
	if response.StatusCode != http.StatusOK {
		t.Fatalf("billing status code = %d, want 200 (body=%s)", response.StatusCode, responseBody)
	}
	var entitlement billing.Entitlement
	if err := json.Unmarshal(responseBody, &entitlement); err != nil {
		t.Fatalf("decode billing status: %v (body=%s)", err, responseBody)
	}
	if entitlement.AccountID != "acct_status" || entitlement.Plan != billing.PlanPro || entitlement.Status != billing.StatusActive {
		t.Fatalf("billing status = %+v, want acct_status pro/active", entitlement)
	}
	for _, forbidden := range []string{"private@example.com", "Private Person"} {
		if strings.Contains(string(responseBody), forbidden) {
			t.Fatalf("billing status leaked PII %q: %s", forbidden, responseBody)
		}
	}

	cancelBody := []byte(`{"id":"evt_status_cancel","type":"subscription.cancelled","data":{"account_id":"acct_status"}}`)
	cancelSig := signDodoBody(testDodoWebhookSecret, cancelBody)
	response, responseBody = doDodoWebhookRequest(t, gatewayServer.URL, cancelBody, billing.SignatureHeader, cancelSig, "")
	if response.StatusCode != http.StatusOK {
		t.Fatalf("cancel webhook status = %d, want 200 (body=%s)", response.StatusCode, responseBody)
	}
	response, responseBody = doJSONRequest(t, client, http.MethodGet, statusURL, "", "")
	if response.StatusCode != http.StatusOK {
		t.Fatalf("billing status after cancel = %d, want 200 (body=%s)", response.StatusCode, responseBody)
	}
	if err := json.Unmarshal(responseBody, &entitlement); err != nil {
		t.Fatalf("decode cancelled billing status: %v", err)
	}
	if entitlement.Plan != billing.PlanFree || entitlement.Status != billing.StatusCancelled {
		t.Fatalf("cancelled billing status = %+v, want free/cancelled", entitlement)
	}

	unknownURL := gatewayServer.URL + "/v1/billing/status?account_id=acct_unknown"
	response, responseBody = doJSONRequest(t, client, http.MethodGet, unknownURL, "", "")
	if response.StatusCode != http.StatusOK {
		t.Fatalf("unknown account status = %d, want 200 (body=%s)", response.StatusCode, responseBody)
	}
	if err := json.Unmarshal(responseBody, &entitlement); err != nil {
		t.Fatalf("decode unknown billing status: %v", err)
	}
	if entitlement.AccountID != "acct_unknown" || entitlement.Plan != billing.PlanFree || entitlement.Status != billing.StatusActive {
		t.Fatalf("unknown account status = %+v, want acct_unknown free/active", entitlement)
	}

	response, responseBody = doJSONRequest(t, client, http.MethodGet, gatewayServer.URL+"/v1/billing/status", "", "")
	assertErrorResponse(t, response, responseBody, http.StatusBadRequest, "invalid_account_id")

	response, responseBody = doJSONRequest(t, client, http.MethodPost, statusURL, "{}", "")
	assertErrorResponse(t, response, responseBody, http.StatusMethodNotAllowed, "method_not_allowed")
}

func TestBillingStatusRequiresAPIKeyWhenAuthConfigured(t *testing.T) {
	const apiKey = "valid-billing-status-key"
	gw := newAuthGateway(t, "http://127.0.0.1:1", sha256Hex(apiKey), "https://app.example", nil)
	gw.billing = billing.New(testDodoWebhookSecret)
	gatewayServer := newTestGatewayServer(t, gw)
	client := newTestHTTPClient()
	statusURL := gatewayServer.URL + "/v1/billing/status?account_id=acct_auth"

	response, responseBody := doJSONRequest(t, client, http.MethodGet, statusURL, "", "")
	assertErrorResponse(t, response, responseBody, http.StatusUnauthorized, "unauthorized")

	response, responseBody = doRequestWithKey(t, client, http.MethodGet, statusURL, "", "wrong-key", "", "")
	assertErrorResponse(t, response, responseBody, http.StatusUnauthorized, "unauthorized")

	response, responseBody = doRequestWithKey(t, client, http.MethodGet, statusURL, "", apiKey, "", "")
	if response.StatusCode != http.StatusOK {
		t.Fatalf("authorized billing status = %d, want 200 (body=%s)", response.StatusCode, responseBody)
	}
	var entitlement billing.Entitlement
	if err := json.Unmarshal(responseBody, &entitlement); err != nil {
		t.Fatalf("decode authorized billing status: %v", err)
	}
	if entitlement.Plan != billing.PlanFree || entitlement.Status != billing.StatusActive {
		t.Fatalf("authorized billing status = %+v, want free/active", entitlement)
	}

	preflight, err := http.NewRequest(http.MethodOptions, statusURL, nil)
	if err != nil {
		t.Fatalf("new preflight request: %v", err)
	}
	preflight.Header.Set("Origin", "https://app.example")
	preflight.Header.Set("Access-Control-Request-Method", http.MethodGet)
	preflight.Header.Set("Access-Control-Request-Headers", "X-API-Key")
	preflightResponse, err := client.Do(preflight)
	if err != nil {
		t.Fatalf("preflight request: %v", err)
	}
	defer preflightResponse.Body.Close()
	if preflightResponse.StatusCode != http.StatusNoContent {
		t.Fatalf("preflight status = %d, want 204", preflightResponse.StatusCode)
	}
	if got := preflightResponse.Header.Get("Access-Control-Allow-Methods"); !strings.Contains(got, http.MethodGet) {
		t.Fatalf("preflight Allow-Methods = %q, want GET", got)
	}
}

func TestBillingStatusUnavailableWithoutStore(t *testing.T) {
	gw := newTestGateway("http://127.0.0.1:1", time.Second, nil, "")
	gatewayServer := newTestGatewayServer(t, gw)
	response, responseBody := doJSONRequest(t, newTestHTTPClient(), http.MethodGet, gatewayServer.URL+"/v1/billing/status?account_id=acct_1", "", "")
	assertErrorResponse(t, response, responseBody, http.StatusServiceUnavailable, "billing_store_unavailable")
}

type failingEntitlementStore struct{}

func (failingEntitlementStore) RecordEvent(context.Context, string, string) (bool, error) {
	return false, billing.ErrDatabaseUnavailable
}

func (failingEntitlementStore) UpsertEntitlement(context.Context, string, string, string) error {
	return billing.ErrDatabaseUnavailable
}

func (failingEntitlementStore) GetEntitlement(context.Context, string) (billing.Entitlement, error) {
	return billing.Entitlement{}, billing.ErrDatabaseUnavailable
}

func newTieredTestGateway(
	t *testing.T,
	engineURL string,
	freeLimit int,
	proLimit int,
	store billing.Store,
	allowedOrigin string,
) *gateway {
	t.Helper()
	return newGateway(gatewayConfig{
		Engine:        newTestEngineClient(t, engineURL),
		Limiter:       ratelimit.New(freeLimit, time.Minute),
		ProLimiter:    ratelimit.New(proLimit, time.Minute),
		AllowedOrigin: allowedOrigin,
		Billing:       billing.NewWithStore(testDodoWebhookSecret, store),
		LogWriter:     io.Discard,
	})
}

func doRequestWithAccount(
	t *testing.T,
	client *http.Client,
	method, url, body, accountID string,
) (*http.Response, []byte) {
	t.Helper()
	var reader io.Reader
	if body != "" {
		reader = strings.NewReader(body)
	}
	request, err := http.NewRequest(method, url, reader)
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	if method == http.MethodPost {
		request.Header.Set("Content-Type", "application/json")
	}
	if accountID != "" {
		request.Header.Set(accountIDHeader, accountID)
	}
	response, err := client.Do(request)
	if err != nil {
		t.Fatalf("%s %s: %v", method, url, err)
	}
	defer response.Body.Close()
	responseBody, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatalf("read response body: %v", err)
	}
	return response, responseBody
}

func TestTierAwareRateLimitAllowsActiveProAccount(t *testing.T) {
	routes := []struct {
		name    string
		path    string
		payload string
	}{
		{name: "simulate", path: "/v1/simulate", payload: validJSONPayload},
		{name: "decode-evaluate", path: "/v1/decode-evaluate", payload: validDecodePayload},
	}

	for _, route := range routes {
		t.Run(route.name, func(t *testing.T) {
			var engineHits atomic.Int64
			mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				engineHits.Add(1)
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(cleanReport))
			}))
			defer mock.Close()

			store := billing.NewMemoryStore()
			if err := store.UpsertEntitlement(context.Background(), "acct_pro", billing.PlanPro, billing.StatusActive); err != nil {
				t.Fatalf("UpsertEntitlement: %v", err)
			}
			gw := newTieredTestGateway(t, mock.URL, 1, 3, store, "")
			gatewayServer := newTestGatewayServer(t, gw)
			client := newTestHTTPClient()

			for i := range 3 {
				response, body := doRequestWithAccount(t, client, http.MethodPost, gatewayServer.URL+route.path, route.payload, "acct_pro")
				if response.StatusCode != http.StatusOK {
					t.Fatalf("pro request %d status = %d, want 200 (body=%s)", i+1, response.StatusCode, body)
				}
			}

			response, body := doRequestWithAccount(t, client, http.MethodPost, gatewayServer.URL+route.path, route.payload, "acct_pro")
			assertErrorResponse(t, response, body, http.StatusTooManyRequests, "rate_limited")
			if engineHits.Load() != 3 {
				t.Fatalf("engine hits = %d, want 3", engineHits.Load())
			}
		})
	}
}

func TestTierAwareRateLimitFallsBackToDefaultLimiter(t *testing.T) {
	routes := []struct {
		name    string
		path    string
		payload string
	}{
		{name: "simulate", path: "/v1/simulate", payload: validJSONPayload},
		{name: "decode-evaluate", path: "/v1/decode-evaluate", payload: validDecodePayload},
	}

	for _, route := range routes {
		t.Run(route.name, func(t *testing.T) {
			cases := []struct {
				name      string
				accountID string
				store     billing.Store
			}{
				{
					name:      "missing account header",
					accountID: "",
					store:     billing.NewMemoryStore(),
				},
				{
					name:      "unknown account",
					accountID: "acct_unknown",
					store:     billing.NewMemoryStore(),
				},
				{
					name:      "cancelled account",
					accountID: "acct_cancelled",
					store: func() billing.Store {
						store := billing.NewMemoryStore()
						_ = store.UpsertEntitlement(context.Background(), "acct_cancelled", billing.PlanFree, billing.StatusCancelled)
						return store
					}(),
				},
				{
					name:      "store lookup error",
					accountID: "acct_error",
					store:     failingEntitlementStore{},
				},
			}

			for _, tc := range cases {
				t.Run(tc.name, func(t *testing.T) {
					var engineHits atomic.Int64
					mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
						engineHits.Add(1)
						w.Header().Set("Content-Type", "application/json")
						_, _ = w.Write([]byte(cleanReport))
					}))
					defer mock.Close()

					gw := newTieredTestGateway(t, mock.URL, 1, 3, tc.store, "")
					gatewayServer := newTestGatewayServer(t, gw)
					client := newTestHTTPClient()

					response, body := doRequestWithAccount(t, client, http.MethodPost, gatewayServer.URL+route.path, route.payload, tc.accountID)
					if response.StatusCode != http.StatusOK {
						t.Fatalf("first request status = %d, want 200 (body=%s)", response.StatusCode, body)
					}
					response, body = doRequestWithAccount(t, client, http.MethodPost, gatewayServer.URL+route.path, route.payload, tc.accountID)
					assertErrorResponse(t, response, body, http.StatusTooManyRequests, "rate_limited")
					if engineHits.Load() != 1 {
						t.Fatalf("engine hits = %d, want 1", engineHits.Load())
					}
				})
			}
		})
	}
}

func TestLoadProRateLimit(t *testing.T) {
	t.Run("default", func(t *testing.T) {
		t.Setenv("PRO_RATE_LIMIT_REQUESTS", "")
		limit, err := loadProRateLimit()
		if err != nil {
			t.Fatalf("loadProRateLimit() error: %v", err)
		}
		if limit != defaultProRateLimitRequests {
			t.Fatalf("limit = %d, want %d", limit, defaultProRateLimitRequests)
		}
	})

	t.Run("configured", func(t *testing.T) {
		t.Setenv("PRO_RATE_LIMIT_REQUESTS", "450")
		limit, err := loadProRateLimit()
		if err != nil {
			t.Fatalf("loadProRateLimit() error: %v", err)
		}
		if limit != 450 {
			t.Fatalf("limit = %d, want 450", limit)
		}
	})

	for _, raw := range []string{"0", "-1", "not-a-number"} {
		t.Run("invalid "+raw, func(t *testing.T) {
			t.Setenv("PRO_RATE_LIMIT_REQUESTS", raw)
			if _, err := loadProRateLimit(); err == nil {
				t.Fatal("loadProRateLimit() error = nil, want validation error")
			}
		})
	}
}

func TestTieredCORSPreflightAdvertisesAccountHeader(t *testing.T) {
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(cleanReport))
	}))
	defer mock.Close()

	const allowedOrigin = "https://app.example"
	gw := newTieredTestGateway(t, mock.URL, 10, 30, billing.NewMemoryStore(), allowedOrigin)
	gatewayServer := newTestGatewayServer(t, gw)
	client := newTestHTTPClient()

	preflight, err := http.NewRequest(http.MethodOptions, gatewayServer.URL+"/v1/simulate", nil)
	if err != nil {
		t.Fatalf("new preflight request: %v", err)
	}
	preflight.Header.Set("Origin", allowedOrigin)
	preflight.Header.Set("Access-Control-Request-Method", http.MethodPost)
	preflight.Header.Set("Access-Control-Request-Headers", "Content-Type, X-API-Key, X-Account-ID")
	response, err := client.Do(preflight)
	if err != nil {
		t.Fatalf("preflight request: %v", err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusNoContent {
		t.Fatalf("preflight status = %d, want 204", response.StatusCode)
	}
	allowHeaders := response.Header.Get("Access-Control-Allow-Headers")
	for _, header := range []string{"Content-Type", "X-API-Key", "X-Account-ID"} {
		if !strings.Contains(allowHeaders, header) {
			t.Fatalf("Access-Control-Allow-Headers = %q, want %q", allowHeaders, header)
		}
	}
}

func doMetricsRequest(t *testing.T, method, serverURL string, headers map[string]string) (*http.Response, []byte) {
	t.Helper()
	request, err := http.NewRequest(method, serverURL+"/metrics", nil)
	if err != nil {
		t.Fatalf("new metrics request: %v", err)
	}
	for name, value := range headers {
		request.Header.Set(name, value)
	}
	response, err := newTestHTTPClient().Do(request)
	if err != nil {
		t.Fatalf("%s /metrics: %v", method, err)
	}
	defer response.Body.Close()
	body, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatalf("read metrics response: %v", err)
	}
	return response, body
}

func TestMetricsEndpointExposesRequestsAndLowCardinalityRoutes(t *testing.T) {
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(cleanReport))
	}))
	defer mock.Close()

	gw := newTestGateway(mock.URL, time.Second, nil, "")
	gatewayServer := newTestGatewayServer(t, gw)
	client := newTestHTTPClient()

	response, body := doJSONRequest(t, client, http.MethodGet, gatewayServer.URL+"/health", "", "")
	if response.StatusCode != http.StatusOK {
		t.Fatalf("health status = %d, want 200 (body=%s)", response.StatusCode, body)
	}
	response, body = doJSONRequest(t, client, http.MethodPost, gatewayServer.URL+"/v1/simulate", validJSONPayload, "")
	if response.StatusCode != http.StatusOK {
		t.Fatalf("simulate status = %d, want 200 (body=%s)", response.StatusCode, body)
	}
	response, body = doJSONRequest(t, client, http.MethodGet, gatewayServer.URL+"/does-not-exist?account_id=acct_hidden", "", "")
	if response.StatusCode != http.StatusNotFound {
		t.Fatalf("unknown route status = %d, want 404 (body=%s)", response.StatusCode, body)
	}

	metricsResponse, metricsBody := doMetricsRequest(t, http.MethodGet, gatewayServer.URL, nil)
	if metricsResponse.StatusCode != http.StatusOK {
		t.Fatalf("/metrics status = %d, want 200 (body=%s)", metricsResponse.StatusCode, metricsBody)
	}
	if got := metricsResponse.Header.Get("Content-Type"); got != metrics.ContentType {
		t.Fatalf("Content-Type = %q, want %q", got, metrics.ContentType)
	}
	if got := metricsResponse.Header.Get("Cache-Control"); got != "no-store" {
		t.Fatalf("Cache-Control = %q, want no-store", got)
	}

	output := string(metricsBody)
	wantSamples := []string{
		`solguard_http_requests_total{route="/health",method="GET",status="200"} 1`,
		`solguard_http_requests_total{route="/v1/simulate",method="POST",status="200"} 1`,
		`solguard_http_requests_total{route="other",method="GET",status="404"} 1`,
		`solguard_http_request_duration_seconds_bucket{route="/health",le="+Inf"} 1`,
		`solguard_http_request_duration_seconds_count{route="/health"} 1`,
		`solguard_http_request_duration_seconds_count{route="/v1/simulate"} 1`,
		`solguard_http_request_duration_seconds_count{route="other"} 1`,
	}
	for _, sample := range wantSamples {
		if !strings.Contains(output, sample) {
			t.Fatalf("metrics missing %q\n%s", sample, output)
		}
	}
	for _, header := range []string{
		"# HELP solguard_http_requests_total ",
		"# TYPE solguard_http_requests_total counter",
		"# HELP solguard_http_request_duration_seconds ",
		"# TYPE solguard_http_request_duration_seconds histogram",
	} {
		if !strings.Contains(output, header) {
			t.Fatalf("metrics missing exposition header %q\n%s", header, output)
		}
	}
	for _, forbidden := range []string{
		"/does-not-exist",
		"acct_hidden",
		"account_id",
		"127.0.0.1",
		validJSONPayload,
	} {
		if strings.Contains(output, forbidden) {
			t.Fatalf("metrics leaked high-cardinality or secret value %q\n%s", forbidden, output)
		}
	}

	// The scrape request itself is recorded by middleware and appears on the
	// next scrape under the fixed /metrics route label.
	secondResponse, secondBody := doMetricsRequest(t, http.MethodGet, gatewayServer.URL, nil)
	if secondResponse.StatusCode != http.StatusOK {
		t.Fatalf("second /metrics status = %d, want 200 (body=%s)", secondResponse.StatusCode, secondBody)
	}
	if !strings.Contains(
		string(secondBody),
		`solguard_http_requests_total{route="/metrics",method="GET",status="200"} 1`,
	) {
		t.Fatalf("second metrics scrape missing /metrics route sample\n%s", secondBody)
	}
}

func TestMetricsEndpointRejectsNonGET(t *testing.T) {
	gw := newTestGateway("http://127.0.0.1:1", time.Second, nil, "")
	gatewayServer := newTestGatewayServer(t, gw)

	response, body := doMetricsRequest(t, http.MethodPost, gatewayServer.URL, nil)
	assertErrorResponse(t, response, body, http.StatusMethodNotAllowed, "method_not_allowed")
	if got := response.Header.Get("Allow"); got != http.MethodGet {
		t.Fatalf("Allow = %q, want GET", got)
	}

	metricsResponse, metricsBody := doMetricsRequest(t, http.MethodGet, gatewayServer.URL, nil)
	if metricsResponse.StatusCode != http.StatusOK {
		t.Fatalf("GET /metrics status = %d, want 200 (body=%s)", metricsResponse.StatusCode, metricsBody)
	}
	if !strings.Contains(
		string(metricsBody),
		`solguard_http_requests_total{route="/metrics",method="POST",status="405"} 1`,
	) {
		t.Fatalf("metrics missing rejected POST sample\n%s", metricsBody)
	}
}

func TestLoadMetricsAuthToken(t *testing.T) {
	t.Setenv(metricsAuthTokenEnvVar, "")
	if got := loadMetricsAuthToken(); got != "" {
		t.Fatalf("loadMetricsAuthToken() = %q, want empty", got)
	}
	t.Setenv(metricsAuthTokenEnvVar, "  metrics-token-value  ")
	if got := loadMetricsAuthToken(); got != "metrics-token-value" {
		t.Fatalf("loadMetricsAuthToken() = %q, want trimmed token", got)
	}
}

func TestMetricsEndpointAuthToken(t *testing.T) {
	const token = "metrics-token-very-secret-value"
	t.Setenv(metricsAuthTokenEnvVar, token)

	var logBuffer bytes.Buffer
	gw := newGateway(gatewayConfig{
		Engine:           newTestEngineClient(t, "http://127.0.0.1:1"),
		Limiter:          ratelimit.New(1000, time.Minute),
		LogWriter:        &logBuffer,
		MetricsAuthToken: loadMetricsAuthToken(),
	})
	gatewayServer := newTestGatewayServer(t, gw)

	unauthorizedCases := []struct {
		name    string
		headers map[string]string
	}{
		{name: "missing"},
		{name: "invalid bearer", headers: map[string]string{"Authorization": "Bearer wrong-token"}},
		{name: "malformed bearer", headers: map[string]string{"Authorization": "Basic " + token}},
		{name: "invalid metrics header", headers: map[string]string{"X-Metrics-Token": "wrong-token"}},
	}
	for _, tc := range unauthorizedCases {
		t.Run(tc.name, func(t *testing.T) {
			response, body := doMetricsRequest(t, http.MethodGet, gatewayServer.URL, tc.headers)
			assertErrorResponse(t, response, body, http.StatusUnauthorized, "unauthorized")
			if strings.Contains(string(body), token) {
				t.Fatalf("401 response leaked metrics token: %s", body)
			}
		})
	}

	authorizedCases := []struct {
		name    string
		headers map[string]string
	}{
		{name: "bearer token", headers: map[string]string{"Authorization": "Bearer " + token}},
		{name: "case-insensitive bearer", headers: map[string]string{"Authorization": "bearer " + token}},
		{name: "metrics header", headers: map[string]string{"X-Metrics-Token": token}},
	}
	for _, tc := range authorizedCases {
		t.Run(tc.name, func(t *testing.T) {
			response, body := doMetricsRequest(t, http.MethodGet, gatewayServer.URL, tc.headers)
			if response.StatusCode != http.StatusOK {
				t.Fatalf("status = %d, want 200 (body=%s)", response.StatusCode, body)
			}
			if got := response.Header.Get("Content-Type"); got != metrics.ContentType {
				t.Fatalf("Content-Type = %q, want %q", got, metrics.ContentType)
			}
			if !strings.Contains(string(body), "# HELP solguard_http_requests_total ") {
				t.Fatalf("authenticated metrics body missing exposition\n%s", body)
			}
			if strings.Contains(string(body), token) {
				t.Fatalf("metrics body leaked auth token\n%s", body)
			}
		})
	}

	if strings.Contains(logBuffer.String(), token) {
		t.Fatalf("request logs leaked metrics token: %s", logBuffer.String())
	}
}

func TestMetricsRecordRateLimitRejectionsByTier(t *testing.T) {
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(cleanReport))
	}))
	defer mock.Close()

	t.Run("free tier", func(t *testing.T) {
		gw := newTestGateway(mock.URL, time.Second, ratelimit.New(1, time.Minute), "")
		gatewayServer := newTestGatewayServer(t, gw)
		client := newTestHTTPClient()

		for i := range 2 {
			response, body := doJSONRequest(t, client, http.MethodPost, gatewayServer.URL+"/v1/simulate", validJSONPayload, "")
			wantStatus := http.StatusOK
			if i == 1 {
				wantStatus = http.StatusTooManyRequests
			}
			if response.StatusCode != wantStatus {
				t.Fatalf("request %d status = %d, want %d (body=%s)", i+1, response.StatusCode, wantStatus, body)
			}
		}

		response, body := doMetricsRequest(t, http.MethodGet, gatewayServer.URL, nil)
		if response.StatusCode != http.StatusOK {
			t.Fatalf("/metrics status = %d, want 200 (body=%s)", response.StatusCode, body)
		}
		if !strings.Contains(string(body), `solguard_rate_limit_rejections_total{tier="free",status="429"} 1`) {
			t.Fatalf("metrics missing free tier rejection\n%s", body)
		}
	})

	t.Run("pro tier", func(t *testing.T) {
		store := billing.NewMemoryStore()
		if err := store.UpsertEntitlement(context.Background(), "acct_metrics_pro", billing.PlanPro, billing.StatusActive); err != nil {
			t.Fatalf("UpsertEntitlement: %v", err)
		}
		gw := newTieredTestGateway(t, mock.URL, 100, 1, store, "")
		gatewayServer := newTestGatewayServer(t, gw)
		client := newTestHTTPClient()

		for i := range 2 {
			response, body := doRequestWithAccount(
				t,
				client,
				http.MethodPost,
				gatewayServer.URL+"/v1/simulate",
				validJSONPayload,
				"acct_metrics_pro",
			)
			wantStatus := http.StatusOK
			if i == 1 {
				wantStatus = http.StatusTooManyRequests
			}
			if response.StatusCode != wantStatus {
				t.Fatalf("pro request %d status = %d, want %d (body=%s)", i+1, response.StatusCode, wantStatus, body)
			}
		}

		response, body := doMetricsRequest(t, http.MethodGet, gatewayServer.URL, nil)
		if response.StatusCode != http.StatusOK {
			t.Fatalf("/metrics status = %d, want 200 (body=%s)", response.StatusCode, body)
		}
		if !strings.Contains(string(body), `solguard_rate_limit_rejections_total{tier="pro",status="429"} 1`) {
			t.Fatalf("metrics missing pro tier rejection\n%s", body)
		}
		if strings.Contains(string(body), "acct_metrics_pro") {
			t.Fatalf("metrics leaked account_id label/value\n%s", body)
		}
	})
}

func TestMetricsRecordWebhookOutcomes(t *testing.T) {
	gw := newDodoTestGateway(testDodoWebhookSecret, nil)
	gatewayServer := newTestGatewayServer(t, gw)

	processedBody := []byte(`{"id":"evt_metrics_processed","type":"payment.succeeded","data":{"account_id":"acct_metrics_private"}}`)
	processedSignature := signDodoBody(testDodoWebhookSecret, processedBody)
	response, body := doDodoWebhookRequest(t, gatewayServer.URL, processedBody, billing.SignatureHeader, processedSignature, "")
	if response.StatusCode != http.StatusOK {
		t.Fatalf("processed webhook status = %d, want 200 (body=%s)", response.StatusCode, body)
	}
	response, body = doDodoWebhookRequest(t, gatewayServer.URL, processedBody, billing.SignatureHeader, processedSignature, "")
	if response.StatusCode != http.StatusOK {
		t.Fatalf("duplicate webhook status = %d, want 200 (body=%s)", response.StatusCode, body)
	}

	ignoredBody := []byte(`{"id":"evt_metrics_ignored","type":"payment.created"}`)
	response, body = doDodoWebhookRequest(t, gatewayServer.URL, ignoredBody, billing.SignatureHeader, signDodoBody(testDodoWebhookSecret, ignoredBody), "")
	if response.StatusCode != http.StatusOK {
		t.Fatalf("ignored webhook status = %d, want 200 (body=%s)", response.StatusCode, body)
	}

	response, body = doDodoWebhookRequest(t, gatewayServer.URL, processedBody, billing.SignatureHeader, "deadbeef", "")
	if response.StatusCode != http.StatusUnauthorized {
		t.Fatalf("invalid signature webhook status = %d, want 401 (body=%s)", response.StatusCode, body)
	}

	invalidJSONBody := []byte(`{"id":`)
	response, body = doDodoWebhookRequest(t, gatewayServer.URL, invalidJSONBody, billing.SignatureHeader, signDodoBody(testDodoWebhookSecret, invalidJSONBody), "")
	if response.StatusCode != http.StatusBadRequest {
		t.Fatalf("invalid JSON webhook status = %d, want 400 (body=%s)", response.StatusCode, body)
	}

	metricsResponse, metricsBody := doMetricsRequest(t, http.MethodGet, gatewayServer.URL, nil)
	if metricsResponse.StatusCode != http.StatusOK {
		t.Fatalf("/metrics status = %d, want 200 (body=%s)", metricsResponse.StatusCode, metricsBody)
	}
	output := string(metricsBody)
	for _, sample := range []string{
		`solguard_billing_webhook_outcomes_total{outcome="processed"} 1`,
		`solguard_billing_webhook_outcomes_total{outcome="duplicate"} 1`,
		`solguard_billing_webhook_outcomes_total{outcome="ignored"} 1`,
		`solguard_billing_webhook_outcomes_total{outcome="invalid_signature"} 1`,
		`solguard_billing_webhook_outcomes_total{outcome="error"} 1`,
	} {
		if !strings.Contains(output, sample) {
			t.Fatalf("metrics missing webhook sample %q\n%s", sample, output)
		}
	}
	for _, forbidden := range []string{"evt_metrics_processed", "acct_metrics_private", testDodoWebhookSecret} {
		if strings.Contains(output, forbidden) {
			t.Fatalf("metrics leaked webhook value %q\n%s", forbidden, output)
		}
	}
}

func TestMetricsRecordEngineErrors(t *testing.T) {
	t.Run("502", func(t *testing.T) {
		mock := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
		mockURL := mock.URL
		mock.Close()

		gw := newTestGateway(mockURL, 500*time.Millisecond, nil, "")
		gatewayServer := newTestGatewayServer(t, gw)
		response, body := doJSONRequest(t, newTestHTTPClient(), http.MethodPost, gatewayServer.URL+"/v1/simulate", validJSONPayload, "")
		assertErrorResponse(t, response, body, http.StatusBadGateway, "engine_unavailable")

		metricsResponse, metricsBody := doMetricsRequest(t, http.MethodGet, gatewayServer.URL, nil)
		if metricsResponse.StatusCode != http.StatusOK {
			t.Fatalf("/metrics status = %d, want 200 (body=%s)", metricsResponse.StatusCode, metricsBody)
		}
		if !strings.Contains(string(metricsBody), `solguard_engine_errors_total{status="502"} 1`) {
			t.Fatalf("metrics missing 502 engine error\n%s", metricsBody)
		}
	})

	t.Run("504", func(t *testing.T) {
		mock := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
			select {
			case <-r.Context().Done():
			case <-time.After(300 * time.Millisecond):
			}
		}))
		defer mock.Close()

		gw := newTestGateway(mock.URL, 40*time.Millisecond, nil, "")
		gatewayServer := newTestGatewayServer(t, gw)
		response, body := doJSONRequest(t, newTestHTTPClient(), http.MethodPost, gatewayServer.URL+"/v1/simulate", validJSONPayload, "")
		assertErrorResponse(t, response, body, http.StatusGatewayTimeout, "engine_timeout")

		metricsResponse, metricsBody := doMetricsRequest(t, http.MethodGet, gatewayServer.URL, nil)
		if metricsResponse.StatusCode != http.StatusOK {
			t.Fatalf("/metrics status = %d, want 200 (body=%s)", metricsResponse.StatusCode, metricsBody)
		}
		if !strings.Contains(string(metricsBody), `solguard_engine_errors_total{status="504"} 1`) {
			t.Fatalf("metrics missing 504 engine error\n%s", metricsBody)
		}
	})
}
