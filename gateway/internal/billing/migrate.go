package billing

import (
	"context"
	"errors"
	"os"
	"strings"
	"time"

	"github.com/mahitss/solguard/gateway/migrations"
)

const (
	// AutoMigrateEnvVar opts in to applying embedded billing schema migrations
	// at gateway startup. Accepted values are true/false/1/0 or unset.
	AutoMigrateEnvVar = "AUTO_MIGRATE"
	migrationTimeout  = 10 * time.Second

	// solguardBillingMigrationLockID is the fixed transaction-scoped
	// PostgreSQL advisory lock key (ASCII "SGM01") that serializes concurrent
	// gateway replica startups applying billing migrations. Never change it
	// between releases.
	solguardBillingMigrationLockID int64 = 0x53474D3031
)

// Parameterized migration control SQL. User-extensible values and version
// names are always passed as $1 placeholders.
const (
	advisoryLockSQL = `SELECT pg_advisory_xact_lock($1)`

	createSchemaMigrationsSQL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
	version TEXT PRIMARY KEY,
	applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`

	migrationAppliedSQL = `
SELECT EXISTS (
	SELECT 1
	FROM schema_migrations
	WHERE version = $1
)`

	insertSchemaMigrationSQL = `
INSERT INTO schema_migrations (version)
VALUES ($1)`
)

// billingMigration is one ordered, embedded, idempotent schema migration.
type billingMigration struct {
	version string
	sql     string
}

// billingMigrations is the append-only ordered migration slice. Versions are
// recorded in schema_migrations only after their SQL succeeds in the same
// advisory-locked transaction.
var billingMigrations = []billingMigration{
	{version: "001_billing", sql: migrations.BillingSQL},
}

// Structured migration errors. None include connection strings, credentials,
// or raw driver diagnostics.
var (
	ErrInvalidAutoMigrate = errors.New("invalid AUTO_MIGRATE: expected true, false, 1, or 0")
	ErrMigrationFailed    = errors.New("billing database migration failed")
)

// AutoMigrateEnabledFromEnv parses AUTO_MIGRATE strictly. Unset, empty,
// false, and 0 disable automatic migration; true and 1 enable it. Any other
// value returns ErrInvalidAutoMigrate.
func AutoMigrateEnabledFromEnv() (bool, error) {
	raw := strings.ToLower(strings.TrimSpace(os.Getenv(AutoMigrateEnvVar)))
	switch raw {
	case "", "false", "0":
		return false, nil
	case "true", "1":
		return true, nil
	default:
		return false, ErrInvalidAutoMigrate
	}
}

// Migrate applies embedded billing migrations inside a transaction with a
// bounded timeout. It takes a transaction-scoped PostgreSQL advisory lock so
// concurrent gateway replicas serialize startup, creates and maintains the
// schema_migrations ledger, skips already-recorded versions, and records each
// newly applied version with a parameterized insert. All SQL execution errors
// are mapped to sanitized sentinel errors that never echo DATABASE_URL,
// credentials, or raw driver diagnostics.
func (s *PostgresStore) Migrate(ctx context.Context) error {
	if s == nil || s.db == nil {
		return ErrStoreUnavailable
	}
	if ctx == nil {
		ctx = context.Background()
	}
	if err := ctx.Err(); err != nil {
		return err
	}

	migrateCtx, cancel := context.WithTimeout(ctx, migrationTimeout)
	defer cancel()

	tx, err := s.db.BeginTx(migrateCtx, nil)
	if err != nil {
		return ErrDatabaseUnavailable
	}
	defer func() {
		_ = tx.Rollback()
	}()

	if _, err := tx.ExecContext(
		migrateCtx,
		advisoryLockSQL,
		solguardBillingMigrationLockID,
	); err != nil {
		return ErrDatabaseUnavailable
	}
	if _, err := tx.ExecContext(migrateCtx, createSchemaMigrationsSQL); err != nil {
		return ErrDatabaseUnavailable
	}

	for _, migration := range billingMigrations {
		var applied bool
		if err := tx.QueryRowContext(
			migrateCtx,
			migrationAppliedSQL,
			migration.version,
		).Scan(&applied); err != nil {
			return ErrDatabaseUnavailable
		}
		if applied {
			continue
		}
		if _, err := tx.ExecContext(migrateCtx, migration.sql); err != nil {
			return ErrDatabaseUnavailable
		}
		if _, err := tx.ExecContext(
			migrateCtx,
			insertSchemaMigrationSQL,
			migration.version,
		); err != nil {
			return ErrDatabaseUnavailable
		}
	}

	if err := tx.Commit(); err != nil {
		return ErrDatabaseUnavailable
	}
	return nil
}

// MigrateStore applies embedded schema migrations when store supports them.
// MemoryStore and other non-migrating stores are a harmless no-op.
func MigrateStore(ctx context.Context, store Store) error {
	if store == nil {
		return nil
	}
	migrator, ok := store.(interface {
		Migrate(context.Context) error
	})
	if !ok {
		return nil
	}
	if ctx == nil {
		ctx = context.Background()
	}
	if err := migrator.Migrate(ctx); err != nil {
		return ErrMigrationFailed
	}
	return nil
}
