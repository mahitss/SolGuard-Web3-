package billing

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestMemoryStoreConcurrentRecordEventHasExactlyOneWinner(t *testing.T) {
	store := NewMemoryStore()
	const workers = 64

	start := make(chan struct{})
	results := make(chan bool, workers)
	errs := make(chan error, workers)
	var wg sync.WaitGroup

	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			duplicate, err := store.RecordEvent(context.Background(), "evt_race_1", "payment.succeeded")
			results <- duplicate
			errs <- err
		}()
	}
	close(start)
	wg.Wait()
	close(results)
	close(errs)

	firstDeliveries := 0
	duplicates := 0
	for duplicate := range results {
		if duplicate {
			duplicates++
		} else {
			firstDeliveries++
		}
	}
	for err := range errs {
		if err != nil {
			t.Fatalf("RecordEvent concurrent error: %v", err)
		}
	}
	if firstDeliveries != 1 {
		t.Fatalf("RecordEvent first deliveries = %d, want exactly 1", firstDeliveries)
	}
	if duplicates != workers-1 {
		t.Fatalf("RecordEvent duplicates = %d, want %d", duplicates, workers-1)
	}
}

func TestMemoryStoreRecordEventWithEntitlementIsAtomicAndIdempotent(t *testing.T) {
	store := NewMemoryStore()
	const workers = 32

	start := make(chan struct{})
	var wg sync.WaitGroup
	firstDeliveries := make(chan bool, workers)
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			duplicate, err := store.RecordEventWithEntitlement(
				context.Background(),
				"evt_atomic_1",
				"subscription.active",
				"acct_atomic",
				PlanPro,
				StatusActive,
			)
			if err != nil {
				t.Errorf("RecordEventWithEntitlement error: %v", err)
				return
			}
			firstDeliveries <- duplicate
		}()
	}
	close(start)
	wg.Wait()
	close(firstDeliveries)

	falseCount := 0
	for duplicate := range firstDeliveries {
		if !duplicate {
			falseCount++
		}
	}
	if falseCount != 1 {
		t.Fatalf("RecordEventWithEntitlement first deliveries = %d, want exactly 1", falseCount)
	}

	entitlement, err := store.GetEntitlement(context.Background(), "acct_atomic")
	if err != nil {
		t.Fatalf("GetEntitlement error: %v", err)
	}
	if entitlement.Plan != PlanPro || entitlement.Status != StatusActive {
		t.Fatalf("entitlement = %+v, want pro/active", entitlement)
	}
}

func TestMemoryStoreEntitlementCRUDAndValidation(t *testing.T) {
	store := NewMemoryStore()
	ctx := context.Background()

	if _, err := store.GetEntitlement(ctx, "acct_missing"); !errors.Is(err, ErrEntitlementNotFound) {
		t.Fatalf("missing entitlement error = %v, want ErrEntitlementNotFound", err)
	}
	if err := store.UpsertEntitlement(ctx, "acct_1", PlanPro, StatusActive); err != nil {
		t.Fatalf("UpsertEntitlement pro error: %v", err)
	}
	entitlement, err := store.GetEntitlement(ctx, "acct_1")
	if err != nil {
		t.Fatalf("GetEntitlement error: %v", err)
	}
	if entitlement.AccountID != "acct_1" || entitlement.Plan != PlanPro || entitlement.Status != StatusActive {
		t.Fatalf("entitlement = %+v, want acct_1 pro/active", entitlement)
	}
	if entitlement.UpdatedAt.IsZero() {
		t.Fatal("UpdatedAt is zero, want timestamp")
	}

	if err := store.UpsertEntitlement(ctx, "acct_1", PlanFree, StatusCancelled); err != nil {
		t.Fatalf("UpsertEntitlement free/cancelled error: %v", err)
	}
	entitlement, err = store.GetEntitlement(ctx, "acct_1")
	if err != nil {
		t.Fatalf("GetEntitlement after downgrade error: %v", err)
	}
	if entitlement.Plan != PlanFree || entitlement.Status != StatusCancelled {
		t.Fatalf("downgraded entitlement = %+v, want free/cancelled", entitlement)
	}

	cases := []struct {
		name      string
		accountID string
		plan      string
		status    string
	}{
		{name: "empty account", accountID: " ", plan: PlanPro, status: StatusActive},
		{name: "invalid plan", accountID: "acct_1", plan: "enterprise", status: StatusActive},
		{name: "invalid status", accountID: "acct_1", plan: PlanPro, status: "past_due"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if err := store.UpsertEntitlement(ctx, tc.accountID, tc.plan, tc.status); !errors.Is(err, ErrInvalidEntitlement) {
				t.Fatalf("UpsertEntitlement error = %v, want ErrInvalidEntitlement", err)
			}
		})
	}
}

