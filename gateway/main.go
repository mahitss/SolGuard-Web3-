package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log"
	"math"
	"net"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/mahitss/solguard/gateway/internal/auth"
	"github.com/mahitss/solguard/gateway/internal/billing"
	"github.com/mahitss/solguard/gateway/internal/engine"
	"github.com/mahitss/solguard/gateway/internal/ratelimit"
)

const (
	serviceName = "solguard-gateway"

	defaultPort                 = "8080"
	maxRequestBodyBytes         = 1 << 20
	engineHealthTimeout         = 1 * time.Second
	billingEntitlementTimeout   = 2 * time.Second
	serverReadHeaderTime        = 5 * time.Second
	serverReadTime              = 10 * time.Second
	serverWriteTime             = 15 * time.Second
	serverIdleTime              = 60 * time.Second
	serverMaxHeaderBytes        = 16 << 10
	accountIDHeader             = "X-Account-ID"
	corsAllowedHeaders          = "Content-Type, X-API-Key, X-Account-ID"
	defaultProRateLimitRequests = 300

	fallbackErrorJSON = `{"error":{"code":"internal_error","message":"Failed to encode response."}}`
)

type healthResponse struct {
	Service string `json:"service"`
	Status  string `json:"status"`
	Engine  string `json:"engine,omitempty"`
}

type errorEnvelope struct {
	Error errorBody `json:"error"`
}

type errorBody struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

type gatewayConfig struct {
	Engine        *engine.Client
	Limiter       *ratelimit.Limiter
	ProLimiter    *ratelimit.Limiter
	AllowedOrigin string
	Auth          *auth.Authenticator
	Billing       *billing.Processor
	LogWriter     io.Writer
}

type gateway struct {
	engine        *engine.Client
	limiter       *ratelimit.Limiter
	proLimiter    *ratelimit.Limiter
	allowedOrigin string
	auth          *auth.Authenticator
	billing       *billing.Processor
	logMu         sync.Mutex
	logWriter     io.Writer
}

func newGateway(cfg gatewayConfig) *gateway {
	limiter := cfg.Limiter
	if limiter == nil {
		limiter = ratelimit.New(ratelimit.DefaultLimit, ratelimit.DefaultWindow)
	}
	proLimiter := cfg.ProLimiter
	if proLimiter == nil {
		// Preserve existing single-limiter behavior when no separate Pro limiter
		// is configured (for example in tests and embedded uses).
		proLimiter = limiter
	}
	logWriter := cfg.LogWriter
	if logWriter == nil {
		logWriter = io.Discard
	}

	return &gateway{
		engine:        cfg.Engine,
		limiter:       limiter,
		proLimiter:    proLimiter,
		allowedOrigin: strings.TrimSpace(cfg.AllowedOrigin),
		auth:          cfg.Auth,
		billing:       cfg.Billing,
		logWriter:     logWriter,
	}
}

// newMux keeps the original default handler constructor for health checks and
// tests that do not need custom dependencies.
func newMux() http.Handler {
	return newGateway(gatewayConfig{
		Engine:  engine.NewDefault(),
		Limiter: ratelimit.New(ratelimit.DefaultLimit, ratelimit.DefaultWindow),
	}).routes()
}

func (g *gateway) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/health", g.handleHealth)
	mux.HandleFunc("/v1/simulate", g.handleSimulate)
	mux.HandleFunc("/v1/decode-evaluate", g.handleDecodeEvaluate)
	mux.HandleFunc("/v1/billing/status", g.handleBillingStatus)
	mux.HandleFunc("/webhooks/dodo", g.handleDodoWebhook)
	mux.HandleFunc("/", g.handleNotFound)
	return g.withRequestLogging(mux)
}

func (g *gateway) handleNotFound(w http.ResponseWriter, r *http.Request) {
	g.applyCORS(w, r)
	writeError(w, http.StatusNotFound, "not_found", "Route not found.")
}

