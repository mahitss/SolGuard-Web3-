// Package engine provides a bounded HTTP client for the SolGuard Rust engine.
package engine

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

const (
	// DefaultURL is the default loopback address of the Rust engine.
	DefaultURL = "http://127.0.0.1:8080"
	// DefaultTimeout is the default timeout for a complete engine HTTP call.
	DefaultTimeout = 5 * time.Second
	// MaxResponseBytes caps how much of an engine response the gateway reads.
	MaxResponseBytes = 1 << 20
)

var (
	// ErrUnavailable indicates the engine could not be reached or failed at
	// the transport layer.
	ErrUnavailable = errors.New("engine unavailable")
	// ErrTimeout indicates the engine call exceeded its timeout or context
	// deadline.
	ErrTimeout = errors.New("engine timeout")
	// ErrResponseTooLarge indicates the engine response exceeded MaxResponseBytes.
	ErrResponseTooLarge = errors.New("engine response too large")
	// ErrInvalidResponse indicates the engine returned a non-JSON or empty body.
	ErrInvalidResponse = errors.New("engine returned an invalid response")
)

// Client is a bounded HTTP client for the Rust engine's JSON API.
type Client struct {
	baseURL    string
	httpClient *http.Client
	authToken  string
}

// Result is a validated JSON response received from the engine.
type Result struct {
	StatusCode int
	Body       []byte
}

// NewDefault returns a client targeting DefaultURL with DefaultTimeout.
func NewDefault() *Client {
	return &Client{
		baseURL:    DefaultURL,
		httpClient: newHTTPClient(DefaultTimeout),
	}
}

// New builds a client for baseURL with an explicit timeout. A non-positive
// timeout falls back to DefaultTimeout.
func New(baseURL string, timeout time.Duration) (*Client, error) {
	baseURL = strings.TrimSpace(baseURL)
	if baseURL == "" {
		baseURL = DefaultURL
	}

	parsed, err := url.Parse(baseURL)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return nil, errors.New("invalid engine URL: expected http:// or https:// URL with a host")
	}

	if timeout <= 0 {
		timeout = DefaultTimeout
	}

	return &Client{
		baseURL:    strings.TrimRight(baseURL, "/"),
		httpClient: newHTTPClient(timeout),
	}, nil
}

// NewFromEnv creates a client from ENGINE_URL (default DefaultURL),
// ENGINE_TIMEOUT (Go duration, default DefaultTimeout), and the optional
// ENGINE_AUTH_TOKEN. When ENGINE_AUTH_TOKEN is non-empty it is sent as
// X-Engine-Token on POST /evaluate and POST /decode-evaluate requests only;
// it is never attached to GET /health, logged, or included in errors.
func NewFromEnv() (*Client, error) {
	baseURL := strings.TrimSpace(os.Getenv("ENGINE_URL"))
	if baseURL == "" {
		baseURL = DefaultURL
	}

	timeout := DefaultTimeout
	if raw := strings.TrimSpace(os.Getenv("ENGINE_TIMEOUT")); raw != "" {
		parsed, err := time.ParseDuration(raw)
		if err != nil || parsed <= 0 {
			return nil, errors.New("invalid ENGINE_TIMEOUT: expected a positive Go duration such as 5s")
		}
		timeout = parsed
	}

	client, err := New(baseURL, timeout)
	if err != nil {
		return nil, err
	}
	client.authToken = os.Getenv("ENGINE_AUTH_TOKEN")
	return client, nil
}

func newHTTPClient(timeout time.Duration) *http.Client {
	return &http.Client{
		Timeout: timeout,
		// The engine endpoint is fixed configuration; do not follow redirects
		// that could send request payloads to an unexpected host.
		CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
}

// Evaluate sends an EvaluateRequest JSON payload to POST /evaluate and returns
// the engine's status code and JSON body. Non-2xx JSON responses from the
// engine are returned as Result values so callers can forward structured
// errors. Transport, timeout, oversize, and non-JSON responses become errors.
func (c *Client) Evaluate(ctx context.Context, payload []byte) (Result, error) {
	return c.postJSON(ctx, "/evaluate", payload)
}

// DecodeEvaluate sends a DecodeEvaluateRequest JSON payload to
// POST /decode-evaluate and returns the engine's status code and JSON body.
// It shares the same response cap, timeout, and error mapping as Evaluate.
func (c *Client) DecodeEvaluate(ctx context.Context, payload []byte) (Result, error) {
	return c.postJSON(ctx, "/decode-evaluate", payload)
}

// postJSON sends payload as a JSON POST to path and validates the bounded
// response. Non-2xx JSON responses from the engine are returned as Result
// values so callers can forward structured errors. Transport, timeout,
// oversize, and non-JSON responses become errors.
func (c *Client) postJSON(ctx context.Context, path string, payload []byte) (Result, error) {
	request, err := http.NewRequestWithContext(
		ctx,
		http.MethodPost,
		c.baseURL+path,
		bytes.NewReader(payload),
	)
	if err != nil {
		return Result{}, fmt.Errorf("%w: build request failed", ErrUnavailable)
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Accept", "application/json")
	if c.authToken != "" {
		request.Header.Set("X-Engine-Token", c.authToken)
	}

	response, err := c.httpClient.Do(request)
	if err != nil {
		return Result{}, classifyTransportError(err)
	}
	defer response.Body.Close()

	body, err := readLimitedBody(response.Body)
	if err != nil {
		return Result{}, err
	}

	if response.StatusCode < 100 || response.StatusCode > 599 {
		return Result{}, ErrInvalidResponse
	}
	if len(body) == 0 || !json.Valid(body) {
		return Result{}, ErrInvalidResponse
	}

	return Result{
		StatusCode: response.StatusCode,
		Body:       body,
	}, nil
}

// Health checks GET /health on the engine. It returns nil only when the engine
// responds with HTTP 200 and a JSON body within the response size cap.
func (c *Client) Health(ctx context.Context) error {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+"/health", nil)
	if err != nil {
		return fmt.Errorf("%w: build request failed", ErrUnavailable)
	}
	request.Header.Set("Accept", "application/json")

	response, err := c.httpClient.Do(request)
	if err != nil {
		return classifyTransportError(err)
	}
	defer response.Body.Close()

	body, err := readLimitedBody(response.Body)
	if err != nil {
		return err
	}
	if response.StatusCode != http.StatusOK || !json.Valid(body) {
		return ErrUnavailable
	}

	return nil
}

func readLimitedBody(reader io.Reader) ([]byte, error) {
	limit := int64(MaxResponseBytes) + 1
	body, err := io.ReadAll(io.LimitReader(reader, limit))
	if err != nil {
		return nil, classifyTransportError(err)
	}
	if len(body) > MaxResponseBytes {
		return nil, ErrResponseTooLarge
	}
	return body, nil
}

func classifyTransportError(err error) error {
	if errors.Is(err, context.DeadlineExceeded) || errors.Is(err, os.ErrDeadlineExceeded) {
		return fmt.Errorf("%w: request deadline exceeded", ErrTimeout)
	}

	var netErr net.Error
	if errors.As(err, &netErr) && netErr.Timeout() {
		return fmt.Errorf("%w: request timed out", ErrTimeout)
	}

	if errors.Is(err, context.Canceled) {
		return fmt.Errorf("%w: request canceled", ErrUnavailable)
	}

	return fmt.Errorf("%w: transport failure", ErrUnavailable)
}
