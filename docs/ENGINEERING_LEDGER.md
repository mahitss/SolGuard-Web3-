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
| SG-M002.1 | Rust Risk-Scoring Engine Core | Complete |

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

## SG-M002.1 — Rust Risk-Scoring Engine Core

**Status:** Complete

**Branch:** `feat/sg-m002-1-rust-risk-engine` (created from `main` at `0047427498563ee4df9632022f8ae296dc98838b`; not merged or pushed)

**Scope:** Pure deterministic risk model and five threat rules inside `engine/`, with comprehensive unit and adversarial tests. `gateway/`, `sdk/`, and `web/` were not modified.

**Delivered:**

- `engine/src/types.rs`: `SimulationSnapshot`, `InstructionSummary`, `CpiCall`, `ClosedAccount`, `AuthorityType`, `RiskSeverity`, `RiskFinding`, and `RiskReport`.
- `engine/src/rules.rs`: `evaluate_risk` implementing all five rules with fixed evaluation order and deterministic reasons.
- `engine/src/lib.rs`: clean public re-exports; the existing `health()`/`ENGINE_VERSION` API remains intact.
- `engine/tests/risk_engine.rs`: 27 integration tests covering clean inputs, each rule's positive and negative cases, scoring caps, deduplication, and malformed/boundary inputs.
- `engine/src/types.rs` unit test: severity band boundaries across the full score range.
- No new crate dependencies were added (no `serde`, no Solana crates); all balance math is integer-only.

**Rule thresholds and scoring:**

| Rule ID | Impact | Trigger |
| --- | --- | --- |
| `SET_AUTHORITY_UNAUTHORIZED` | +80 | `SetAuthority` transferring mint, freeze, or account-owner authority to an address that is neither the signer nor allowlisted |
| `UNLIMITED_TOKEN_APPROVE` | +65 | `Approve` or `ApproveChecked` with `delegate_amount >= u64::MAX / 2` (`9223372036854775807`) to a spender that is neither the signer nor allowlisted |
| `FULL_SOL_DRAIN` | +70 | `pre_sol_lamports > 0`, `post < pre`, exact integer test `drop * 100 > pre * 90` (strictly more than 90%), and no incoming asset swap |
| `UNKNOWN_PROGRAM_CPI` | +35 | Any nested CPI whose program ID is absent from the allowlist |
| `CLOSE_ACCOUNT_SWEEP` | +40 | At least two token accounts closed in total and at least one routes rent to a destination other than the signer |

- Scores accumulate with `saturating_add` and are capped at `100` before severity mapping (`0–24` Safe, `25–64` Caution, `65–100` CriticalBlock).
- **Deduplication:** each rule contributes at most one finding per evaluation, in the fixed order above. Repeated matches for a rule are collapsed into that finding's reason as unique evidence and the impact is applied once (for example, two unlimited approvals add `65`, not `130`).
- **Overflow and malformed input:** SOL balances and rent totals use `u128`; there is no floating-point math. Missing optional decoded fields are skipped without panicking, and zero pre-balances and post-balance increases are handled safely.
- Incomplete decoded instructions with absent required fields are skipped rather than guessed; concrete decoding will populate these fields in SG-M002.2.

**Local verification evidence:**

| Check | Working directory | Command | Result |
| --- | --- | --- | --- |
| Risk engine tests | `engine/` | `cargo test --all-targets` | Pass — 29 tests total (2 library unit tests + 27 integration tests), 0 failed |
| All-target compilation check | `engine/` | `cargo check --all-targets` | Pass |
| Scope check | repository root | `git diff --stat main...HEAD` | Only `engine/` and this ledger changed |
| Git cleanliness | repository root | `git status` | Clean after milestone commit |

**Remaining limitations / deferred to SG-M002.2:**

- No raw base64 or versioned transaction decoding yet; the engine evaluates pre-decoded `SimulationSnapshot` values only.
- No `litesvm`, Solana SDK, Anchor IDL, RPC, or live simulation integration yet; no accounts are fetched or executed.
- Instruction summaries must be populated by a future decoder; missing decoded fields cause the related rule to skip that instruction.
- No JSON serialization layer for reports yet; no `serde` dependency was added in this milestone.
- Gateway integration, SDK client methods, web console wiring, and hosted CI execution remain future work.

## Update protocol

1. Record each milestone with its scope, status, and date.
2. Attach raw verification evidence or the exact reproducible command plus result.
3. Record security checks for any milestone that touches configuration or credentials.
4. Do not mark a milestone Complete while the working tree is dirty or a required check fails.