func (g *gateway) handleHealth(w http.ResponseWriter, r *http.Request) {
	g.applyCORS(w, r)
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", http.MethodGet)
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is supported for /health.")
		return
	}

	engineStatus := "unavailable"
	if g.engine != nil {
		ctx, cancel := context.WithTimeout(r.Context(), engineHealthTimeout)
		defer cancel()
		if err := g.engine.Health(ctx); err == nil {
			engineStatus = "ok"
		}
	}

	writeJSON(w, http.StatusOK, healthResponse{
		Service: serviceName,
		Status:  "ok",
		Engine:  engineStatus,
	})
}

type engineRoute struct {
	path        string
	bodyMessage string
	call        func(context.Context, []byte) (engine.Result, error)
}

func (g *gateway) handleSimulate(w http.ResponseWriter, r *http.Request) {
	g.handleEngineRoute(w, r, engineRoute{
		path:        "/v1/simulate",
		bodyMessage: "Request body must contain an EvaluateRequest JSON object.",
		call: func(ctx context.Context, body []byte) (engine.Result, error) {
			return g.engine.Evaluate(ctx, body)
		},
	})
}

func (g *gateway) handleDecodeEvaluate(w http.ResponseWriter, r *http.Request) {
	g.handleEngineRoute(w, r, engineRoute{
		path:        "/v1/decode-evaluate",
		bodyMessage: "Request body must contain a DecodeEvaluateRequest JSON object.",
		call: func(ctx context.Context, body []byte) (engine.Result, error) {
			return g.engine.DecodeEvaluate(ctx, body)
		},
	})
}

func (g *gateway) handleEngineRoute(w http.ResponseWriter, r *http.Request, route engineRoute) {
	corsAllowed := g.applyCORS(w, r)

	if r.Method == http.MethodOptions && corsAllowed {
		w.Header().Set("Access-Control-Allow-Methods", "POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", corsAllowedHeaders)
		w.Header().Set("Access-Control-Max-Age", "600")
		w.WriteHeader(http.StatusNoContent)
		return
	}

	if r.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is supported for "+route.path+".")
		return
	}

	decision := g.rateLimiterForRequest(r).Allow(clientKey(r))
	if !decision.Allowed {
		retryAfter := int(math.Ceil(decision.RetryAfter.Seconds()))
		if retryAfter < 1 {
			retryAfter = 1
		}
		w.Header().Set("Retry-After", strconv.Itoa(retryAfter))
		writeError(w, http.StatusTooManyRequests, "rate_limited", "Too many requests; retry later.")
		return
	}

	if g.auth.Enabled() && !g.auth.Authorize(r.Header.Get("X-API-Key")) {
		writeError(w, http.StatusUnauthorized, "unauthorized", "Missing or invalid API key.")
		return
	}

	if r.ContentLength > maxRequestBodyBytes {
		writeError(w, http.StatusRequestEntityTooLarge, "payload_too_large", "Request body exceeds the 1 MiB limit.")
		return
	}
	if r.Body == nil {
		writeError(w, http.StatusBadRequest, "invalid_json", route.bodyMessage)
		return
	}

	limitedBody := http.MaxBytesReader(w, r.Body, maxRequestBodyBytes)
	body, err := io.ReadAll(limitedBody)
	if err != nil {
		var maxBytesErr *http.MaxBytesError
		if errors.As(err, &maxBytesErr) {
			writeError(w, http.StatusRequestEntityTooLarge, "payload_too_large", "Request body exceeds the 1 MiB limit.")
			return
		}
		writeError(w, http.StatusBadRequest, "invalid_request", "Failed to read request body.")
		return
	}
	if len(body) > maxRequestBodyBytes {
		writeError(w, http.StatusRequestEntityTooLarge, "payload_too_large", "Request body exceeds the 1 MiB limit.")
		return
	}

	if !isJSONObject(body) {
		writeError(w, http.StatusBadRequest, "invalid_json", "Request body must be a valid JSON object.")
		return
	}

	if g.engine == nil {
		writeError(w, http.StatusBadGateway, "engine_unavailable", "Engine is unavailable.")
		return
	}

	result, err := route.call(r.Context(), body)
	if err != nil {
		writeEngineError(w, err)
		return
	}

	writeRawJSON(w, result.StatusCode, result.Body)
}