func TestOpenStoreFromEnvDefaultsToMemoryWhenDatabaseURLUnset(t *testing.T) {
	t.Setenv(DatabaseURLEnvVar, "")
	store, err := OpenStoreFromEnv(context.Background())
	if err != nil {
		t.Fatalf("OpenStoreFromEnv error: %v", err)
	}
	if _, ok := store.(*MemoryStore); !ok {
		t.Fatalf("OpenStoreFromEnv returned %T, want *MemoryStore", store)
	}

	t.Setenv(DatabaseURLEnvVar, "   ")
	store, err = OpenStoreFromEnv(context.Background())
	if err != nil {
		t.Fatalf("OpenStoreFromEnv whitespace error: %v", err)
	}
	if _, ok := store.(*MemoryStore); !ok {
		t.Fatalf("OpenStoreFromEnv whitespace returned %T, want *MemoryStore", store)
	}
}

func TestDatabaseURLErrorsAreSanitizedAndNeverEchoCredentials(t *testing.T) {
	const secret = "super-secret-db-password-42"
	cases := []struct {
		name     string
		rawURL   string
		wantErr  error
		deadline time.Duration
	}{
		{
			name:    "malformed url",
			rawURL:  "not-a-postgres-url?password=" + secret,
			wantErr: ErrInvalidDatabaseURL,
		},
		{
			name:    "wrong scheme",
			rawURL:  "http://user:" + secret + "@example.com:5432/db",
			wantErr: ErrInvalidDatabaseURL,
		},
		{
			name:     "unreachable host",
			rawURL:   "postgres://user:" + secret + "@127.0.0.1:1/db?sslmode=disable",
			wantErr:  ErrDatabaseUnavailable,
			deadline: 800 * time.Millisecond,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			defer cancel()
			if tc.deadline > 0 {
				ctx, cancel = context.WithTimeout(context.Background(), tc.deadline)
				defer cancel()
			}
			store, err := NewPostgresStore(ctx, tc.rawURL)
			if store != nil {
				_ = store.Close()
				t.Fatal("NewPostgresStore returned non-nil store for bad URL")
			}
			if !errors.Is(err, tc.wantErr) {
				t.Fatalf("NewPostgresStore error = %v, want %v", err, tc.wantErr)
			}
			message := err.Error()
			for _, forbidden := range []string{secret, tc.rawURL, "postgres://", "password"} {
				if strings.Contains(message, forbidden) {
					t.Fatalf("error leaked %q: %s", forbidden, message)
				}
			}
		})
	}
}

func TestProcessorFromEnvFailureDoesNotEchoDatabaseURL(t *testing.T) {
	const secret = "dodo-secret-and-db-secret-99"
	t.Setenv(EnvVar, secret)
	t.Setenv(DatabaseURLEnvVar, "not-a-url?secret="+secret)
	processor, err := NewProcessorFromEnv(context.Background())
	if processor != nil {
		t.Fatal("NewProcessorFromEnv returned processor for malformed DATABASE_URL")
	}
	if !errors.Is(err, ErrInvalidDatabaseURL) {
		t.Fatalf("NewProcessorFromEnv error = %v, want ErrInvalidDatabaseURL", err)
	}
	if strings.Contains(err.Error(), secret) || strings.Contains(err.Error(), "not-a-url") {
		t.Fatalf("NewProcessorFromEnv error leaked credential/URL: %v", err)
	}
}
