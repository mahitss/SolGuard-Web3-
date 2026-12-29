package engine

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestNewDefaultsAndValidation(t *testing.T) {
	client, err := New("", 0)
	if err != nil {
		t.Fatalf("New returned error: %v", err)
	}
	if client.baseURL != DefaultURL {
		t.Fatalf("baseURL = %q, want %q", client.baseURL, DefaultURL)
	}
	if client.httpClient.Timeout != DefaultTimeout {
		t.Fatalf("timeout = %v, want %v", client.httpClient.Timeout, DefaultTimeout)
	}

	client, err = New("http://127.0.0.1:9999/", 250*time.Millisecond)
	if err != nil {
		t.Fatalf("New returned error: %v", err)
	}
	if client.baseURL != "http://127.0.0.1:9999" {
		t.Fatalf("baseURL = %q, want trimmed URL", client.baseURL)
	}
	if client.httpClient.Timeout != 250*time.Millisecond {
		t.Fatalf("timeout = %v, want 250ms", client.httpClient.Timeout)
	}

	for _, invalid := range []string{"://", "ftp://example.com", "http://", "not-a-url"} {
		if _, err := New(invalid, time.Second); err == nil {
			t.Errorf("New(%q) unexpectedly succeeded", invalid)
		}
	}
}

func TestNewFromEnv(t *testing.T) {
	gotPath := make(chan string, 1)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath <- r.URL.Path
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"score":0,"severity":"Safe","findings":[]}`))
	}))
	defer server.Close()

	t.Setenv("ENGINE_URL", server.URL)
	t.Setenv("ENGINE_TIMEOUT", "2s")

	client, err := NewFromEnv()
	if err != nil {
		t.Fatalf("NewFromEnv returned error: %v", err)
	}
	if client.baseURL != server.URL {
		t.Fatalf("baseURL = %q, want %q", client.baseURL, server.URL)
	}
	if client.httpClient.Timeout != 2*time.Second {
		t.Fatalf("timeout = %v, want 2s", client.httpClient.Timeout)
	}

	if _, err := client.Evaluate(context.Background(), []byte(`{"snapshot":{},"allowlist":[]}`)); err != nil {
		t.Fatalf("Evaluate returned error: %v", err)
	}
	select {
	case path := <-gotPath:
		if path != "/evaluate" {
			t.Fatalf("path = %q, want /evaluate", path)
		}
	case <-time.After(time.Second):
		t.Fatal("mock engine did not receive Evaluate request")
	}

	t.Setenv("ENGINE_URL", "")
	t.Setenv("ENGINE_TIMEOUT", "not-a-duration")
	if _, err := NewFromEnv(); err == nil {
		t.Fatal("NewFromEnv unexpectedly accepted invalid ENGINE_TIMEOUT")
	}
}

func TestNewFromEnvEngineTokenOnPostsOnly(t *testing.T) {
	const token = "engine-shared-secret-for-tests"

	var (
		mu     sync.Mutex
		gotTok = make(map[string]string)
	)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		gotTok[r.Method+" "+r.URL.Path] = r.Header.Get("X-Engine-Token")
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		if r.URL.Path == "/health" {
			_, _ = w.Write([]byte(`{"service":"solguard-engine","version":"0.1.0","status":"ok"}`))
			return
		}
		_, _ = w.Write([]byte(`{"score":0,"severity":"Safe","findings":[]}`))
	}))
	defer server.Close()

	t.Setenv("ENGINE_URL", server.URL)
	t.Setenv("ENGINE_TIMEOUT", "2s")
	t.Setenv("ENGINE_AUTH_TOKEN", token)

	client, err := NewFromEnv()
	if err != nil {
		t.Fatalf("NewFromEnv returned error: %v", err)
	}
	if client.authToken != token {
		t.Fatalf("authToken = %q, want configured token", client.authToken)
	}

	if _, err := client.Evaluate(context.Background(), []byte(`{}`)); err != nil {
		t.Fatalf("Evaluate returned error: %v", err)
	}
	if _, err := client.DecodeEvaluate(context.Background(), []byte(`{}`)); err != nil {
		t.Fatalf("DecodeEvaluate returned error: %v", err)
	}
	if err := client.Health(context.Background()); err != nil {
		t.Fatalf("Health returned error: %v", err)
	}

	mu.Lock()
	defer mu.Unlock()
	want := map[string]string{
		"POST /evaluate":        token,
		"POST /decode-evaluate": token,
		"GET /health":           "",
	}
	for key, wantToken := range want {
		got, ok := gotTok[key]
		if !ok {
			t.Fatalf("engine did not receive %s", key)
		}
		if got != wantToken {
			t.Fatalf("%s X-Engine-Token = %q, want %q", key, got, wantToken)
		}
	}
}

func TestNewFromEnvOmittedEmptyEngineToken(t *testing.T) {
	var (
		mu       sync.Mutex
		tokenSet bool
		got      string
	)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		_, tokenSet = r.Header["X-Engine-Token"]
		got = r.Header.Get("X-Engine-Token")
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"score":0,"severity":"Safe","findings":[]}`))
	}))
	defer server.Close()

	t.Setenv("ENGINE_URL", server.URL)
	t.Setenv("ENGINE_AUTH_TOKEN", "")

	client, err := NewFromEnv()
	if err != nil {
		t.Fatalf("NewFromEnv returned error: %v", err)
	}
	if _, err := client.Evaluate(context.Background(), []byte(`{}`)); err != nil {
		t.Fatalf("Evaluate returned error: %v", err)
	}

	mu.Lock()
	defer mu.Unlock()
	if tokenSet || got != "" {
		t.Fatalf("X-Engine-Token header was sent for empty ENGINE_AUTH_TOKEN: set=%v value=%q", tokenSet, got)
	}
}