// handleDodoWebhook verifies and processes optional Dodo Payments webhooks.
// The signing secret is never logged or returned, and signature verification
// happens before any JSON decoding. When billing is unconfigured the endpoint
// returns 503 billing_not_configured.
func (g *gateway) handleDodoWebhook(w http.ResponseWriter, r *http.Request) {
	g.applyCORS(w, r)

	if r.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is supported for /webhooks/dodo.")
		return
	}

	if g.billing == nil || !g.billing.Configured() {
		writeError(w, http.StatusServiceUnavailable, "billing_not_configured", "Dodo Payments billing webhook is not configured.")
		return
	}

	if r.ContentLength > maxRequestBodyBytes {
		writeError(w, http.StatusRequestEntityTooLarge, "payload_too_large", "Request body exceeds the 1 MiB limit.")
		return
	}

	var body []byte
	if r.Body != nil {
		limitedBody := http.MaxBytesReader(w, r.Body, maxRequestBodyBytes)
		var err error
		body, err = io.ReadAll(limitedBody)
		if err != nil {
			var maxBytesErr *http.MaxBytesError
			if errors.As(err, &maxBytesErr) {
				writeError(w, http.StatusRequestEntityTooLarge, "payload_too_large", "Request body exceeds the 1 MiB limit.")
				return
			}
			writeError(w, http.StatusBadRequest, "invalid_request", "Failed to read request body.")
			return
		}
	}
	if len(body) > maxRequestBodyBytes {
		writeError(w, http.StatusRequestEntityTooLarge, "payload_too_large", "Request body exceeds the 1 MiB limit.")
		return
	}

	signature := r.Header.Get(billing.SignatureHeader)
	if strings.TrimSpace(signature) == "" {
		signature = r.Header.Get(billing.AlternateSignatureHeader)
	}
	outcome, err := g.billing.ProcessContext(r.Context(), body, signature, r.Header.Get(billing.WebhookIDHeader))
	if err != nil {
		switch {
		case errors.Is(err, billing.ErrNotConfigured):
			writeError(w, http.StatusServiceUnavailable, "billing_not_configured", "Dodo Payments billing webhook is not configured.")
		case errors.Is(err, billing.ErrInvalidSignature):
			writeError(w, http.StatusUnauthorized, "invalid_signature", "Invalid or missing webhook signature.")
		case errors.Is(err, billing.ErrInvalidJSON):
			writeError(w, http.StatusBadRequest, "invalid_json", "Webhook body must be a valid JSON event object.")
		case errors.Is(err, billing.ErrStoreUnavailable):
			writeError(w, http.StatusServiceUnavailable, "billing_store_unavailable", "Billing store is unavailable.")
		default:
			writeError(w, http.StatusBadRequest, "invalid_event", "Webhook event must include an id and type.")
		}
		return
	}

	writeJSON(w, http.StatusOK, outcome)
}

const maxBillingAccountIDLength = 256

