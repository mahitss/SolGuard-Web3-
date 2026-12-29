# EOS v1.0 Engineering Ledger — SolGuard

- Initialized: 2026-12-29
- Repository: SolGuard(Web3)
- Default branch: `main`

This ledger records milestone decisions, status, and verification evidence under EOS v1.0. A milestone is marked **Complete** only after its local checks pass and the working tree is clean; hosted CI evidence is added once a remote exists.

## Milestone status

| Milestone | Scope | Status |
| --- | --- | --- |
| SG-M001.0 | Workspace Discovery & Baseline Investigation | Approved |
| SG-M001.1 | Monorepo Scaffold, Git Init & Baseline CI | Complete |

## SG-M001.0 — Workspace Discovery & Baseline Investigation

**Status:** Approved

**Scope:** Read-only inspection of the starting workspace and local toolchain.

**Findings recorded at discovery:**

- Workspace `C:\Users\pc\OneDrive\Desktop\SolGuard(Web3)` was empty (0 items including hidden files) and was not a Git repository.
- No `.env`, config, or README files existed.
- Verified toolchain: `rustc 1.99.0`, `cargo 1.99.0`, `go1.27.0 windows/amd64`, `node v24.11.0`, `npm 11.6.1`, `pnpm 12.18.0`, `Docker 29.9.3`, `git 2.52.0.windows.1`.
- Solana CLI was not found on `PATH`, at its standard install path, or elsewhere; Anchor CLI was also not found.

**Decision:** Baseline accepted by the Principal Architect; implementation authorized for SG-M001.1.

**Evidence mode:** Read-only investigation; no files or toolchains were changed.

## SG-M001.1 — Monorepo Scaffold, Git Init & Baseline CI

**Status:** Complete

**Delivered:**

- Git repository initialized with default branch `main`.
- Monorepo workspace with `engine/`, `gateway/`, `sdk/`, and `web/` scaffolds.
- Root `.gitignore`, `.env.example`, `package.json`, `pnpm-workspace.yaml`, and `pnpm-lock.yaml`.
- `README.md` and this ledger.
- `.github/workflows/ci.yml` with `engine`, `gateway`, `sdk`, and `web` jobs.
- One initial commit: `chore: scaffold SolGuard monorepo baseline (SG-M001.1)`.

**Local verification evidence:**

| Check | Working directory | Command | Result |
| --- | --- | --- | --- |
| Engine unit test | `engine/` | `cargo test` | Pass — 1 test |
| Gateway health test | `gateway/` | `go test -v ./...` | Pass — 1 test |
| SDK typecheck | `sdk/` | `pnpm exec tsc --noEmit` | Pass |
| Web production build | `web/` | `pnpm build` | Pass |
| Web typecheck | `web/` | `pnpm typecheck` | Pass |
| Git cleanliness | repository root | `git status` | Clean after commit |

**Security evidence:**

- `.env`, `.env.local`, and other `.env.*` files are ignored; only the empty `.env.example` is tracked.
- `git ls-files` contains no `.env` file, secret, or build artifact.
- No remote was added and no `git push` was performed.

**Explicitly deferred to SG-M001.2 and later:**

- Remote repository creation, first push, and hosted CI execution evidence.
- Solana toolchain decision (`litesvm`, Anchor IDL strategy) — Solana CLI/Anchor CLI were not installed in this milestone.
- Simulation engine, risk scoring, gateway integration, SDK client methods, and persistence/payment features.

## Update protocol

1. Record each milestone with its scope, status, and date.
2. Attach raw verification evidence or the exact reproducible command plus result.
3. Record security checks for any milestone that touches configuration or credentials.
4. Do not mark a milestone Complete while the working tree is dirty or a required check fails.
