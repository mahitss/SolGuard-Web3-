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
	// AutoMigrateEnvVar opts in to applying the embedded billing schema
	// migration at gateway startup. Accepted values are true/false/1/0 or unset.
	AutoMigrateEnvVar = "AUTO_MIGRATE"
	migrationTimeout  = 10 * time.Second
)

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

// Migrate applies the embedded idempotent billing schema inside a transaction
// with a bounded timeout. All SQL execution errors are mapped to sanitized
// sentinel errors that never echo DATABASE_URL or credentials.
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

	if _, err := tx.ExecContext(migrateCtx, migrations.BillingSQL); err != nil {
		return ErrDatabaseUnavailable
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