func TestEngineTokenNotLeakedInErrors(t *testing.T) {
	const token = "engine-token-must-not-leak"
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error":{"code":"unauthorized","message":"Missing or invalid engine token."}}`))
	}))
	url := server.URL
	server.Close()

	t.Setenv("ENGINE_URL", url)
	t.Setenv("ENGINE_AUTH_TOKEN", token)
	client, err := NewFromEnv()
	if err != nil {
		t.Fatalf("NewFromEnv returned error: %v", err)
	}

	_, err = client.Evaluate(context.Background(), []byte(`{}`))
	if err == nil {
		t.Fatal("Evaluate unexpectedly succeeded against a closed server")
	}
	if strings.Contains(err.Error(), token) {
		t.Fatalf("error leaked engine token: %v", err)
	}
}

func TestEvaluateSuccess(t *testing.T) {
	const requestBody = `{"snapshot":{"signer_pubkey":"signer"},"allowlist":[]}`
	const responseBody = `{"score":70,"severity":"CriticalBlock","findings":[]}`

	var (
		mu             sync.Mutex
		gotMethod      string
		gotPath        string
		gotContentType string
		gotAccept      string
		gotBody        string
	)

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		mu.Lock()
		gotMethod = r.Method
		gotPath = r.URL.Path
		gotContentType = r.Header.Get("Content-Type")
		gotAccept = r.Header.Get("Accept")
		gotBody = string(body)
		mu.Unlock()

		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(responseBody))
	}))
	defer server.Close()

	client, err := New(server.URL, time.Second)
	if err != nil {
		t.Fatalf("New returned error: %v", err)
	}

	result, err := client.Evaluate(context.Background(), []byte(requestBody))
	if err != nil {
		t.Fatalf("Evaluate returned error: %v", err)
	}
	if result.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", result.StatusCode)
	}
	if string(result.Body) != responseBody {
		t.Fatalf("body = %q, want %q", result.Body, responseBody)
	}

	mu.Lock()
	defer mu.Unlock()
	if gotMethod != http.MethodPost {
		t.Errorf("method = %q, want POST", gotMethod)
	}
	if gotPath != "/evaluate" {
		t.Errorf("path = %q, want /evaluate", gotPath)
	}
	if gotContentType != "application/json" {
		t.Errorf("Content-Type = %q, want application/json", gotContentType)
	}
	if gotAccept != "application/json" {
		t.Errorf("Accept = %q, want application/json", gotAccept)
	}
	if gotBody != requestBody {
		t.Errorf("body = %q, want %q", gotBody, requestBody)
	}
}

func TestEvaluateForwardsStructuredEngineError(t *testing.T) {
	const errorBody = `{"error":{"code":"invalid_json","message":"Request body is not valid JSON for EvaluateRequest."}}`
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(errorBody))
	}))
	defer server.Close()

	client, err := New(server.URL, time.Second)
	if err != nil {
		t.Fatalf("New returned error: %v", err)
	}

	result, err := client.Evaluate(context.Background(), []byte(`{}`))
	if err != nil {
		t.Fatalf("Evaluate returned error: %v", err)
	}
	if result.StatusCode != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", result.StatusCode)
	}
	if string(result.Body) != errorBody {
		t.Fatalf("body = %q, want %q", result.Body, errorBody)
	}
}

