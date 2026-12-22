# Scan Part 2 of 2 — Data & Services Report

Timestamp (UTC): `2026-12-22T07-16-22Z`

## What changed
Completed read-only data and services scan (part 2 of 2). Appended Sections 7–12 to `ARCHITECTURE.md` covering all 21 MongoDB collections (fields, indexes, TTLs, logical relations), all 33 API endpoints with returned JSON fields and secret-field list audit, external services and 20 seeded RPC chains, storage layers (MongoDB, Google Sheets, `localStorage`, `IndexedDB`, RAM caches), all 23 env variable names (no values), and known data/service gaps. Updated `STATE.md`. No code or `RULES.md` files were edited, and `package.json` version remains `0.1.17` (docs/report-only change).

## Reused
- `GLOBAL-RULES.md`, `RULES.md`, `ARCHITECTURE.md`, `STATE.md`
- `lib/db/{mongo,secrets-db,lists-db,deleted-wallets,vanity-plans-db,alerts-db,alerts-digest}.ts`
- `lib/auth/{session,secret-auth}.ts`, `lib/vanity-db.ts`, `lib/vanity-preset-db-helpers.ts`
- `lib/chains/registry-data.ts`, `lib/sheets/{client,runs-proxy}.ts`, `lib/partial-key-recovery/history-storage.ts`, `lib/addresses/bulk-upsert.ts`, `lib/addresses/check-batch-job.ts`
- `types/wallet-lists.ts`
- All 33 `app/api/**/route.ts` files

## Changed
- `ARCHITECTURE.md` (appended Part 2: Sections 7–12)
- `STATE.md` (updated summary, counts, flagged endpoints, and next steps)

## New
- `report/2026-12-22T07-16-22Z-scan-data-services-report.md`

## Literal evidence

### 1. Real MongoDB Collection List (21 collections)
From `grep -rnE "\.collection(<[^>]+>)?\(" lib/ app/`:
- `app/api/wordlist/progress/route.ts`: `wordlist_progress`
- `lib/auth/session.ts`: `users`, `sessions`, `one_time_tokens`
- `lib/db/alerts-db.ts`: `wallet_alert_rules`, `wallet_alert_history`
- `lib/db/deleted-wallets.ts`: `deleted_wallet_ids`
- `lib/db/lists-db.ts`: `wallet_lists`, `wallet_list_members`
- `lib/db/mongo.ts`: `wallet_addresses`, `rate_limits`, `app_settings`, `vanity_presets`, `vanity_runs`, `vanity_matches`, `portfolio_daily_snapshots`, `address_book`, `recovery_history`
- `lib/db/secrets-db.ts`: `wallet_secrets`, `wallet_secret_audit`
- `lib/db/vanity-plans-db.ts`: `vanity_shared_plans`

Collections with no `createIndex(` calls found: `app_settings`, `vanity_presets`, `vanity_runs`, `vanity_matches`, `wallet_secret_audit`, `wordlist_progress`.

### 2. Real API Endpoint List (33 `route.ts` files)
From `find app/api -type f -name 'route.ts' | sort`:
```text
app/api/address-book/route.ts
app/api/addresses/bulk-delete/route.ts
app/api/addresses/bulk/route.ts
app/api/addresses/check-batch/route.ts
app/api/addresses/route.ts
app/api/ai/route.ts
app/api/alerts/route.ts
app/api/auth/logout/route.ts
app/api/auth/route.ts
app/api/auth/session/route.ts
app/api/cron/alerts/route.ts
app/api/explorer/route.ts
app/api/health/route.ts
app/api/lists/route.ts
app/api/market/klines/route.ts
app/api/market/macro/route.ts
app/api/market/route.ts
app/api/portfolio/snapshots/route.ts
app/api/recover/history/route.ts
app/api/secrets/batch/route.ts
app/api/secrets/bulk/route.ts
app/api/secrets/[id]/route.ts
app/api/secrets/route.ts
app/api/secrets/status/route.ts
app/api/settings/route.ts
app/api/sheet-store/route.ts
app/api/vanity/matches/route.ts
app/api/vanity/plans/[id]/route.ts
app/api/vanity/plans/route.ts
app/api/vanity/presets/route.ts
app/api/vanity/runs/route.ts
app/api/version/route.ts
app/api/wordlist/progress/route.ts
```