// handleBillingStatus returns a read-only entitlement status without exposing
// customer PII. API key authentication and rate limiting apply when configured.
func (g *gateway) handleBillingStatus(w http.ResponseWriter, r *http.Request) {
	corsAllowed := g.applyCORS(w, r)
	if r.Method == http.MethodOptions && corsAllowed {
		w.Header().Set("Access-Control-Allow-Methods", "GET, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", corsAllowedHeaders)
		w.Header().Set("Access-Control-Max-Age", "600")
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", http.MethodGet)
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is supported for /v1/billing/status.")
		return
	}

	decision := g.limiter.Allow(clientKey(r))
	if !decision.Allowed {
		retryAfter := int(math.Ceil(decision.RetryAfter.Seconds()))
		if retryAfter < 1 {
			retryAfter = 1
		}
		w.Header().Set("Retry-After", strconv.Itoa(retryAfter))
		writeError(w, http.StatusTooManyRequests, "rate_limited", "Too many requests; retry later.")
		return
	}

	if g.auth.Enabled() && !g.auth.Authorize(r.Header.Get("X-API-Key")) {
		writeError(w, http.StatusUnauthorized, "unauthorized", "Missing or invalid API key.")
		return
	}

	accountID := strings.TrimSpace(r.URL.Query().Get("account_id"))
	if accountID == "" || len(accountID) > maxBillingAccountIDLength {
		writeError(w, http.StatusBadRequest, "invalid_account_id", "Query parameter account_id is required and must be at most 256 characters.")
		return
	}

	var store billing.Store
	if g.billing != nil {
		store = g.billing.Store()
	}
	if store == nil {
		writeError(w, http.StatusServiceUnavailable, "billing_store_unavailable", "Billing store is unavailable.")
		return
	}

	entitlement, err := store.GetEntitlement(r.Context(), accountID)
	if err != nil {
		switch {
		case errors.Is(err, billing.ErrEntitlementNotFound):
			entitlement = billing.Entitlement{
				AccountID: accountID,
				Plan:      billing.PlanFree,
				Status:    billing.StatusActive,
			}
		case errors.Is(err, billing.ErrInvalidEntitlement):
			writeError(w, http.StatusBadRequest, "invalid_account_id", "Query parameter account_id is invalid.")
			return
		default:
			writeError(w, http.StatusServiceUnavailable, "billing_store_unavailable", "Billing store is unavailable.")
			return
		}
	}

	writeJSON(w, http.StatusOK, entitlement)
}

const (
	requestIDHeader        = "X-Request-ID"
	maxRequestIDLength     = 128
	generatedRequestIDSize = 16
)

type requestIDContextKey struct{}

type requestLogEntry struct {
	Method     string `json:"method"`
	Path       string `json:"path"`
	Status     int    `json:"status"`
	DurationMS int64  `json:"duration_ms"`
	RequestID  string `json:"request_id"`
}

type statusRecorder struct {
	http.ResponseWriter
	status      int
	wroteHeader bool
}

func (r *statusRecorder) WriteHeader(status int) {
	if r.wroteHeader {
		return
	}
	r.status = status
	r.wroteHeader = true
	r.ResponseWriter.WriteHeader(status)
}

func (r *statusRecorder) Write(body []byte) (int, error) {
	if !r.wroteHeader {
		r.WriteHeader(http.StatusOK)
	}
	return r.ResponseWriter.Write(body)
}

// sanitizeRequestID accepts only bounded, header-safe identifier characters so
// client input cannot inject log lines or response headers. Invalid values are
// discarded and replaced with a generated identifier.
func sanitizeRequestID(candidate string) string {
	candidate = strings.TrimSpace(candidate)
	if len(candidate) == 0 || len(candidate) > maxRequestIDLength {
		return ""
	}
	for i := 0; i < len(candidate); i++ {
		char := candidate[i]
		switch {
		case char >= 'a' && char <= 'z':
		case char >= 'A' && char <= 'Z':
		case char >= '0' && char <= '9':
		case char == '-', char == '_', char == '.', char == ':':
		default:
			return ""
		}
	}
	return candidate
}

func generateRequestID() string {
	random := make([]byte, generatedRequestIDSize)
	if _, err := rand.Read(random); err == nil {
		return hex.EncodeToString(random)
	}
	return strconv.FormatInt(time.Now().UnixNano(), 16)
}

