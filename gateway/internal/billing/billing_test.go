package billing

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"strings"
	"testing"
)

const testSecret = "whsec_test_dodo_secret"

func signBody(secret string, body []byte) []byte {
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write(body)
	return mac.Sum(nil)
}

func TestVerifySignatureAcceptsValidHexAndBase64(t *testing.T) {
	body := []byte(`{"id":"evt_1","type":"payment.succeeded"}`)
	mac := signBody(testSecret, body)
	hexSignature := hex.EncodeToString(mac)
	base64Signature := base64.StdEncoding.EncodeToString(mac)

	validSignatures := []string{
		hexSignature,
		base64Signature,
		"sha256=" + hexSignature,
		"v1=" + base64Signature,
		"v1," + base64Signature,
		"v1," + base64Signature + " v1," + hexSignature,
	}
	for _, signature := range validSignatures {
		if !VerifySignature(testSecret, body, signature) {
			t.Errorf("VerifySignature rejected valid signature %q", signature)
		}
	}
}

func TestVerifySignatureRejectsInvalidOrMissing(t *testing.T) {
	body := []byte(`{"id":"evt_1","type":"payment.succeeded"}`)
	mac := signBody(testSecret, body)
	wrongBody := []byte(`{"id":"evt_1","type":"subscription.cancelled"}`)

	cases := []struct {
		name      string
		secret    string
		body      []byte
		signature string
	}{
		{name: "empty secret", secret: "", body: body, signature: hex.EncodeToString(mac)},
		{name: "empty signature", secret: testSecret, body: body, signature: ""},
		{name: "whitespace signature", secret: testSecret, body: body, signature: "   "},
		{name: "malformed signature", secret: testSecret, body: body, signature: "not-a-signature"},
		{name: "wrong secret", secret: "different-secret", body: body, signature: hex.EncodeToString(mac)},
		{name: "tampered body", secret: testSecret, body: wrongBody, signature: hex.EncodeToString(mac)},
		{name: "wrong hex length", secret: testSecret, body: body, signature: "abcdef"},
		{name: "wrong digest", secret: testSecret, body: body, signature: base64.StdEncoding.EncodeToString(make([]byte, sha256.Size))},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if VerifySignature(tc.secret, tc.body, tc.signature) {
				t.Fatalf("VerifySignature accepted invalid signature %q", tc.signature)
			}
		})
	}
}

func TestProcessorConfigurationAndSignature(t *testing.T) {
	if (&Processor{}).Configured() {
		t.Fatal("zero Processor must not be configured")
	}
	if New("   ").Configured() {
		t.Fatal("blank secret must not configure Processor")
	}
	processor := New(testSecret)
	if !processor.Configured() {
		t.Fatal("non-empty secret must configure Processor")
	}

	body := []byte(`{"id":"evt_1","type":"payment.succeeded"}`)
	signature := hex.EncodeToString(signBody(testSecret, body))
	if !processor.Verify(body, signature) {
		t.Fatal("Processor.Verify rejected valid signature")
	}
	if processor.Verify(body, "invalid") {
		t.Fatal("Processor.Verify accepted invalid signature")
	}
}

func TestProcessorProcessesCoreEventsIdempotently(t *testing.T) {
	processor := New(testSecret)
	eventTypes := []string{
		"payment.succeeded",
		"subscription.active",
		"subscription.cancelled",
	}
	for index, eventType := range eventTypes {
		body := []byte(`{"id":"evt_` + string(rune('a'+index)) + `","type":"` + eventType + `"}`)
		signature := hex.EncodeToString(signBody(testSecret, body))

		first, err := processor.Process(body, signature, "")
		if err != nil {
			t.Fatalf("Process(%s) error: %v", eventType, err)
		}
		if first.Status != "processed" {
			t.Fatalf("Process(%s) status = %q, want processed", eventType, first.Status)
		}
		if first.EventType != eventType {
			t.Fatalf("Process(%s) event type = %q", eventType, first.EventType)
		}

		replay, err := processor.Process(body, signature, "")
		if err != nil {
			t.Fatalf("replay Process(%s) error: %v", eventType, err)
		}
		if replay.Status != "duplicate" {
			t.Fatalf("replay Process(%s) status = %q, want duplicate", eventType, replay.Status)
		}
		if replay.EventID != first.EventID {
			t.Fatalf("replay event ID = %q, want %q", replay.EventID, first.EventID)
		}
	}
}