### 3. Flagged Secret-Field List Responses (Literal Code Evidence)
- `app/api/secrets/batch/route.ts:46-54` (**list response returning plaintext `secret`**):
```ts
    const items = docs.map((d) => ({
      walletId: d.walletId,
      type: d.type,
      secret: d.secret,
      ...(d.address ? { address: d.address } : {}),
      createdAt: d.createdAt,
    }))

    return NextResponse.json({ ok: true, items })
```
- `lib/sheets/runs-proxy.ts:59-64` (**passthrough on `revealSecret` and `revealSecretsBatch`**):
```ts
export const sanitizeSheetProxyResponse = (
  action: SheetStoreAction,
  body: Record<string, unknown>,
): Record<string, unknown> => {
  if (action !== 'listByRun' && action !== 'listRuns' && action !== 'list' && action !== 'loadProgress') return body
```
- `lib/auth/secret-auth.ts:72-76` (**soft fallback to `'site-owner'`**):
```ts
  return {
    success: true,
    ctx: {
      userId: 'site-owner',
      user: { id: 'site-owner', username: 'owner', passwordHash: '', createdAt: now },
```
- Verified non-secret list response: `app/api/secrets/status/route.ts:18` projects `{ _id: 0, walletId: 1, address: 1 }`; `app/api/vanity/matches/route.ts:15` projects `{ _id: 0, privateKey: 0 }`; `app/api/addresses/route.ts:25` maps through `toPublicDto`.

### 4. Environment Variable Names Referenced (23 names, values never read/printed)
```text
API_URL (scripts/test-balance-persist.ts:7 only)
APP_URL
COINGECKO_API_KEY
DISABLE_HMR
ETHERSCAN_API_KEY
FRED_API_KEY
GEMINI_API_KEY
GEMINI_MODEL
LOGIN_LINK_SECRET
MONGODB_DB
MONGODB_URI
NEXT_BUILD_DIR
NEXT_OUTPUT_STANDALONE
NEXT_PUBLIC_APP_VERSION
NEXT_PUBLIC_BUILD_ID
NEXT_PUBLIC_BUILD_TIME
NEXT_PUBLIC_GIT_SHA
NODE_ENV
PREVIEW_ORIGIN
SHEETS_TOKEN
SHEETS_WEBAPP_URL
SITE_PASSCODE
VERCEL_GIT_COMMIT_SHA
```

### 5. Security Check
No hardcoded API keys, DB URIs, or session secrets were found in code scanned during this run. Plaintext `secret` storage in MongoDB `wallet_secrets` and Google Sheets is an explicit owner decision documented in `RULES.md §5`.

### 6. Build / Lint / Typecheck
Not re-run because this task was strictly read-only documentation (no code changes). Previous `v0.1.17` build verification status remains noted in `STATE.md`.

## Problems
- `/app/applet` is not a git repository, so `git diff --stat` cannot be produced.
- `ROADMAP.md` does not exist yet at the repository root.
- `authenticateSecretRoute()` header comment claims "Hard gate 503 auth verifier", which contradicts its actual implementation (always returns `{ success: true, ctx: { userId: 'site-owner', ... } }` when no valid token is supplied).
- Minor typo from Part 1 in `ARCHITECTURE.md` line 14 (`34 route.ts` instead of `33 route.ts`).

## Noticed (not acted on)
1. `lib/auth/secret-auth.ts:72-88` silently authenticates missing/invalid tokens as `'site-owner'`, and `checkSecretRateLimit()` fails open (`return true`) on DB errors. If `middleware.ts` is ever bypassed or misconfigured on an API route, `POST /api/secrets/batch`, `GET /api/secrets/[id]`, and `POST /api/sheet-store` (`revealSecretsBatch`) would serve secrets without a session.
2. Six MongoDB collections (`app_settings`, `vanity_presets`, `vanity_runs`, `vanity_matches`, `wallet_secret_audit`, `wordlist_progress`) create no indexes in code; `vanity_presets`, `vanity_runs`, `vanity_matches`, and `wordlist_progress` sort/query by `userId` + timestamp/id and could degrade as history grows.
3. `POST /api/addresses/bulk-delete` deletes `wallet_addresses` and `wallet_secrets` but leaves related rows in `wallet_list_members` and `wallet_alert_rules`.

## Next step
Decide whether to address the `authenticateSecretRoute()` soft fallback and missing MongoDB indexes in a dedicated code task, create `ROADMAP.md`, and run a fresh `build` check for `v0.1.17`.
