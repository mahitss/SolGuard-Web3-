package billing

import (
	"context"
	"errors"
	"strings"
	"sync"
	"time"
)

// DatabaseURLEnvVar names the optional PostgreSQL-compatible connection URL.
// When unset or empty, the gateway uses an in-memory billing store.
const DatabaseURLEnvVar = "DATABASE_URL"

// Plan and entitlement status values persisted by billing stores.
const (
	PlanFree        = "free"
	PlanPro         = "pro"
	StatusActive    = "active"
	StatusCancelled = "cancelled"
)

const maxAccountIDLength = 256

// Structured store errors. None of these errors include connection strings,
// credentials, account IDs, or customer payloads.
var (
	ErrEntitlementNotFound = errors.New("entitlement not found")
	ErrInvalidEntitlement  = errors.New("invalid entitlement")
	ErrInvalidDatabaseURL  = errors.New("invalid DATABASE_URL for billing store")
	ErrDatabaseUnavailable = errors.New("billing database is unavailable")
	ErrStoreUnavailable    = errors.New("billing store unavailable")
)

// Entitlement is the durable billing state for one account. UpdatedAt is kept
// for operational diagnostics and is not serialized by the public status
// endpoint.
type Entitlement struct {
	AccountID string    `json:"account_id"`
	Plan      string    `json:"plan"`
	Status    string    `json:"status"`
	UpdatedAt time.Time `json:"-"`
}

// Store abstracts webhook event deduplication and subscription entitlements.
// Implementations must make RecordEvent atomic under concurrent deliveries.
type Store interface {
	RecordEvent(ctx context.Context, eventID, eventType string) (isDuplicate bool, err error)
	UpsertEntitlement(ctx context.Context, accountID, plan, status string) error
	GetEntitlement(ctx context.Context, accountID string) (Entitlement, error)
}

// eventEntitlementStore is an optional atomic extension used by the built-in
// stores so a lifecycle event and its entitlement update commit together.
type eventEntitlementStore interface {
	RecordEventWithEntitlement(
		ctx context.Context,
		eventID, eventType, accountID, plan, status string,
	) (isDuplicate bool, err error)
}

func validateEntitlementFields(accountID, plan, status string) error {
	trimmedAccountID := strings.TrimSpace(accountID)
	if trimmedAccountID == "" || len(trimmedAccountID) > maxAccountIDLength {
		return ErrInvalidEntitlement
	}
	if plan != PlanFree && plan != PlanPro {
		return ErrInvalidEntitlement
	}
	if status != StatusActive && status != StatusCancelled {
		return ErrInvalidEntitlement
	}
	return nil
}

// MemoryStore is the zero-config local development implementation of Store.
// It is safe for concurrent use.
type MemoryStore struct {
	mu           sync.Mutex
	events       map[string]string
	entitlements map[string]Entitlement
}

// NewMemoryStore builds an empty in-memory billing store.
func NewMemoryStore() *MemoryStore {
	return &MemoryStore{
		events:       make(map[string]string),
		entitlements: make(map[string]Entitlement),
	}
}

// RecordEvent atomically records an event ID. The first caller receives
// isDuplicate == false; every concurrent or later caller for the same event ID
// receives isDuplicate == true.
func (s *MemoryStore) RecordEvent(ctx context.Context, eventID, eventType string) (bool, error) {
	if s == nil {
		return false, ErrStoreUnavailable
	}
	if err := ctx.Err(); err != nil {
		return false, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.events == nil {
		s.events = make(map[string]string)
	}
	if _, exists := s.events[eventID]; exists {
		return true, nil
	}
	s.events[eventID] = eventType
	return false, nil
}

// RecordEventWithEntitlement atomically records an event and updates the
// account entitlement under the same lock.
func (s *MemoryStore) RecordEventWithEntitlement(
	ctx context.Context,
	eventID, eventType, accountID, plan, status string,
) (bool, error) {
	if s == nil {
		return false, ErrStoreUnavailable
	}
	if err := ctx.Err(); err != nil {
		return false, err
	}
	if err := validateEntitlementFields(accountID, plan, status); err != nil {
		return false, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.events == nil {
		s.events = make(map[string]string)
	}
	if s.entitlements == nil {
		s.entitlements = make(map[string]Entitlement)
	}
	if _, exists := s.events[eventID]; exists {
		return true, nil
	}
	s.events[eventID] = eventType
	s.entitlements[strings.TrimSpace(accountID)] = Entitlement{
		AccountID: strings.TrimSpace(accountID),
		Plan:      plan,
		Status:    status,
		UpdatedAt: time.Now().UTC(),
	}
	return false, nil
}

// UpsertEntitlement creates or replaces an account's plan and status.
func (s *MemoryStore) UpsertEntitlement(ctx context.Context, accountID, plan, status string) error {
	if s == nil {
		return ErrStoreUnavailable
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	if err := validateEntitlementFields(accountID, plan, status); err != nil {
		return err
	}
	trimmedAccountID := strings.TrimSpace(accountID)
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.entitlements == nil {
		s.entitlements = make(map[string]Entitlement)
	}
	s.entitlements[trimmedAccountID] = Entitlement{
		AccountID: trimmedAccountID,
		Plan:      plan,
		Status:    status,
		UpdatedAt: time.Now().UTC(),
	}
	return nil
}

// GetEntitlement returns the stored entitlement or ErrEntitlementNotFound.
func (s *MemoryStore) GetEntitlement(ctx context.Context, accountID string) (Entitlement, error) {
	if s == nil {
		return Entitlement{}, ErrStoreUnavailable
	}
	if err := ctx.Err(); err != nil {
		return Entitlement{}, err
	}
	trimmedAccountID := strings.TrimSpace(accountID)
	if trimmedAccountID == "" || len(trimmedAccountID) > maxAccountIDLength {
		return Entitlement{}, ErrInvalidEntitlement
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	entitlement, exists := s.entitlements[trimmedAccountID]
	if !exists {
		return Entitlement{}, ErrEntitlementNotFound
	}
	return entitlement, nil
}

// Close implements io.Closer for symmetry with persistent stores.
func (s *MemoryStore) Close() error {
	return nil
}
