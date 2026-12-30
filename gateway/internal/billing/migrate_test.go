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

func TestBillingMigrationsAreStrictlyOrderedAndComplete(t *testing.T) {
	if len(billingMigrations) != 1 {
		t.Fatalf("billingMigrations length = %d, want 1", len(billingMigrations))
	}
	if billingMigrations[0].version != "001_billing" {
		t.Fatalf("first migration version = %q, want 001_billing", billingMigrations[0].version)
	}
	if billingMigrations[0].sql != migrations.BillingSQL {
		t.Fatal("first migration SQL does not match embedded migrations.BillingSQL")
	}

	seen := make(map[string]struct{}, len(billingMigrations))
	previousVersion := ""
	for index, migration := range billingMigrations {
		version := strings.TrimSpace(migration.version)
		if version == "" {
			t.Fatalf("migration %d has empty version", index)
		}
		if version != migration.version {
			t.Fatalf("migration %d version %q has surrounding whitespace", index, migration.version)
		}
		if _, exists := seen[version]; exists {
			t.Fatalf("migration %d duplicates version %q", index, version)
		}
		if index > 0 && version <= previousVersion {
			t.Fatalf(
				"migration %d version %q is not strictly greater than previous %q",
				index,
				version,
				previousVersion,
			)
		}
		if strings.TrimSpace(migration.sql) == "" {
			t.Fatalf("migration %d (%s) has empty SQL", index, version)
		}
		seen[version] = struct{}{}
		previousVersion = version
	}

	if solguardBillingMigrationLockID == 0 {
		t.Fatal("solguardBillingMigrationLockID must be a non-zero fixed int64 key")
	}
}

func TestMigrationControlSQLIsParameterized(t *testing.T) {
	cases := []struct {
		name     string
		query    string
		contains string
	}{
		{
			name:     "advisory lock",
			query:    advisoryLockSQL,
			contains: "pg_advisory_xact_lock($1)",
		},
		{
			name:     "applied check",
			query:    migrationAppliedSQL,
			contains: "WHERE version = $1",
		},
		{
			name:     "version insert",
			query:    insertSchemaMigrationSQL,
			contains: "VALUES ($1)",
		},
		{
			name:     "ledger table",
			query:    createSchemaMigrationsSQL,
			contains: "applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()",
		},
		{
			name:     "ledger primary key",
			query:    createSchemaMigrationsSQL,
			contains: "version TEXT PRIMARY KEY",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if !strings.Contains(tc.query, tc.contains) {
				t.Fatalf("SQL %q does not contain %q", tc.query, tc.contains)
			}
		})
	}
}
