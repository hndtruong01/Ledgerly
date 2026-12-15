# Ledgerly — Engineering Rules

## 1. Hard Boundaries (never build)
- Anything that checks generated seeds/keys against external address lists.
- Transaction signing or sending.
- Live buy/sell signals. Markets = backtesting, descriptive, "not financial advice".
- Mining integration.

## 2. Structure
app/            pages + api routes (addresses, secrets, vanity, auth, settings, alerts, portfolio, address-book)
components/     vault/ (feature UI), layout/, ui/
lib/            pure logic, db/ (mongo, write guard), auth/, addresses/, sync + bulk clients
store/          Zustand store, wordlist-save
types/          shared types
scripts/        read-only diagnostics, never auto-run
Package manager: bun. Stack: Next.js, TypeScript, MongoDB, Vercel.

## 3. File Size
- New files: max 200 code lines. Components 80-150. API routes under 100.
- Existing files over the cap (store/wallets.ts) must not grow. New logic goes into new modules.
- No dense one-line handlers over ~140 chars in new code.

## 4. Module Boundaries
types -> lib -> store -> components -> app. Imports flow one way only.
- lib never imports store, components or app.
- Known violation: lib/canonical-wallet-save.ts imports the store. Move it to store/.

## 5. Secrets & Storage
- Seeds, keys and WIF never appear in: /api/addresses*, /api/vanity/*, logs, URLs, RPC calls, page props, state snapshots.
- Remote secret paths allowed: POST /api/secrets, POST /api/secrets/bulk, POST /api/secrets/batch (max 200 ids), GET /api/secrets/[id] (single reveal). All require login session, rate limit and address re-derivation check (on writes).
- Google Sheets via an Apps Script web app is an allowed store for addresses, labels, balances, run metadata and keys/seeds/WIF.
- Storage mode per source (Vanity, Wordlist): MongoDB, Sheet, or Both.
- Keys stay in RAM until the chosen store confirms; no local copy.
- SHEETS_WEBAPP_URL and SHEETS_TOKEN live only in server env vars.
- Owner decision: secrets are stored plain in wallet_secrets / the configured Sheet. Stores must stay private (IP allowlist, strong password, token-protected Apps Script).
- The Wallets table may display keys/seeds/WIF in full, loaded in memory via a login-protected batch read. Keys stay in memory only, never in localStorage, logs or URLs.

## 6. Save Paths (from the Watch-only audit)
- One canonical save function. No UI calls addWallet or postRemote* directly.
- A key/seed wallet is never saved without its secret. Empty secret = throw.
- Secret upload is awaited. No silent catch. Failure shows a visible "Not synced" state.
- All wallet_addresses writes go through writeWalletAddressRecord.
- type watch never overwrites key or seed. watch is insert-only.
- PATCH updates existing docs only. It never inserts.
- Auto-save writes anything only when the live toggle is ON, read at every write. Otherwise status is "Not saved".
- Sync merge never turns a doc into watch-only because a field is missing.
- Vanity seed mode (12-word BIP39, BIP44 index 0 by default, optional scan 0 to 9), saved with secretType seed, derivation path and index per the storage routing rule.

## 7. Vanity
- Quick Use position picker takes characters only from the user's own wallets, never a pasted third-party address.
- The Address plan explicitly sources selectable wallets from MongoDB only (never fetching Google Sheet data) and also accepts user-pasted valid 0x EVM addresses; plans are capped at 500 patterns and each pattern obeys the 9-position feasibility block.
- Feasibility blocks Start above 9 fixed positions.
- seeds and keys from Vanity seed mode never appear in logs, URLs or error messages, and every match is re-derived with an independent library before display.

### Wordlist
- Wordlist match alert list comes only from the user's own wallets (never free-text input or imported external addresses).

## 8. Code Standards
- No type casts, no any, no ts-ignore.
- Before finishing, any task that touches shared code runs: bun run typecheck, lint, build.
- UI never adds re-renders to the search/worker loop. UI numbers update at most 4 times/s.

## 9. Agent Conduct
- Read RULES.md first.
- Read-only tasks change nothing. Say if any file was edited.
- Never summarize evidence. Paste literal output, with "; echo EXIT:$?".
- Tier 1 (UI only): typecheck + lint, reply pass/fail.
- Tier 2 (save, secret, sync, shared code): also paste build output, full diff, and sha256sum of changed files.
- If a command fails or hangs, paste the failure and stop.
- Do not run scripts against real data unless told.
- Reports in `report/` use timestamp-first filenames (`<UTC-timestamp>-<topic>.md`) and never overwrite existing files.
- Every report includes the literal `git diff --stat` against the previous commit.
- Commit after each task with a descriptive message.

## 10. App Versioning
- **Canonical source**: `package.json` `"version"` (`X.Y.Z` Semver) is the sole source of truth, injected at build time (`NEXT_PUBLIC_APP_VERSION`) and served by `/api/version`.
- **Mandatory patch bump**: Every code (`app/`, `components/`, `hooks/`, `lib/`, `store/`, `types/`, `middleware.ts`), UI, or configuration (`next.config.*`, `package.json` deps/scripts, `eslint*`, `tsconfig*`, `postcss*`, `.env.example`) change MUST increment the patch number (`X.Y.(Z+1)`) in `package.json` before verification and commit, unless the user explicitly asks for a minor or major bump.
- **Exempt changes**: Read-only tasks and edits strictly limited to docs, reports, or offline diagnostic scripts without touching app/UI/config files do not require a version bump.
- **Nav display**: `HeaderVersionPopover` beside the `Ledgerly` brand link in the top navigation bar must always render `vX.Y.Z` (including local/dev builds when no commit SHA is present), never falling back to `"dev"` while a valid Semver version exists.
