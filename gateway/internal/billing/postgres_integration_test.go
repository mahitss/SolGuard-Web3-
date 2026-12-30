//go:build integration

package billing

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

var integrationIDSequence atomic.Uint64

func uniqueIntegrationID(prefix string) string {
	return fmt.Sprintf(
		"%s_%d_%d",
		prefix,
		time.Now().UTC().UnixNano(),
		integrationIDSequence.Add(1),
	)
}

func openIntegrationStore(t *testing.T) *PostgresStore {
	t.Helper()
	rawURL := strings.TrimSpace(os.Getenv("TEST_DATABASE_URL"))
	if rawURL == "" {
		t.Skip("TEST_DATABASE_URL is not set; skipping PostgreSQL integration tests")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	store, err := NewPostgresStore(ctx, rawURL)
	if err != nil {
		t.Fatalf("NewPostgresStore: %v", err)
	}
	t.Cleanup(func() {
		_ = store.Close()
	})
	return store
}

func cleanupIntegrationRows(
	t *testing.T,
	store *PostgresStore,
	eventIDs []string,
	accountIDs []string,
) {
	t.Helper()
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		for _, eventID := range eventIDs {
			_, _ = store.db.ExecContext(
				ctx,
				`DELETE FROM billing_events WHERE event_id = $1`,
				eventID,
			)
		}
		for _, accountID := range accountIDs {
			_, _ = store.db.ExecContext(
				ctx,
				`DELETE FROM entitlements WHERE account_id = $1`,
				accountID,
			)
		}
	})
}

func TestPostgresIntegrationMigrateIsIdempotent(t *testing.T) {
	store := openIntegrationStore(t)
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	if err := store.Migrate(ctx); err != nil {
		t.Fatalf("first Migrate: %v", err)
	}
	if err := store.Migrate(ctx); err != nil {
		t.Fatalf("second Migrate: %v", err)
	}
}

func TestPostgresIntegrationConcurrentRecordEvent(t *testing.T) {
	store := openIntegrationStore(t)
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	if err := store.Migrate(ctx); err != nil {
		t.Fatalf("Migrate: %v", err)
	}
	eventID := uniqueIntegrationID("evt_it_race")
	cleanupIntegrationRows(t, store, []string{eventID}, nil)

	const workers = 16
	start := make(chan struct{})
	var waitGroup sync.WaitGroup
	var fresh atomic.Int64
	var duplicates atomic.Int64
	errCh := make(chan error, workers)

	for range workers {
		waitGroup.Add(1)
		go func() {
			defer waitGroup.Done()
			<-start
			isDuplicate, err := store.RecordEvent(ctx, eventID, "payment.succeeded")
			if err != nil {
				errCh <- err
				return
			}
			if isDuplicate {
				duplicates.Add(1)
			} else {
				fresh.Add(1)
			}
		}()
	}
	close(start)
	waitGroup.Wait()
	close(errCh)

	for err := range errCh {
		t.Fatalf("RecordEvent: %v", err)
	}
	if fresh.Load() != 1 {
		t.Fatalf("fresh event inserts = %d, want 1", fresh.Load())
	}
	if duplicates.Load() != workers-1 {
		t.Fatalf("duplicate event inserts = %d, want %d", duplicates.Load(), workers-1)
	}
}

