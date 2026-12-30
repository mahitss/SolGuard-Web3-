// Package migrations embeds the gateway's idempotent SQL schema migrations.
package migrations

import _ "embed"

// BillingSQL is the embedded billing schema migration. Every statement uses
// CREATE TABLE IF NOT EXISTS so applying it repeatedly is safe.
//
//go:embed 001_billing.sql
var BillingSQL string
