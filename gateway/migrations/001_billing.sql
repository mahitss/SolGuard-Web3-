-- SG-M011.2: optional PostgreSQL-compatible billing persistence.
-- Embedded into the gateway binary and applied idempotently at startup when
-- AUTO_MIGRATE=true and DATABASE_URL is set, or run manually before startup.

CREATE TABLE IF NOT EXISTS billing_events (
    event_id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS entitlements (
    account_id TEXT PRIMARY KEY,
    plan TEXT NOT NULL CHECK (plan IN ('free', 'pro')),
    status TEXT NOT NULL CHECK (status IN ('active', 'cancelled')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
