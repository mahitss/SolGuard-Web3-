package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/mahitss/solguard/gateway/internal/engine"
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
	if got := preflightResponse.Header.Get("Access-Control-Allow-Headers"); !strings.Contains(got, "Content-Type") {
		t.Fatalf("Access-Control-Allow-Headers = %q, want Content-Type", got)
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