func TestPostgresIntegrationRecordEventWithEntitlementAtomicAndIdempotent(t *testing.T) {
	store := openIntegrationStore(t)
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	if err := store.Migrate(ctx); err != nil {
		t.Fatalf("Migrate: %v", err)
	}
	eventID := uniqueIntegrationID("evt_it_atomic")
	accountID := uniqueIntegrationID("acct_it_atomic")
	cleanupIntegrationRows(t, store, []string{eventID}, []string{accountID})

	isDuplicate, err := store.RecordEventWithEntitlement(
		ctx,
		eventID,
		"subscription.active",
		accountID,
		PlanPro,
		StatusActive,
	)
	if err != nil {
		t.Fatalf("RecordEventWithEntitlement first call: %v", err)
	}
	if isDuplicate {
		t.Fatal("RecordEventWithEntitlement first call marked duplicate")
	}

	var recordedEventType string
	if err := store.db.QueryRowContext(
		ctx,
		`SELECT event_type FROM billing_events WHERE event_id = $1`,
		eventID,
	).Scan(&recordedEventType); err != nil {
		t.Fatalf("query billing_events: %v", err)
	}
	if recordedEventType != "subscription.active" {
		t.Fatalf("recorded event_type = %q, want subscription.active", recordedEventType)
	}

	entitlement, err := store.GetEntitlement(ctx, accountID)
	if err != nil {
		t.Fatalf("GetEntitlement after atomic write: %v", err)
	}
	if entitlement.Plan != PlanPro || entitlement.Status != StatusActive {
		t.Fatalf("entitlement = %+v, want pro/active", entitlement)
	}

	// Replaying the same event ID with conflicting state must be ignored and
	// must not modify the entitlement written by the original event.
	isDuplicate, err = store.RecordEventWithEntitlement(
		ctx,
		eventID,
		"subscription.cancelled",
		accountID,
		PlanFree,
		StatusCancelled,
	)
	if err != nil {
		t.Fatalf("RecordEventWithEntitlement replay: %v", err)
	}
	if !isDuplicate {
		t.Fatal("RecordEventWithEntitlement replay was not marked duplicate")
	}

	entitlement, err = store.GetEntitlement(ctx, accountID)
	if err != nil {
		t.Fatalf("GetEntitlement after replay: %v", err)
	}
	if entitlement.Plan != PlanPro || entitlement.Status != StatusActive {
		t.Fatalf("entitlement after replay = %+v, want unchanged pro/active", entitlement)
	}
}

func TestPostgresIntegrationGetEntitlementUnknownFallbackAndTransitions(t *testing.T) {
	store := openIntegrationStore(t)
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	if err := store.Migrate(ctx); err != nil {
		t.Fatalf("Migrate: %v", err)
	}
	unknownAccountID := uniqueIntegrationID("acct_it_unknown")
	if _, err := store.GetEntitlement(ctx, unknownAccountID); !errors.Is(err, ErrEntitlementNotFound) {
		t.Fatalf("GetEntitlement(unknown) error = %v, want ErrEntitlementNotFound", err)
	}
	// The billing status contract maps a missing row to the default free/active
	// entitlement; this store-level read reports ErrEntitlementNotFound so the
	// caller can apply that default.

	accountID := uniqueIntegrationID("acct_it_transition")
	activateEventID := uniqueIntegrationID("evt_it_activate")
	cancelEventID := uniqueIntegrationID("evt_it_cancel")
	cleanupIntegrationRows(t, store, []string{activateEventID, cancelEventID}, []string{accountID})

	if isDuplicate, err := store.RecordEventWithEntitlement(
		ctx,
		activateEventID,
		"subscription.active",
		accountID,
		PlanPro,
		StatusActive,
	); err != nil {
		t.Fatalf("activate RecordEventWithEntitlement: %v", err)
	} else if isDuplicate {
		t.Fatal("activate event unexpectedly marked duplicate")
	}

	entitlement, err := store.GetEntitlement(ctx, accountID)
	if err != nil {
		t.Fatalf("GetEntitlement after activate: %v", err)
	}
	if entitlement.Plan != PlanPro || entitlement.Status != StatusActive {
		t.Fatalf("entitlement after activate = %+v, want pro/active", entitlement)
	}

	if isDuplicate, err := store.RecordEventWithEntitlement(
		ctx,
		cancelEventID,
		"subscription.cancelled",
		accountID,
		PlanFree,
		StatusCancelled,
	); err != nil {
		t.Fatalf("cancel RecordEventWithEntitlement: %v", err)
	} else if isDuplicate {
		t.Fatal("cancel event unexpectedly marked duplicate")
	}

	entitlement, err = store.GetEntitlement(ctx, accountID)
	if err != nil {
		t.Fatalf("GetEntitlement after cancel: %v", err)
	}
	if entitlement.Plan != PlanFree || entitlement.Status != StatusCancelled {
		t.Fatalf("entitlement after cancel = %+v, want free/cancelled", entitlement)
	}
}