func TestProcessorUsesWebhookIDHeaderFallbackAndIgnoresUnknownType(t *testing.T) {
	processor := New(testSecret)
	body := []byte(`{"type":"customer.created"}`)
	signature := base64.StdEncoding.EncodeToString(signBody(testSecret, body))

	first, err := processor.Process(body, signature, "evt_header_1")
	if err != nil {
		t.Fatalf("Process error: %v", err)
	}
	if first.Status != "ignored" || first.EventID != "evt_header_1" {
		t.Fatalf("outcome = %+v, want ignored with header event ID", first)
	}
	replay, err := processor.Process(body, signature, "evt_header_1")
	if err != nil {
		t.Fatalf("replay Process error: %v", err)
	}
	if replay.Status != "duplicate" {
		t.Fatalf("replay status = %q, want duplicate", replay.Status)
	}
}

func TestProcessorErrors(t *testing.T) {
	processor := New(testSecret)
	body := []byte(`{"id":"evt_1","type":"payment.succeeded"}`)
	signature := hex.EncodeToString(signBody(testSecret, body))

	if _, err := New("").Process(body, signature, ""); !errors.Is(err, ErrNotConfigured) {
		t.Fatalf("unconfigured Process error = %v, want ErrNotConfigured", err)
	}
	if _, err := processor.Process(body, "invalid", ""); !errors.Is(err, ErrInvalidSignature) {
		t.Fatalf("invalid signature Process error = %v, want ErrInvalidSignature", err)
	}

	malformed := []byte(`{"id":`)
	malformedSig := hex.EncodeToString(signBody(testSecret, malformed))
	if _, err := processor.Process(malformed, malformedSig, ""); !errors.Is(err, ErrInvalidJSON) {
		t.Fatalf("malformed JSON Process error = %v, want ErrInvalidJSON", err)
	}

	missingFields := []byte(`{"type":"payment.succeeded"}`)
	missingSig := hex.EncodeToString(signBody(testSecret, missingFields))
	if _, err := processor.Process(missingFields, missingSig, ""); !errors.Is(err, ErrInvalidEvent) {
		t.Fatalf("missing ID Process error = %v, want ErrInvalidEvent", err)
	}
}

func TestParseEventRejectsNonObjectAndTrailingGarbage(t *testing.T) {
	cases := [][]byte{
		nil,
		[]byte(`null`),
		[]byte(`[]`),
		[]byte(`"hello"`),
		[]byte(`{"id":"evt_1","type":"payment.succeeded"} trailing`),
	}
	for _, body := range cases {
		if _, err := ParseEvent(body, "evt_header"); !errors.Is(err, ErrInvalidJSON) {
			t.Errorf("ParseEvent(%q) error = %v, want ErrInvalidJSON", body, err)
		}
	}
}

func processSignedEvent(t *testing.T, processor *Processor, eventID, eventType, payload string) Outcome {
	t.Helper()
	body := []byte(`{"id":"` + eventID + `","type":"` + eventType + `"` + payload + `}`)
	signature := hex.EncodeToString(signBody(testSecret, body))
	outcome, err := processor.ProcessContext(context.Background(), body, signature, "")
	if err != nil {
		t.Fatalf("ProcessContext(%s) error: %v", eventType, err)
	}
	return outcome
}