// withRequestLogging assigns or preserves a sanitized X-Request-ID, echoes it
// on every response, and emits one structured JSON access log line per request.
// API keys, headers, and request/response bodies are never logged.
func (g *gateway) withRequestLogging(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requestID := sanitizeRequestID(r.Header.Get(requestIDHeader))
		if requestID == "" {
			requestID = generateRequestID()
		}
		w.Header().Set(requestIDHeader, requestID)
		r = r.WithContext(context.WithValue(r.Context(), requestIDContextKey{}, requestID))

		recorder := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		started := time.Now()
		next.ServeHTTP(recorder, r)

		g.logRequest(requestLogEntry{
			Method:     r.Method,
			Path:       r.URL.Path,
			Status:     recorder.status,
			DurationMS: time.Since(started).Milliseconds(),
			RequestID:  requestID,
		})
	})
}

func (g *gateway) logRequest(entry requestLogEntry) {
	line, err := json.Marshal(entry)
	if err != nil {
		return
	}
	line = append(line, '\n')

	g.logMu.Lock()
	_, writeErr := g.logWriter.Write(line)
	g.logMu.Unlock()
	if writeErr != nil {
		log.Printf("%s: write request log: %v", serviceName, writeErr)
	}
}

func (g *gateway) applyCORS(w http.ResponseWriter, r *http.Request) bool {
	if g.allowedOrigin == "" {
		return false
	}

	if g.allowedOrigin == "*" {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		return true
	}

	w.Header().Add("Vary", "Origin")
	if r.Header.Get("Origin") != g.allowedOrigin {
		return false
	}
	w.Header().Set("Access-Control-Allow-Origin", g.allowedOrigin)
	return true
}

// rateLimiterForRequest selects the configured Pro limiter only when the
// request carries an X-Account-ID whose stored entitlement is pro/active.
// Missing headers, unknown/cancelled accounts, unconfigured stores, and lookup
// errors all fall back to the default limiter.
func (g *gateway) rateLimiterForRequest(r *http.Request) *ratelimit.Limiter {
	if g == nil || g.limiter == nil {
		return nil
	}
	if g.proLimiter == nil || g.proLimiter == g.limiter || g.billing == nil {
		return g.limiter
	}
	accountID := strings.TrimSpace(r.Header.Get(accountIDHeader))
	if accountID == "" || len(accountID) > maxBillingAccountIDLength {
		return g.limiter
	}
	store := g.billing.Store()
	if store == nil {
		return g.limiter
	}
	ctx, cancel := context.WithTimeout(r.Context(), billingEntitlementTimeout)
	defer cancel()
	entitlement, err := store.GetEntitlement(ctx, accountID)
	if err != nil {
		return g.limiter
	}
	if entitlement.Plan == billing.PlanPro && entitlement.Status == billing.StatusActive {
		return g.proLimiter
	}
	return g.limiter
}

func clientKey(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil && host != "" {
		return host
	}
	if remote := strings.TrimSpace(r.RemoteAddr); remote != "" {
		return remote
	}
	return "unknown"
}

// isJSONObject performs a lightweight syntax/type check only. The engine owns
// full EvaluateRequest schema validation and returns structured JSON errors.
func isJSONObject(body []byte) bool {
	trimmed := bytes.TrimSpace(body)
	if len(trimmed) == 0 || trimmed[0] != '{' {
		return false
	}
	return json.Valid(trimmed)
}

func writeEngineError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, engine.ErrTimeout):
		writeError(w, http.StatusGatewayTimeout, "engine_timeout", "Engine request timed out.")
	case errors.Is(err, engine.ErrResponseTooLarge):
		writeError(w, http.StatusBadGateway, "engine_response_too_large", "Engine response exceeded the 1 MiB limit.")
	case errors.Is(err, engine.ErrInvalidResponse):
		writeError(w, http.StatusBadGateway, "engine_invalid_response", "Engine returned an invalid response.")
	default:
		writeError(w, http.StatusBadGateway, "engine_unavailable", "Engine is unavailable.")
	}
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, errorEnvelope{
		Error: errorBody{
			Code:    code,
			Message: message,
		},
	})
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	body, err := json.Marshal(payload)
	if err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = w.Write([]byte(fallbackErrorJSON))
		return
	}
	writeRawJSON(w, status, body)
}

