package billing

import (
	"context"
	"errors"
	"os"
	"strings"
	"testing"

	"github.com/mahitss/solguard/gateway/migrations"
)

func TestAutoMigrateEnabledFromEnv(t *testing.T) {
	t.Run("unset", func(t *testing.T) {
		previous, hadPrevious := os.LookupEnv(AutoMigrateEnvVar)
		if err := os.Unsetenv(AutoMigrateEnvVar); err != nil {
			t.Fatalf("unset %s: %v", AutoMigrateEnvVar, err)
		}
		t.Cleanup(func() {
			if hadPrevious {
				_ = os.Setenv(AutoMigrateEnvVar, previous)
			} else {
				_ = os.Unsetenv(AutoMigrateEnvVar)
			}
		})
		enabled, err := AutoMigrateEnabledFromEnv()
		if err != nil {
			t.Fatalf("AutoMigrateEnabledFromEnv() error: %v", err)
		}
		if enabled {
			t.Fatal("AutoMigrateEnabledFromEnv() = true, want false")
		}
	})

	cases := []struct {
		name string
		raw  string
		want bool
	}{
		{name: "empty", raw: "", want: false},
		{name: "false", raw: "false", want: false},
		{name: "zero", raw: "0", want: false},
		{name: "true", raw: "true", want: true},
		{name: "one", raw: "1", want: true},
		{name: "trimmed uppercase true", raw: "  TRUE  ", want: true},
		{name: "trimmed uppercase false", raw: " False ", want: false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv(AutoMigrateEnvVar, tc.raw)
			enabled, err := AutoMigrateEnabledFromEnv()
			if err != nil {
				t.Fatalf("AutoMigrateEnabledFromEnv(%q) error: %v", tc.raw, err)
			}
			if enabled != tc.want {
				t.Fatalf("AutoMigrateEnabledFromEnv(%q) = %v, want %v", tc.raw, enabled, tc.want)
			}
		})
	}

	for _, raw := range []string{"yes", "on", "2", "enabled", "true,false"} {
		t.Run("invalid "+raw, func(t *testing.T) {
			t.Setenv(AutoMigrateEnvVar, raw)
			enabled, err := AutoMigrateEnabledFromEnv()
			if enabled {
				t.Fatalf("AutoMigrateEnabledFromEnv(%q) = true, want false", raw)
			}
			if !errors.Is(err, ErrInvalidAutoMigrate) {
				t.Fatalf("AutoMigrateEnabledFromEnv(%q) error = %v, want ErrInvalidAutoMigrate", raw, err)
			}
			if strings.Contains(err.Error(), raw) {
				t.Fatalf("AutoMigrateEnabledFromEnv error echoed raw value: %v", err)
			}
		})
	}
}

type migratingStubStore struct {
	*MemoryStore
	err   error
	calls int
}

func (s *migratingStubStore) Migrate(context.Context) error {
	s.calls++
	return s.err
}

func TestMigrateStore(t *testing.T) {
	t.Run("memory store no-op", func(t *testing.T) {
		if err := MigrateStore(context.Background(), NewMemoryStore()); err != nil {
			t.Fatalf("MigrateStore(memory) error: %v", err)
		}
	})

	t.Run("nil store no-op", func(t *testing.T) {
		if err := MigrateStore(context.Background(), nil); err != nil {
			t.Fatalf("MigrateStore(nil) error: %v", err)
		}
	})

	t.Run("migrator success", func(t *testing.T) {
		stub := &migratingStubStore{MemoryStore: NewMemoryStore()}
		if err := MigrateStore(context.Background(), stub); err != nil {
			t.Fatalf("MigrateStore() error: %v", err)
		}
		if stub.calls != 1 {
			t.Fatalf("Migrate calls = %d, want 1", stub.calls)
		}
	})

	t.Run("migrator failure is sanitized", func(t *testing.T) {
		const secret = "postgres://user:super-secret@db.example/app"
		stub := &migratingStubStore{
			MemoryStore: NewMemoryStore(),
			err:         errors.New("driver message for " + secret),
		}
		err := MigrateStore(context.Background(), stub)
		if !errors.Is(err, ErrMigrationFailed) {
			t.Fatalf("MigrateStore() error = %v, want ErrMigrationFailed", err)
		}
		if strings.Contains(err.Error(), secret) || strings.Contains(err.Error(), "postgres://") {
			t.Fatalf("MigrateStore() leaked credential/URL: %v", err)
		}
		if stub.calls != 1 {
			t.Fatalf("Migrate calls = %d, want 1", stub.calls)
		}
	})

	t.Run("nil postgres store sanitized", func(t *testing.T) {
		var store *PostgresStore
		if err := store.Migrate(context.Background()); !errors.Is(err, ErrStoreUnavailable) {
			t.Fatalf("nil PostgresStore.Migrate error = %v, want ErrStoreUnavailable", err)
		}
		if err := MigrateStore(context.Background(), store); !errors.Is(err, ErrMigrationFailed) {
			t.Fatalf("MigrateStore(nil PostgresStore) error = %v, want ErrMigrationFailed", err)
		}
	})
}

func TestEmbeddedBillingMigrationIsIdempotentSQL(t *testing.T) {
	sql := strings.ToUpper(migrations.BillingSQL)
	if strings.Count(sql, "CREATE TABLE") != 2 {
		t.Fatalf("embedded SQL CREATE TABLE count = %d, want 2", strings.Count(sql, "CREATE TABLE"))
	}
	if strings.Count(sql, "CREATE TABLE IF NOT EXISTS") != 2 {
		t.Fatalf("embedded SQL CREATE TABLE IF NOT EXISTS count = %d, want 2", strings.Count(sql, "CREATE TABLE IF NOT EXISTS"))
	}
	for _, table := range []string{"BILLING_EVENTS", "ENTITLEMENTS"} {
		if !strings.Contains(sql, table) {
			t.Fatalf("embedded SQL missing table %s", table)
		}
	}
}