func TestProcessorLifecycleEventsUpdateEntitlements(t *testing.T) {
	store := NewMemoryStore()
	processor := NewWithStore(testSecret, store)

	// payment.succeeded upgrades to pro/active.
	outcome := processSignedEvent(
		t,
		processor,
		"evt_pay_1",
		"payment.succeeded",
		`,"data":{"account_id":"acct_pay","customer_email":"alice@example.com"}`,
	)
	if outcome.Status != "processed" {
		t.Fatalf("payment.succeeded status = %q, want processed", outcome.Status)
	}
	entitlement, err := store.GetEntitlement(context.Background(), "acct_pay")
	if err != nil {
		t.Fatalf("GetEntitlement(acct_pay): %v", err)
	}
	if entitlement.Plan != PlanPro || entitlement.Status != StatusActive {
		t.Fatalf("payment.succeeded entitlement = %+v, want pro/active", entitlement)
	}

	// subscription.active with metadata.account_id also upgrades to pro/active.
	outcome = processSignedEvent(
		t,
		processor,
		"evt_sub_active_1",
		"subscription.active",
		`,"data":{"metadata":{"account_id":"acct_meta"}}`,
	)
	if outcome.Status != "processed" {
		t.Fatalf("subscription.active status = %q, want processed", outcome.Status)
	}
	entitlement, err = store.GetEntitlement(context.Background(), "acct_meta")
	if err != nil {
		t.Fatalf("GetEntitlement(acct_meta): %v", err)
	}
	if entitlement.Plan != PlanPro || entitlement.Status != StatusActive {
		t.Fatalf("subscription.active entitlement = %+v, want pro/active", entitlement)
	}

	// subscription.cancelled downgrades to free/cancelled.
	outcome = processSignedEvent(
		t,
		processor,
		"evt_sub_cancel_1",
		"subscription.cancelled",
		`,"account_id":"acct_meta"`,
	)
	if outcome.Status != "processed" {
		t.Fatalf("subscription.cancelled status = %q, want processed", outcome.Status)
	}
	entitlement, err = store.GetEntitlement(context.Background(), "acct_meta")
	if err != nil {
		t.Fatalf("GetEntitlement after cancel: %v", err)
	}
	if entitlement.Plan != PlanFree || entitlement.Status != StatusCancelled {
		t.Fatalf("cancelled entitlement = %+v, want free/cancelled", entitlement)
	}

	// Replaying the cancellation event ID is idempotent and does not reprocess.
	replay := processSignedEvent(
		t,
		processor,
		"evt_sub_cancel_1",
		"subscription.cancelled",
		`,"account_id":"acct_meta"`,
	)
	if replay.Status != "duplicate" {
		t.Fatalf("replayed cancellation status = %q, want duplicate", replay.Status)
	}
}

func TestProcessorIgnoresUnknownEventWithoutUpdatingEntitlement(t *testing.T) {
	store := NewMemoryStore()
	processor := NewWithStore(testSecret, store)
	outcome := processSignedEvent(
		t,
		processor,
		"evt_unknown_1",
		"customer.created",
		`,"data":{"account_id":"acct_unknown"}`,
	)
	if outcome.Status != "ignored" {
		t.Fatalf("unknown event status = %q, want ignored", outcome.Status)
	}
	if _, err := store.GetEntitlement(context.Background(), "acct_unknown"); !errors.Is(err, ErrEntitlementNotFound) {
		t.Fatalf("unknown event entitlement error = %v, want ErrEntitlementNotFound", err)
	}
}

func TestProcessorConvertsStoreErrorsToSanitizedSentinel(t *testing.T) {
	store := &failingStore{err: errors.New("postgres://user:secret@host/db failed")}
	processor := NewWithStore(testSecret, store)
	body := []byte(`{"id":"evt_store_fail","type":"payment.succeeded","account_id":"acct_1"}`)
	signature := hex.EncodeToString(signBody(testSecret, body))
	_, err := processor.ProcessContext(context.Background(), body, signature, "")
	if !errors.Is(err, ErrStoreUnavailable) {
		t.Fatalf("ProcessContext error = %v, want ErrStoreUnavailable", err)
	}
	if strings.Contains(err.Error(), "secret") || strings.Contains(err.Error(), "postgres://") {
		t.Fatalf("ProcessContext leaked store error: %v", err)
	}
}

type failingStore struct {
	err error
}

func (s *failingStore) RecordEvent(context.Context, string, string) (bool, error) {
	return false, s.err
}

func (s *failingStore) UpsertEntitlement(context.Context, string, string, string) error {
	return s.err
}

func (s *failingStore) GetEntitlement(context.Context, string) (Entitlement, error) {
	return Entitlement{}, s.err
}
