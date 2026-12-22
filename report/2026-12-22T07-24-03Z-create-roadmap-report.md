# Create ROADMAP.md Report

Timestamp (UTC): `2026-12-22T07-24-03Z`

## What changed
Created `ROADMAP.md` verbatim from the user prompt and updated `STATE.md` to record it (including removing the stale missing-`ROADMAP.md` entry). No code files, `RULES.md`, or `package.json` were modified.

## Reused
- `GLOBAL-RULES.md`
- `STATE.md`

## Changed
- `STATE.md` (updated timestamp, docs list, Done, Next, removed stale missing-`ROADMAP.md` note)

## New
- `ROADMAP.md`
- `report/2026-12-22T07-24-03Z-create-roadmap-report.md`

## Literal evidence

### `ROADMAP.md` contents written
```markdown
# Ledgerly Roadmap

## Vision
A private, single-owner HD wallet manager: every wallet findable, every secret
protected and recoverable, balances and activity visible in one place.
Never: signing/sending, live trade signals, mining, checking generated keys
against external address lists.

## Now: protect what exists
1. [S] Fail-closed auth: require SITE_PASSCODE, remove the 'site-owner'
   fallback, check auth inside secret, delete and settings routes.
2. [S] Bind dev/start to 127.0.0.1 so other LAN devices cannot connect.
3. [M] Backup and tested restore for MongoDB (and Sheet data).
4. [L] Encrypt secrets at rest (MongoDB and Sheet). Needs owner decision
   to change RULES.md §5.
5. [S] Make build fail on type/lint errors; confirm one clean local build.
6. [S] Initialize git so every task has a diff and a rollback point.

## Next: make it reliable
7. [M] One canonical save path with a visible "Not synced" state (RULES.md §6).
8. [S] Fix Watchlist showing 0 members.
9. [M] Verify background tasks: instant add-to-list, type and balance checks.
10. [S] Cascade bulk delete to list members and alert rules.
11. [S] Add missing indexes; unify userId scoping for vanity and wordlist.
12. [M] Automated tests for derivation, save, sync and secret routes.

## Later: grow
13. [L] Local CLI for Vanity and Wordlist (menu, standalone, doctor command).
14. [M] Portfolio history and per-list analytics on existing snapshots.
15. [M] Vanity pattern exclusion engine.

## Production gaps
- Seeds and private keys are stored in plain text in MongoDB, and in Google
  Sheets when that store is used.
- No enforced login yet: session code exists, but routes fall back to
  'site-owner'.
- Batch endpoints return many plaintext secrets in one response.
- Rate limiter allows requests when MongoDB errors.
- Global vault lock does nothing.
- Build ignores TypeScript and ESLint errors.
- Restore from backup is unverified.
- No monitoring.
```

### Build / Lint / Typecheck
Not run because this task only added `ROADMAP.md` and updated `STATE.md` (no code changes).

## Problems
- `/app/applet` is not a git repository, so `git diff --stat` is unavailable.
- `ROADMAP.md` item 4 (encrypting secrets at rest) requires an explicit owner decision to amend `RULES.md §5`.

## Noticed (not acted on)
1. `STATE.md` and `ROADMAP.md` both track the soft `'site-owner'` fallback, plaintext secret storage, and ignored build errors; keeping `ROADMAP.md` items ticked as work finishes will help prevent drift.
2. `ROADMAP.md` item 2 (binding dev/start to `127.0.0.1`) is safe for local development; note that hosted container preview environments (like port 3000 inside an isolated container proxy) may require checking whether host binding needs an env override.
3. No `git` repository exists yet (`ROADMAP.md` item 6).

## Next step
Wait for the owner to pick which `ROADMAP.md` item to execute first (recommended starting point: item 1 fail-closed auth or item 5 enforce type/lint errors during build).
