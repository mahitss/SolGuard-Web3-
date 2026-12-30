package billing

import (
	"context"
	"database/sql"
	"errors"
	"net/url"
	"os"
	"strings"
	"time"

	_ "github.com/lib/pq"
)

const (
	databasePingTimeout = 5 * time.Second
	maxOpenConnections  = 10
	maxIdleConnections  = 5
	connectionMaxLife   = 30 * time.Minute
)

// Parameterized SQL only; values are always supplied as placeholders.
const (
	insertEventSQL = `
INSERT INTO billing_events (event_id, event_type)
VALUES ($1, $2)
ON CONFLICT (event_id) DO NOTHING`

	upsertEntitlementSQL = `
INSERT INTO entitlements (account_id, plan, status, updated_at)
VALUES ($1, $2, $3, NOW())
ON CONFLICT (account_id) DO UPDATE
SET plan = EXCLUDED.plan,
    status = EXCLUDED.status,
    updated_at = NOW()`

	selectEntitlementSQL = `
SELECT account_id, plan, status, updated_at
FROM entitlements
WHERE account_id = $1`
)

// PostgresStore persists billing events and entitlements in a
// PostgreSQL-compatible database using database/sql and lib/pq.
type PostgresStore struct {
	db *sql.DB
}

// OpenStoreFromEnv returns MemoryStore when DATABASE_URL is unset or empty,
// otherwise it opens and pings a PostgresStore.
func OpenStoreFromEnv(ctx context.Context) (Store, error) {
	raw := strings.TrimSpace(os.Getenv(DatabaseURLEnvVar))
	if raw == "" {
		return NewMemoryStore(), nil
	}
	return NewPostgresStore(ctx, raw)
}

// NewPostgresStore validates databaseURL, opens a database/sql PostgreSQL
// pool, and verifies connectivity before returning. Errors are sanitized and
// never include the URL, credentials, or driver diagnostics.
func NewPostgresStore(ctx context.Context, databaseURL string) (*PostgresStore, error) {
	trimmed := strings.TrimSpace(databaseURL)
	if !isPostgresURL(trimmed) {
		return nil, ErrInvalidDatabaseURL
	}

	db, err := sql.Open("postgres", trimmed)
	if err != nil {
		return nil, ErrInvalidDatabaseURL
	}
	db.SetMaxOpenConns(maxOpenConnections)
	db.SetMaxIdleConns(maxIdleConnections)
	db.SetConnMaxLifetime(connectionMaxLife)

	if ctx == nil {
		ctx = context.Background()
	}
	pingCtx, cancel := context.WithTimeout(ctx, databasePingTimeout)
	defer cancel()
	if err := db.PingContext(pingCtx); err != nil {
		_ = db.Close()
		return nil, ErrDatabaseUnavailable
	}

	return &PostgresStore{db: db}, nil
}

// isPostgresURL performs only scheme/host validation; it never returns or
// wraps parser errors, which could contain credential fragments.
func isPostgresURL(raw string) bool {
	if raw == "" {
		return false
	}
	parsed, err := url.Parse(raw)
	if err != nil {
		return false
	}
	if parsed.Scheme != "postgres" && parsed.Scheme != "postgresql" {
		return false
	}
	return parsed.Host != ""
}

// Close releases the underlying database pool.
func (s *PostgresStore) Close() error {
	if s == nil || s.db == nil {
		return nil
	}
	return s.db.Close()
}

// RecordEvent atomically inserts an event ID using ON CONFLICT DO NOTHING.
// RowsAffected == 0 means another delivery already recorded the event.
func (s *PostgresStore) RecordEvent(ctx context.Context, eventID, eventType string) (bool, error) {
	if s == nil || s.db == nil {
		return false, ErrStoreUnavailable
	}
	if err := ctx.Err(); err != nil {
		return false, err
	}
	result, err := s.db.ExecContext(ctx, insertEventSQL, eventID, eventType)
	if err != nil {
		return false, ErrDatabaseUnavailable
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return false, ErrDatabaseUnavailable
	}
	return affected == 0, nil
}

// RecordEventWithEntitlement records the event and applies the entitlement in
// one database transaction. Duplicate events do not modify the entitlement.
func (s *PostgresStore) RecordEventWithEntitlement(
	ctx context.Context,
	eventID, eventType, accountID, plan, status string,
) (bool, error) {
	if s == nil || s.db == nil {
		return false, ErrStoreUnavailable
	}
	if err := ctx.Err(); err != nil {
		return false, err
	}
	if err := validateEntitlementFields(accountID, plan, status); err != nil {
		return false, err
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return false, ErrDatabaseUnavailable
	}
	defer func() {
		_ = tx.Rollback()
	}()

	result, err := tx.ExecContext(ctx, insertEventSQL, eventID, eventType)
	if err != nil {
		return false, ErrDatabaseUnavailable
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return false, ErrDatabaseUnavailable
	}
	if affected == 0 {
		if err := tx.Commit(); err != nil {
			return false, ErrDatabaseUnavailable
		}
		return true, nil
	}

	if _, err := tx.ExecContext(ctx, upsertEntitlementSQL, strings.TrimSpace(accountID), plan, status); err != nil {
		return false, ErrDatabaseUnavailable
	}
	if err := tx.Commit(); err != nil {
		return false, ErrDatabaseUnavailable
	}
	return false, nil
}

// UpsertEntitlement creates or updates an account entitlement with
// parameterized SQL.
func (s *PostgresStore) UpsertEntitlement(ctx context.Context, accountID, plan, status string) error {
	if s == nil || s.db == nil {
		return ErrStoreUnavailable
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	if err := validateEntitlementFields(accountID, plan, status); err != nil {
		return err
	}
	if _, err := s.db.ExecContext(
		ctx,
		upsertEntitlementSQL,
		strings.TrimSpace(accountID),
		plan,
		status,
	); err != nil {
		return ErrDatabaseUnavailable
	}
	return nil
}

// GetEntitlement reads an account entitlement or returns
// ErrEntitlementNotFound when no row exists.
func (s *PostgresStore) GetEntitlement(ctx context.Context, accountID string) (Entitlement, error) {
	if s == nil || s.db == nil {
		return Entitlement{}, ErrStoreUnavailable
	}
	if err := ctx.Err(); err != nil {
		return Entitlement{}, err
	}
	trimmedAccountID := strings.TrimSpace(accountID)
	if trimmedAccountID == "" || len(trimmedAccountID) > maxAccountIDLength {
		return Entitlement{}, ErrInvalidEntitlement
	}

	var entitlement Entitlement
	err := s.db.QueryRowContext(
		ctx,
		selectEntitlementSQL,
		trimmedAccountID,
	).Scan(
		&entitlement.AccountID,
		&entitlement.Plan,
		&entitlement.Status,
		&entitlement.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return Entitlement{}, ErrEntitlementNotFound
		}
		return Entitlement{}, ErrDatabaseUnavailable
	}
	return entitlement, nil
}
