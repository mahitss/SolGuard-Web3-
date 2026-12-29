# SolGuard

**Status: Prototype Scaffold — SG-M001.1**

SolGuard is a planned Solana transaction simulator and security firewall. This repository currently contains the minimal compilable monorepo baseline, documentation, and CI configuration only. No simulation, security scoring, RPC, database, or payment logic is implemented yet.

## Monorepo layout

```text
SolGuard(Web3)/
├── .github/workflows/ci.yml     # Baseline CI for all four services
├── docs/ENGINEERING_LEDGER.md   # EOS v1.0 milestone ledger and evidence
├── engine/                      # Rust engine scaffold (solguard-engine)
├── gateway/                     # Go API gateway scaffold (net/http)
├── sdk/                         # @solguard/sdk TypeScript package scaffold
├── web/                         # Next.js App Router + TypeScript + Tailwind scaffold
├── .env.example                 # Empty environment variable placeholders
├── .gitignore
├── package.json                 # Root pnpm workspace scripts
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
└── README.md
```

| Path | Current scaffold | Smoke check |
| --- | --- | --- |
| `engine/` | Crate `solguard-engine` exporting a static health/version function | `cargo test` |
| `gateway/` | Go module `github.com/mahitss/solguard/gateway` serving `GET /health` | `go test -v ./...` |
| `web/` | Next.js App Router developer console shell with Tailwind CSS | `pnpm build`, `pnpm typecheck` |
| `sdk/` | `@solguard/sdk` exporting `SDK_VERSION` | `pnpm typecheck` |

## Current status (honest scope)

Implemented in SG-M001.1:

- Git repository initialized on `main` with one baseline commit.
- Minimal Rust, Go, Next.js, and TypeScript package scaffolds with passing smoke checks.
- Root pnpm workspace configuration and lockfile.
- GitHub Actions CI workflow for all four services.
- Engineering ledger and empty environment variable template.

Intentionally not implemented yet:

- `litesvm`, Anchor IDL handling, transaction simulation, or risk scoring.
- RPC calls (Helius/Alchemy), PostgreSQL persistence, or Dodo Payments/webhooks.
- SDK transport or gateway client methods.
- Authentication, deployment configuration, or any real credentials.

Nothing in this milestone returns fake simulation results or security scores.

## Prerequisites

Toolchain verified locally for SG-M001.1:

- Rust / Cargo 1.99.0 (crate requires Rust 1.85+ for edition 2024)
- Go 1.27.0
- Node.js 24.11.0
- pnpm 12.18.0
- Git 2.52.0

Solana CLI and Anchor CLI are **not** installed and are not required for this milestone. CI uses current stable Rust and the exact Go, Node.js, and pnpm versions declared in the repository.

## Local verification

Install JavaScript dependencies once from the repository root:

```sh
pnpm install --frozen-lockfile
```

Run each component check:

| Component | Working directory | Command |
| --- | --- | --- |
| Engine | `engine/` | `cargo test` |
| Gateway | `gateway/` | `go test -v ./...` |
| SDK | repository root | `pnpm --filter @solguard/sdk typecheck` |
| SDK (direct) | `sdk/` | `pnpm exec tsc --noEmit` |
| Web build | repository root | `pnpm --filter @solguard/web build` |
| Web typecheck | repository root | `pnpm --filter @solguard/web typecheck` |

Root shortcuts:

```sh
pnpm typecheck   # sdk typecheck, then web typecheck
pnpm build       # sdk typecheck, then web production build
```

The engine and gateway have no third-party dependencies; the SDK and web workspace packages use the versions pinned in `pnpm-lock.yaml`.

## Environment variables

`.env.example` lists empty placeholders for future integrations only:

- `HELIUS_RPC_URL`
- `DATABASE_URL`
- `DODO_PAYMENTS_API_KEY`
- `DODO_WEBHOOK_SECRET`
- `NEXT_PUBLIC_GATEWAY_URL`

Services do not load these variables yet. `.env` and `.env.*` are ignored by Git, except `.env.example`. Never commit real credentials.

## Continuous integration

`.github/workflows/ci.yml` runs on pushes to `main` and on pull requests, with read-only repository permissions:

- `engine`: `cargo test --locked --all-targets` in `engine/`
- `gateway`: `go test -v ./...` in `gateway/`
- `sdk`: frozen pnpm install, then `pnpm --filter @solguard/sdk typecheck`
- `web`: frozen pnpm install, then `pnpm --filter @solguard/web build` and `pnpm --filter @solguard/web typecheck`

No remote is configured yet, so the workflow has been authored and locally reviewed but has not run on GitHub.

## Milestone record

See [`docs/ENGINEERING_LEDGER.md`](docs/ENGINEERING_LEDGER.md) for the EOS v1.0 ledger covering SG-M001.0 and SG-M001.1. Remaining platform work starts in SG-M001.2.