func TestDecodeEvaluateSuccess(t *testing.T) {
	const requestBody = `{"tx_base64":"AQID","allowlist":[]}`
	const responseBody = `{"score":0,"severity":"Safe","findings":[]}`

	type captured struct {
		method      string
		path        string
		contentType string
		accept      string
		body        string
	}
	got := make(chan captured, 1)

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		got <- captured{
			method:      r.Method,
			path:        r.URL.Path,
			contentType: r.Header.Get("Content-Type"),
			accept:      r.Header.Get("Accept"),
			body:        string(body),
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(responseBody))
	}))
	defer server.Close()

	client, err := New(server.URL, time.Second)
	if err != nil {
		t.Fatalf("New returned error: %v", err)
	}

	result, err := client.DecodeEvaluate(context.Background(), []byte(requestBody))
	if err != nil {
		t.Fatalf("DecodeEvaluate returned error: %v", err)
	}
	if result.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", result.StatusCode)
	}
	if string(result.Body) != responseBody {
		t.Fatalf("body = %q, want %q", result.Body, responseBody)
	}

	select {
	case c := <-got:
		if c.method != http.MethodPost {
			t.Errorf("method = %q, want POST", c.method)
		}
		if c.path != "/decode-evaluate" {
			t.Errorf("path = %q, want /decode-evaluate", c.path)
		}
		if c.contentType != "application/json" {
			t.Errorf("Content-Type = %q, want application/json", c.contentType)
		}
		if c.accept != "application/json" {
			t.Errorf("Accept = %q, want application/json", c.accept)
		}
		if c.body != requestBody {
			t.Errorf("body = %q, want %q", c.body, requestBody)
		}
	case <-time.After(time.Second):
		t.Fatal("mock engine did not receive the forwarded decode request")
	}
}

func TestDecodeEvaluateForwardsStructuredEngineError(t *testing.T) {
	const errorBody = `{"error":{"code":"invalid_base64","message":"Transaction payload is not valid base64."}}`
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/decode-evaluate" {
			t.Errorf("path = %q, want /decode-evaluate", r.URL.Path)
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(errorBody))
	}))
	defer server.Close()

	client, err := New(server.URL, time.Second)
	if err != nil {
		t.Fatalf("New returned error: %v", err)
	}

	result, err := client.DecodeEvaluate(context.Background(), []byte(`{"tx_base64":"***","allowlist":[]}`))
	if err != nil {
		t.Fatalf("DecodeEvaluate returned error: %v", err)
	}
	if result.StatusCode != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", result.StatusCode)
	}
	if string(result.Body) != errorBody {
		t.Fatalf("body = %q, want %q", result.Body, errorBody)
	}
}

func TestDecodeEvaluateRejectsOversizedEngineResponse(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(bytes.Repeat([]byte("a"), MaxResponseBytes+1))
	}))
	defer server.Close()

	client, err := New(server.URL, time.Second)
	if err != nil {
		t.Fatalf("New returned error: %v", err)
	}

	_, err = client.DecodeEvaluate(context.Background(), []byte(`{}`))
	if !errors.Is(err, ErrResponseTooLarge) {
		t.Fatalf("error = %v, want ErrResponseTooLarge", err)
	}
}

func TestDecodeEvaluateTimesOut(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		select {
		case <-r.Context().Done():
		case <-time.After(300 * time.Millisecond):
		}
	}))
	defer server.Close()

	client, err := New(server.URL, 40*time.Millisecond)
	if err != nil {
		t.Fatalf("New returned error: %v", err)
	}

	start := time.Now()
	_, err = client.DecodeEvaluate(context.Background(), []byte(`{}`))
	if !errors.Is(err, ErrTimeout) {
		t.Fatalf("error = %v, want ErrTimeout", err)
	}
	if elapsed := time.Since(start); elapsed > time.Second {
		t.Fatalf("timeout took %v, want well under 1s", elapsed)
	}
}

func TestEvaluateRejectsOversizedEngineResponse(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(bytes.Repeat([]byte("a"), MaxResponseBytes+1))
	}))
	defer server.Close()

	client, err := New(server.URL, time.Second)
	if err != nil {
		t.Fatalf("New returned error: %v", err)
	}

	_, err = client.Evaluate(context.Background(), []byte(`{}`))
	if !errors.Is(err, ErrResponseTooLarge) {
		t.Fatalf("error = %v, want ErrResponseTooLarge", err)
	}
}

