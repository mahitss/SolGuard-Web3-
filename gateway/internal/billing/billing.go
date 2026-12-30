// Package billing verifies and processes optional Dodo Payments webhooks.
//
// Billing is strictly optional: when DODO_PAYMENTS_WEBHOOK_SECRET is unset or
// empty, the gateway reports billing as unconfigured. Webhook signatures are
// verified with constant-time HMAC-SHA256 comparison, and processed event IDs
// are deduplicated in memory. No secrets or payment payloads are logged.
package billing

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"sync"
)

// EnvVar names the optional Dodo Payments webhook signing secret.
const EnvVar = "DODO_PAYMENTS_WEBHOOK_SECRET"

// Webhook header names accepted by the gateway. Header names are matched
// case-insensitively by net/http.
const (
	SignatureHeader          = "webhook-signature"
	AlternateSignatureHeader = "X-Dodo-Signature"
	WebhookIDHeader          = "webhook-id"
)

const (
	maxEventIDLength   = 256
	maxEventTypeLength = 100
)

// Structured errors returned by the billing processor.
var (
	ErrNotConfigured    = errors.New("billing is not configured")
	ErrInvalidSignature = errors.New("invalid webhook signature")
	ErrInvalidJSON      = errors.New("invalid webhook JSON")
	ErrInvalidEvent     = errors.New("invalid webhook event")
)

// Event is the minimal verified webhook event shape needed for idempotent
// in-memory processing. Full customer/payment payloads are never retained.
type Event struct {
	ID   string
	Type string
}

// Outcome describes the result of processing a verified webhook event.
type Outcome struct {
	Status    string `json:"status"`
	EventID   string `json:"event_id"`
	EventType string `json:"event_type"`
}

// Processor verifies webhook signatures and records processed event IDs in
// memory. It is safe for concurrent use.
type Processor struct {
	secret    string
	mu        sync.Mutex
	processed map[string]string
}

// NewFromEnv builds a Processor from DODO_PAYMENTS_WEBHOOK_SECRET. An unset or
// empty value produces an unconfigured Processor rather than an error so local
// development works without billing credentials.
func NewFromEnv() *Processor {
	return New(os.Getenv(EnvVar))
}

// New builds a Processor with the provided webhook signing secret. A blank
// secret disables processing and causes Configured to return false.
func New(secret string) *Processor {
	if strings.TrimSpace(secret) == "" {
		secret = ""
	}
	return &Processor{
		secret:    secret,
		processed: make(map[string]string),
	}
}

// Configured reports whether a webhook signing secret is configured.
func (p *Processor) Configured() bool {
	return p != nil && p.secret != ""
}

// Verify reports whether signature is a valid HMAC-SHA256 of body under the
// configured secret.
func (p *Processor) Verify(body []byte, signature string) bool {
	if !p.Configured() {
		return false
	}
	return VerifySignature(p.secret, body, signature)
}

// VerifySignature verifies a webhook signature using constant-time comparison.
//
// A signature may be a hex or base64 HMAC-SHA256 digest, optionally prefixed
// with common scheme labels such as "sha256=", "v1=", or "v1," and optionally
// containing multiple space-separated signatures.
func VerifySignature(secret string, body []byte, signature string) bool {
	if secret == "" {
		return false
	}
	trimmed := strings.TrimSpace(signature)
	if trimmed == "" {
		return false
	}

	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write(body)
	expected := mac.Sum(nil)

	matched := 0
	for _, token := range signatureTokens(trimmed) {
		decoded, ok := decodeSignature(token)
		if !ok {
			continue
		}
		matched |= subtle.ConstantTimeCompare(expected, decoded)
	}
	return matched == 1
}

// signatureTokens splits a header value into candidate encoded signatures and
// strips optional scheme prefixes.
func signatureTokens(raw string) []string {
	fields := strings.FieldsFunc(raw, func(r rune) bool {
		switch r {
		case ',', ' ', '\t', '\r', '\n':
			return true
		default:
			return false
		}
	})
	tokens := make([]string, 0, len(fields))
	for _, field := range fields {
		token := strings.TrimSpace(field)
		if token == "" {
			continue
		}
		lower := strings.ToLower(token)
		if lower == "v1" || lower == "sha256" {
			continue
		}
		if strings.HasPrefix(lower, "sha256=") {
			token = token[len("sha256="):]
		} else if strings.HasPrefix(lower, "v1=") {
			token = token[len("v1="):]
		}
		if token != "" {
			tokens = append(tokens, token)
		}
	}
	return tokens
}

// decodeSignature decodes a 32-byte HMAC digest from hex or base64.
func decodeSignature(candidate string) ([]byte, bool) {
	if len(candidate) == sha256.Size*2 {
		if decoded, err := hex.DecodeString(candidate); err == nil && len(decoded) == sha256.Size {
			return decoded, true
		}
	}
	encodings := []*base64.Encoding{
		base64.StdEncoding,
		base64.RawStdEncoding,
		base64.URLEncoding,
		base64.RawURLEncoding,
	}
	for _, encoding := range encodings {
		if decoded, err := encoding.DecodeString(candidate); err == nil && len(decoded) == sha256.Size {
			return decoded, true
		}
	}
	return nil, false
}

type rawEvent struct {
	ID           string `json:"id"`
	EventID      string `json:"event_id"`
	EventIDCamel string `json:"eventId"`
	Type         string `json:"type"`
	EventType    string `json:"event_type"`
}

// ParseEvent extracts the minimal event ID and type from a verified webhook
// JSON object. headerEventID is used as a fallback when the payload has no ID.
func ParseEvent(body []byte, headerEventID string) (Event, error) {
	trimmed := bytes.TrimSpace(body)
	if len(trimmed) == 0 || trimmed[0] != '{' {
		return Event{}, ErrInvalidJSON
	}
	var raw rawEvent
	if err := json.Unmarshal(trimmed, &raw); err != nil {
		return Event{}, ErrInvalidJSON
	}
	id := strings.TrimSpace(firstNonEmpty(raw.ID, raw.EventID, raw.EventIDCamel, headerEventID))
	eventType := strings.TrimSpace(firstNonEmpty(raw.Type, raw.EventType))
	if id == "" || eventType == "" || len(id) > maxEventIDLength || len(eventType) > maxEventTypeLength {
		return Event{}, ErrInvalidEvent
	}
	return Event{ID: id, Type: eventType}, nil
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return value
		}
	}
	return ""
}

// Process verifies the signature, parses the event, and applies in-memory
// event-ID deduplication. Replayed event IDs return Status "duplicate" without
// being processed again. Supported lifecycle events return "processed";
// unknown event types are acknowledged with "ignored".
func (p *Processor) Process(body []byte, signature string, headerEventID string) (Outcome, error) {
	if !p.Configured() {
		return Outcome{}, ErrNotConfigured
	}
	if !p.Verify(body, signature) {
		return Outcome{}, ErrInvalidSignature
	}
	event, err := ParseEvent(body, headerEventID)
	if err != nil {
		return Outcome{}, err
	}

	p.mu.Lock()
	defer p.mu.Unlock()
	if p.processed == nil {
		p.processed = make(map[string]string)
	}
	if _, exists := p.processed[event.ID]; exists {
		return Outcome{
			Status:    "duplicate",
			EventID:   event.ID,
			EventType: event.Type,
		}, nil
	}
	p.processed[event.ID] = event.Type

	status := "ignored"
	switch event.Type {
	case "payment.succeeded", "subscription.active", "subscription.cancelled":
		status = "processed"
	}
	return Outcome{
		Status:    status,
		EventID:   event.ID,
		EventType: event.Type,
	}, nil
}
