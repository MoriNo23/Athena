# Athena Stability Roadmap Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make backup/restore and automatic sync safe, and make release and development workflows match the real project.

**Architecture:** Backup snapshots the live SQLite database into a staging home before creating the archive. Sync adds an optimistic server stamp check inside the same DB transaction that writes progress. Releases move to explicit dispatch with immutable tags; stale active documentation is corrected.

**Tech Stack:** Bash, TypeScript, Node `node:sqlite`, Bun tests, Kotlin, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-28-roadmap-stability-design.md`

## Global Constraints

- Local-first, no cloud, no accounts, telemetry off by default.
- API success/error contract stays `{ ok, data?, error? }` where already used; sync success response shape stays compatible with `ServerSync.kt`.
- Every code PR bumps `package.json` patch version once (target `2.1.53`).
- No new dependencies. Tests and CI stay in English; house docs stay in Spanish.

## Review Focus

- Backup while the server is writing to WAL must include committed rows and produce a database that opens after restore.
- Restoring must refuse to merge with or overwrite an existing library, and must reject archive paths escaping the home.
- Automatic sync must not overwrite a newer desktop page when the server changes between GET and POST.
- Manual push without a base stamp must remain compatible and sender-wins.
- Release dispatch must fail on an existing tag/release instead of moving/replacing artifacts.

### Task 1: Consistent backup and safe restore

**Files:**
- Modify: `scripts/athena`
- Create: `tests/athena-cli.test.ts`

**Interfaces:**
- `athena backup [dest]` writes `athena-backup-<timestamp>.tar.gz` containing `db/` and `uploads/`.
- `athena restore <archive>` extracts into an empty `ATHENA_HOME`; fails if `db/custom.db` exists or `uploads/` has files.

- [ ] Write failing CLI tests for live WAL backup/restore round-trip, refusal to overwrite, and archive path rejection.
- [ ] Implement SQLite snapshot into a unique temp directory, copy non-DB files and uploads, create archive atomically, validate and extract restore into staging, verify DB integrity, then move into home.
- [ ] Verify targeted tests pass.

### Task 2: Conditional automatic sync

**Files:**
- Modify: `src/lib/db.ts`, `src/lib/db.test.ts`
- Modify: `src/core/sync.ts`, `src/core/sync.test.ts`
- Modify: `server/api.ts`
- Create: `tests/sync-route.test.ts`
- Modify: `android-native/app/src/main/java/com/morino23/athena/data/ServerSync.kt`
- Modify: `android-native/app/src/test/java/com/morino23/athena/core/SyncRulesTest.kt`

**Interfaces:**
- `LibroSync.syncBase?: unknown` contains `{ lastReadAt: string | null, currentPage: number }`.
- `syncBaseVigente(base: unknown, actual: { lastReadAt: Date | null; currentPage: number }): boolean`.
- `db.book.updateMany({ where?, data })` returns `{ count }`.
- `/api/sync/book` returns 409 without mutation when `syncBase` is present and stale.
- Kotlin `autoSync` sends `syncBase` for matched books and treats 409 as a skipped push followed by normal pull.

- [ ] Write failing tests for `syncBaseVigente`, `updateMany` where, stale route 409 leaving DB untouched, matching base update, and legacy manual push.
- [ ] Add atomic DB update in transaction and route conflict response.
- [ ] Update Kotlin client JSON and 409 handling; add Kotlin rule test and run native tests.
- [ ] Verify targeted tests pass.

### Task 3: Immutable explicit releases and active guidance

**Files:**
- Modify: `.github/workflows/release.yml`, `.github/workflows/release-android.yml`, `.github/workflows/release-linux.yml`, `.github/workflows/ci.yml`
- Modify: `AGENTS.md`, `README.md`, `.github/PULL_REQUEST_TEMPLATE.md`
- Modify: `server/api.ts`, `src/core/sync.ts`, `vite.config.ts`, `src/hooks/use-book-actions.tsx`
- Modify: `scripts/athena`, `tests/athena-cli.test.ts`
- Create: `tests/release-workflow.test.ts`
- Modify: `package.json`

**Interfaces:**
- `athena doctor` reports JDK 21 status for native development.
- `release.yml` runs on `workflow_dispatch` only; refuses existing tags/releases, never force-pushes tags or clobbers assets.

- [ ] Write failing tests for release workflow invariants and doctor JDK 21 warning.
- [ ] Update release workflow and docs/comments.
- [ ] Implement doctor JDK check.
- [ ] Bump version to `2.1.53`.
- [ ] Run full web checks and native tests; build debug APK and smoke-check on connected device where possible.