func TestEvaluateRejectsInvalidEngineResponse(t *testing.T) {
	for name, body := range map[string]string{
		"empty":         "",
		"non-json":      "panic: internal stack trace /srv/engine/src/main.rs:10",
		"truncated":     `{"score":`,
		"trailing-junk": `{"score":0} trailing`,
	} {
		t.Run(name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				_, _ = w.Write([]byte(body))
			}))
			defer server.Close()

			client, err := New(server.URL, time.Second)
			if err != nil {
				t.Fatalf("New returned error: %v", err)
			}

			_, err = client.Evaluate(context.Background(), []byte(`{}`))
			if !errors.Is(err, ErrInvalidResponse) {
				t.Fatalf("error = %v, want ErrInvalidResponse", err)
			}
		})
	}
}

func TestEvaluateTimesOut(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		select {
		case <-r.Context().Done():
		case <-time.After(300 * time.Millisecond):
		}
	}))
	defer server.Close()

	client, err := New(server.URL, 40*time.Millisecond)
	if err != nil {
		t.Fatalf("New returned error: %v", err)
	}

	start := time.Now()
	_, err = client.Evaluate(context.Background(), []byte(`{}`))
	if !errors.Is(err, ErrTimeout) {
		t.Fatalf("error = %v, want ErrTimeout", err)
	}
	if elapsed := time.Since(start); elapsed > time.Second {
		t.Fatalf("timeout took %v, want well under 1s", elapsed)
	}
}

func TestEvaluateHonorsContextCancellation(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		select {
		case <-r.Context().Done():
		case <-time.After(300 * time.Millisecond):
		}
	}))
	defer server.Close()

	client, err := New(server.URL, time.Second)
	if err != nil {
		t.Fatalf("New returned error: %v", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Millisecond)
	defer cancel()

	_, err = client.Evaluate(ctx, []byte(`{}`))
	if !errors.Is(err, ErrTimeout) {
		t.Fatalf("error = %v, want ErrTimeout", err)
	}
}

func TestEvaluateUnavailableWhenEngineIsClosed(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {}))
	url := server.URL
	server.Close()

	client, err := New(url, 500*time.Millisecond)
	if err != nil {
		t.Fatalf("New returned error: %v", err)
	}

	_, err = client.Evaluate(context.Background(), []byte(`{}`))
	if !errors.Is(err, ErrUnavailable) {
		t.Fatalf("error = %v, want ErrUnavailable", err)
	}
}

func TestHealth(t *testing.T) {
	var (
		mu       sync.Mutex
		requests []string
	)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		requests = append(requests, r.Method+" "+r.URL.Path)
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"service":"solguard-engine","version":"0.1.0","status":"ok"}`))
	}))
	defer server.Close()

	client, err := New(server.URL, time.Second)
	if err != nil {
		t.Fatalf("New returned error: %v", err)
	}

	if err := client.Health(context.Background()); err != nil {
		t.Fatalf("Health returned error: %v", err)
	}

	mu.Lock()
	defer mu.Unlock()
	if len(requests) != 1 || requests[0] != "GET /health" {
		t.Fatalf("requests = %v, want [GET /health]", requests)
	}
}

func TestHealthRejectsNonOKAndInvalidJSON(t *testing.T) {
	cases := []struct {
		name   string
		status int
		body   string
	}{
		{name: "non-200", status: http.StatusServiceUnavailable, body: `{"status":"down"}`},
		{name: "invalid-json", status: http.StatusOK, body: `ok`},
		{name: "empty", status: http.StatusOK, body: ``},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(tc.status)
				_, _ = w.Write([]byte(tc.body))
			}))
			defer server.Close()

			client, err := New(server.URL, time.Second)
			if err != nil {
				t.Fatalf("New returned error: %v", err)
			}

			if err := client.Health(context.Background()); err == nil {
				t.Fatal("Health unexpectedly returned nil")
			}
		})
	}
}

func TestHealthDoesNotLeakTransportError(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {}))
	url := server.URL
	server.Close()

	client, err := New(url, 500*time.Millisecond)
	if err != nil {
		t.Fatalf("New returned error: %v", err)
	}

	err = client.Health(context.Background())
	if !errors.Is(err, ErrUnavailable) {
		t.Fatalf("error = %v, want ErrUnavailable", err)
	}
	if strings.Contains(err.Error(), "dial tcp") {
		t.Fatalf("error leaked transport detail: %v", err)
	}
}