func writeRawJSON(w http.ResponseWriter, status int, body []byte) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	if _, err := w.Write(body); err != nil {
		log.Printf("write response: %v", err)
	}
}

func newHTTPServer(addr string, handler http.Handler) *http.Server {
	return &http.Server{
		Addr:              addr,
		Handler:           handler,
		ReadHeaderTimeout: serverReadHeaderTime,
		ReadTimeout:       serverReadTime,
		WriteTimeout:      serverWriteTime,
		IdleTimeout:       serverIdleTime,
		MaxHeaderBytes:    serverMaxHeaderBytes,
	}
}

func loadRateLimitConfig() (int, time.Duration, error) {
	limit := ratelimit.DefaultLimit
	if raw := strings.TrimSpace(os.Getenv("RATE_LIMIT_REQUESTS")); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed <= 0 {
			return 0, 0, errors.New("invalid RATE_LIMIT_REQUESTS: expected a positive integer")
		}
		limit = parsed
	}

	window := ratelimit.DefaultWindow
	if raw := strings.TrimSpace(os.Getenv("RATE_LIMIT_WINDOW")); raw != "" {
		parsed, err := time.ParseDuration(raw)
		if err != nil || parsed <= 0 {
			return 0, 0, errors.New("invalid RATE_LIMIT_WINDOW: expected a positive Go duration such as 60s")
		}
		window = parsed
	}

	return limit, window, nil
}

func loadProRateLimit() (int, error) {
	limit := defaultProRateLimitRequests
	if raw := strings.TrimSpace(os.Getenv("PRO_RATE_LIMIT_REQUESTS")); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed <= 0 {
			return 0, errors.New("invalid PRO_RATE_LIMIT_REQUESTS: expected a positive integer")
		}
		limit = parsed
	}
	return limit, nil
}

func main() {
	port := strings.TrimSpace(os.Getenv("PORT"))
	if port == "" {
		port = defaultPort
	}

	engineClient, err := engine.NewFromEnv()
	if err != nil {
		log.Fatalf("%s: %v", serviceName, err)
	}

	limit, window, err := loadRateLimitConfig()
	if err != nil {
		log.Fatalf("%s: %v", serviceName, err)
	}
	proLimit, err := loadProRateLimit()
	if err != nil {
		log.Fatalf("%s: %v", serviceName, err)
	}
	autoMigrate, err := billing.AutoMigrateEnabledFromEnv()
	if err != nil {
		log.Fatalf("%s: %v", serviceName, err)
	}

	authenticator, err := auth.NewFromEnv()
	if err != nil {
		log.Fatalf("%s: %v", serviceName, err)
	}

	billingCtx, cancelBilling := context.WithTimeout(context.Background(), 5*time.Second)
	billingProcessor, err := billing.NewProcessorFromEnv(billingCtx)
	cancelBilling()
	if err != nil {
		log.Fatalf("%s: billing store configuration error: %v", serviceName, err)
	}
	if autoMigrate {
		if err := billing.MigrateStore(context.Background(), billingProcessor.Store()); err != nil {
			log.Fatalf("%s: billing database migration error: %v", serviceName, err)
		}
	}

	gw := newGateway(gatewayConfig{
		Engine:        engineClient,
		Limiter:       ratelimit.New(limit, window),
		ProLimiter:    ratelimit.New(proLimit, window),
		AllowedOrigin: os.Getenv("ALLOWED_ORIGIN"),
		Auth:          authenticator,
		Billing:       billingProcessor,
		LogWriter:     os.Stdout,
	})
	server := newHTTPServer(":"+port, gw.routes())

	log.Printf("%s listening on :%s", serviceName, port)
	if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatalf("%s: server error: %v", serviceName, err)
	}
}
