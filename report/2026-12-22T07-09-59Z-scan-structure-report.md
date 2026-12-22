# Scan Part 1 of 2: Structure — Report

Timestamp (UTC): `2026-12-22T07-09-59Z`

## What changed
- Read-only structural scan of the Ledgerly repository (`v0.1.17`). No application code or `RULES.md` was modified.
- Created `ARCHITECTURE.md` documenting overview, folder map, all 15 App Router page/shell files, all 33 API `route.ts` endpoints, all 13 feature areas (purpose, key files, dependencies), shared components/utilities, and conventions.
- Created `STATE.md` documenting what exists, environment variable names referenced (no values), recent state, next steps, and verified places where code breaks `RULES.md`.
- Added this report under `report/2026-12-22T07-09-59Z-scan-structure-report.md`.
- No `package.json` version bump (docs/report-only change exempt per `RULES.md §10`).

## Reused (existing files used)
- `GLOBAL-RULES.md`, `RULES.md`, `README.md`, `package.json`, `next.config.ts`, `app/layout.tsx`, `components/layout/header.tsx`, `app/api/vanity/matches/route.ts`, `lib/named-lists.ts`, `lib/canonical-wallet-save.ts`, `report/`.

## Changed
- None (no code changed; `RULES.md` untouched).

## New
- `ARCHITECTURE.md`
- `STATE.md`
- `report/2026-12-22T07-09-59Z-scan-structure-report.md`

## Literal evidence

### Directory counts
```text
app                    48 files
components/layout      6 files
components/markets     14 files
components/ui          6 files
components/vault       234 files
hooks                  9 files
store                  3 files
types                  4 files
lib                    314 files
docs                   1 files
scripts                107 files
report                 54 files
public                 10 files
```

### `lib/` subfolder counts
```text
lib/addresses                  7 files
lib/address-traits             9 files
lib/auth                       5 files
lib/chains                     10 files
lib/db                         8 files
lib/dlp-lab                    2 files
lib/guards                     8 files
lib/partial-key-recovery       28 files
lib/sheets                     21 files
lib/storage-backend            5 files
lib/tasks                      6 files
lib/url-state                  4 files
lib/validations                1 files
lib/vanity-plan                12 files
lib/vanity-positions           6 files
lib/wordlist-sequential        6 files
```

### Full route list (`find app -type f | sort`)
```text
app/activity/page.tsx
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
app/balances/page.tsx
app/globals.css
app/layout.tsx
app/login/page.tsx
app/markets/page.tsx
app/markets/[symbol]/page.tsx
app/not-found.tsx
app/page.tsx
app/recover/page.tsx
app/safe-wallet/page.tsx
app/settings/page.tsx
app/vanity/page.tsx
app/wallets/page.tsx
app/wordlist/page.tsx
```

### `RULES.md` violation scans
- **Files > 200 code lines**: `TOTAL_OVER_200_CODE_LINES: 72` (top: `store/wallets.ts` 678/727, `components/vault/vault-list.tsx` 390/417, `components/vault/storage-management-panel.tsx` 354/376, `lib/vanity-draft-store.ts` 316/344, `components/vault/use-partial-key-recovery.ts` 308/334, `components/ui/portal-address-menu.tsx` 294/314, `components/vault/batches-cleanup-bar.tsx` 293/315).
- **API routes >= 100 code lines**: `API_ROUTES_100_PLUS: 2`:
```text
 180 code /  194 total  app/api/recover/history/route.ts
 115 code /  121 total  app/api/addresses/route.ts
```
- **`lib/` importing `store|components|app`**:
```text
lib/canonical-wallet-save.ts:2:import { useWalletStore } from '@/store/wallets'
lib/named-lists.ts:13:import { useWalletStore } from '@/store/wallets'
```
- **Direct `addWallet(` / `postRemote*(` in `components/` & `app/`**:
```text
components/vault/generated-phrase-derive-step.tsx:68:      await addWallet({
components/vault/recovery-result-card.tsx:97:      await addWallet({ ... })
components/vault/safe-wallet-complete.tsx:70:          await addWallet({ ... })
components/vault/upload-secrets-dialog.tsx:65:      const res = await postRemoteSecret({
components/vault/wallet-form.tsx:104:      await addWallet({
components/vault/import-private-key-dialog.tsx:119:        await addWallet({
components/vault/import-private-key-dialog.tsx:130:        await addWallet({
```
- **Type checks (`any`, `@ts-ignore`, `as` casts)**:
```text
ANY_COUNT: 0
TS_IGNORE_COUNT: 0
AS_CAST_COUNT: 65
```
- **`console.log|warn|error|info` count**: `0`.
- **`resolveVanityUserId` remaining callers**:
```text
app/api/wordlist/progress/route.ts:4,59,78
app/api/vanity/runs/route.ts:6,16,27,52
app/api/vanity/matches/route.ts:4,12,27,53
lib/vanity-db.ts:27
```
- **Env variable names referenced via `process.env.` (names only)**:
```text
APP_URL, COINGECKO_API_KEY, DISABLE_HMR, ETHERSCAN_API_KEY, FRED_API_KEY,
GEMINI_API_KEY, GEMINI_MODEL, LOGIN_LINK_SECRET, MONGODB_DB, MONGODB_URI,
NEXT_BUILD_DIR, NEXT_OUTPUT_STANDALONE, NEXT_PUBLIC_APP_VERSION,
NEXT_PUBLIC_BUILD_ID, NEXT_PUBLIC_BUILD_TIME, NEXT_PUBLIC_GIT_SHA, NODE_ENV,
PREVIEW_ORIGIN, SHEETS_TOKEN, SHEETS_WEBAPP_URL, SITE_PASSCODE,
VERCEL_GIT_COMMIT_SHA
```
- **Build / lint / typecheck**: Not executed because this task explicitly forbids code changes ("Change no code") and modifies only markdown docs/reports.

## Problems
- `/app/applet` is not a git repository (earlier check showed `git diff --stat` exiting `129`), so git diff evidence and commits are unavailable.
- `ROADMAP.md` does not exist yet at the repository root.
- Remaining gap: `build` for `v0.1.17` was not re-run in this read-only documentation scan.

## Noticed
1. `lib/named-lists.ts:13` imports `@/store/wallets`, an undocumented second `RULES.md §4` boundary violation alongside `lib/canonical-wallet-save.ts`.
2. Three API routes (`app/api/wordlist/progress/route.ts`, `app/api/vanity/runs/route.ts`, `app/api/vanity/matches/route.ts`) still use per-session `resolveVanityUserId` instead of stable `resolveVanityPresetUserScope`, which can break cross-device reads for those endpoints.
3. `next.config.ts` disables Next.js built-in build-time lint/type checks (`ignoreDuringBuilds: true`, `ignoreBuildErrors: true`), making standalone `typecheck` and `lint` scripts mandatory before shipping.

## Next step
Run scan part 2 of 2 (logic/security/data-flow/test coverage audit) or initialize `ROADMAP.md` and prioritize cleanup items listed in `STATE.md`.
