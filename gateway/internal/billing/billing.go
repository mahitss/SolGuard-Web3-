// Package billing verifies and processes optional Dodo Payments webhooks.
//
// Billing is strictly optional: when DODO_PAYMENTS_WEBHOOK_SECRET is unset or
// empty, the gateway reports billing as unconfigured. Webhook signatures are
// verified with constant-time HMAC-SHA256 comparison. Processed event IDs and
// subscription entitlements are persisted through a Store (in-memory by
// default, optional PostgreSQL-compatible storage via DATABASE_URL). No
// secrets or payment payloads are logged.
package billing

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"strings"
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
// processing and entitlement updates. Full customer/payment payloads are never
// retained.
type Event struct {
	ID        string
	Type      string
	AccountID string
}

// Outcome describes the result of processing a verified webhook event.
type Outcome struct {
	Status    string `json:"status"`
	EventID   string `json:"event_id"`
	EventType string `json:"event_type"`
}

// Processor verifies webhook signatures and records events and entitlements
// through a Store. It is safe for concurrent use when the Store is.
type Processor struct {
	secret string
	store  Store
}

// NewFromEnv builds an in-memory Processor from DODO_PAYMENTS_WEBHOOK_SECRET.
// An unset or empty value produces an unconfigured Processor rather than an
// error so local development works without billing credentials.
func NewFromEnv() *Processor {
	return New(os.Getenv(EnvVar))
}

// NewProcessorFromEnv opens the optional DATABASE_URL billing store and builds
// a Processor from DODO_PAYMENTS_WEBHOOK_SECRET. Unset DATABASE_URL selects the
// in-memory store; malformed or unreachable database configuration returns a
// sanitized error for fail-fast startup.
func NewProcessorFromEnv(ctx context.Context) (*Processor, error) {
	store, err := OpenStoreFromEnv(ctx)
	if err != nil {
		return nil, err
	}
	return NewWithStore(os.Getenv(EnvVar), store), nil
}

// New builds an in-memory Processor with the provided webhook signing secret.
// A blank secret disables processing and causes Configured to return false.
func New(secret string) *Processor {
	return NewWithStore(secret, NewMemoryStore())
}

// NewWithStore builds a Processor with the provided signing secret and Store.
// A nil Store falls back to a new MemoryStore.
func NewWithStore(secret string, store Store) *Processor {
	if strings.TrimSpace(secret) == "" {
		secret = ""
	}
	if store == nil {
		store = NewMemoryStore()
	}
	return &Processor{
		secret: secret,
		store:  store,
	}
}

// Store returns the processor's backing store, or nil for a nil/unwired
// processor.
func (p *Processor) Store() Store {
	if p == nil {
		return nil
	}
	return p.store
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

type rawEventMetadata struct {
	AccountID  string `json:"account_id"`
	CustomerID string `json:"customer_id"`
}

type rawEventData struct {
	AccountID  string           `json:"account_id"`
	CustomerID string           `json:"customer_id"`
	Metadata   rawEventMetadata `json:"metadata"`
}

type rawEvent struct {
	ID           string       `json:"id"`
	EventID      string       `json:"event_id"`
	EventIDCamel string       `json:"eventId"`
	Type         string       `json:"type"`
	EventType    string       `json:"event_type"`
	AccountID    string       `json:"account_id"`
	CustomerID   string       `json:"customer_id"`
	Data         rawEventData `json:"data"`
}

// ParseEvent extracts the minimal event ID, type, and optional account
// identifier from a verified webhook JSON object. headerEventID is used as a
// fallback when the payload has no ID. Customer PII such as email or name is
// never parsed or retained.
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
	accountID := strings.TrimSpace(firstNonEmpty(
		raw.AccountID,
		raw.Data.AccountID,
		raw.Data.Metadata.AccountID,
		raw.CustomerID,
		raw.Data.CustomerID,
		raw.Data.Metadata.CustomerID,
	))
	if len(accountID) > maxAccountIDLength {
		return Event{}, ErrInvalidEvent
	}
	return Event{ID: id, Type: eventType, AccountID: accountID}, nil
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return value
		}
	}
	return ""
}

// Process verifies and handles a webhook using a background context. Prefer
// ProcessContext in HTTP handlers so store calls honor request cancellation.
func (p *Processor) Process(body []byte, signature string, headerEventID string) (Outcome, error) {
	return p.ProcessContext(context.Background(), body, signature, headerEventID)
}

// ProcessContext verifies the signature, parses the event, records its ID
// through the Store, and applies lifecycle entitlement updates. Replayed event
// IDs return Status "duplicate" without modifying entitlements. Supported
// lifecycle events return "processed"; unknown event types return "ignored".
func (p *Processor) ProcessContext(ctx context.Context, body []byte, signature string, headerEventID string) (Outcome, error) {
	if p == nil || !p.Configured() {
		return Outcome{}, ErrNotConfigured
	}
	if !p.Verify(body, signature) {
		return Outcome{}, ErrInvalidSignature
	}
	event, err := ParseEvent(body, headerEventID)
	if err != nil {
		return Outcome{}, err
	}
	if p.store == nil {
		return Outcome{}, ErrStoreUnavailable
	}
	if ctx == nil {
		ctx = context.Background()
	}

	plan, entitlementStatus, lifecycle := entitlementForEvent(event.Type)
	if lifecycle && event.AccountID != "" {
		if err := validateEntitlementFields(event.AccountID, plan, entitlementStatus); err != nil {
			return Outcome{}, ErrInvalidEvent
		}
		if atomicStore, ok := p.store.(eventEntitlementStore); ok {
			duplicate, err := atomicStore.RecordEventWithEntitlement(
				ctx,
				event.ID,
				event.Type,
				event.AccountID,
				plan,
				entitlementStatus,
			)
			if err != nil {
				return Outcome{}, ErrStoreUnavailable
			}
			if duplicate {
				return duplicateOutcome(event), nil
			}
			return Outcome{
				Status:    "processed",
				EventID:   event.ID,
				EventType: event.Type,
			}, nil
		}
	}

	duplicate, err := p.store.RecordEvent(ctx, event.ID, event.Type)
	if err != nil {
		return Outcome{}, ErrStoreUnavailable
	}
	if duplicate {
		return duplicateOutcome(event), nil
	}

	status := "ignored"
	if lifecycle {
		status = "processed"
		if event.AccountID != "" {
			if err := p.store.UpsertEntitlement(ctx, event.AccountID, plan, entitlementStatus); err != nil {
				return Outcome{}, ErrStoreUnavailable
			}
		}
	}
	return Outcome{
		Status:    status,
		EventID:   event.ID,
		EventType: event.Type,
	}, nil
}

func duplicateOutcome(event Event) Outcome {
	return Outcome{
		Status:    "duplicate",
		EventID:   event.ID,
		EventType: event.Type,
	}
}

// entitlementForEvent maps supported lifecycle events to entitlement state.
// payment.succeeded and subscription.active upgrade to Pro/active;
// subscription.cancelled downgrades to Free and marks the entitlement
// cancelled.
func entitlementForEvent(eventType string) (plan, status string, ok bool) {
	switch eventType {
	case "payment.succeeded", "subscription.active":
		return PlanPro, StatusActive, true
	case "subscription.cancelled":
		return PlanFree, StatusCancelled, true
	default:
		return "", "", false
	}
}
