# Ledgerly — Architecture

Generated from read-only structural scan at `2026-12-22T07-09-59Z` (app version `0.1.17` from `package.json`).

## 1. Overview
Ledgerly is a Next.js 15 (App Router) + React 19 + TypeScript application using Tailwind CSS v4, Zustand (`store/`), Zod, `@noble/*` / `@scure/*` / `viem` for cryptographic derivation and recovery, `lightweight-charts` for market charts, WebCrypto (`PBKDF2-SHA256` + `AES-GCM`) for local encrypted records, MongoDB (`mongodb`) for server persistence, and an optional Google Apps Script web app proxy for Google Sheets storage. Global site access is gated by `middleware.ts` using an `httpOnly` `ledgerly_session` cookie issued via `SITE_PASSCODE` or one-time HMAC login links (`LOGIN_LINK_SECRET`).

Hard boundaries enforced by `RULES.md`: no checking generated seeds/keys against external address lists, no transaction signing/sending, no live buy/sell signals, and no mining integration.

## 2. Folder Map

| Path | Files | Responsibility |
| --- | ---: | --- |
| `app/` | 48 | Next.js App Router pages, root layout, global CSS, `not-found.tsx`, and 34 `route.ts` API endpoints |
| `components/layout/` | 6 | Sticky responsive `Header`, `MobileBottomNav`, `CommandPalette`, gas/tasks chips, `HeaderVersionPopover` |
| `components/markets/` | 14 | Markets hub tabs (overview, candlestick chart, backtest, analysis, confluence, macro, orderbook, watchlist, alerts, AI box) |
| `components/ui/` | 6 | Low-level primitives (`button`, `eip8117-address`, `number-stepper-input`, `portal-address-menu`, `sortable-table`, `url-state-bar`) |
| `components/vault/` | 234 | Feature UI and feature hooks for wallets, activity, balances, safe wallet, wordlist, vanity, recovery, DLP lab, sheets, settings, login |
| `hooks/` | 9 | Shared React hooks (`use-mobile`, `use-mobile-layer`, `use-idle-lock`, `use-update-detection`, `use-vanity-draft`, `use-pickable-wallets`, `use-address-trait-context`, `use-base58-working-state`, `use-run-results-sheet-loader`) |
| `store/` | 3 | Zustand stores (`wallets.ts`, `background-tasks.ts`, `wordlist-save.ts`) |
| `types/` | 4 | Shared TypeScript interfaces (`wallet.ts`, `wallet-lists.ts`, `wallet-store.ts`, `vault.ts`) |
| `lib/` | 314 | Pure business logic, crypto/workers, API/sync clients, DB layer, and 16 feature subfolders (listed below) |
| `docs/` | 1 | Self-hosting guide (`docs/SETUP.md`) |
| `scripts/` | 107 | Offline tests, DOM tests (`happy-dom`), benchmarks, and read-only diagnostic scripts |
| `report/` | 54+ | Append-only timestamped run reports |
| `public/` | 10 | Static image assets under `public/assets/aistudio/` |
| Root files | 16 | `GLOBAL-RULES.md`, `RULES.md`, `README.md`, `package.json`, `bun.lock`, `next.config.ts`, `middleware.ts`, `tsconfig.json`, `eslint.config.mjs`, `.eslintrc.json`, `postcss.config.mjs`, `netlify.toml`, `metadata.json`, `.env.example`, `.gitignore`, `next-env.d.ts` |

### `lib/` Subfolders

| Subfolder | Files | Responsibility |
| --- | ---: | --- |
| `lib/addresses/` | 7 | Bulk upsert, contract-type merge, paged batch type-check jobs & patchers |
| `lib/address-traits/` | 9 | Address trait detection, cohort stats, drift detection, ranking, speed store |
| `lib/auth/` | 5 | Cookie SameSite/Secure/CSRF policy, password hashing, redirect sanitization, session store, `authenticateSecretRoute` + rate limiter |
| `lib/chains/` | 10 | Multi-chain registry (EVM, BTC/UTXO, Solana, Sui, Aptos, TON, Tron, Cosmos, XRP, Ed25519) and compatibility |
| `lib/db/` | 8 | Cached MongoDB client (`mongo.ts`), `wallet_addresses` write guard, `secrets-db`, `lists-db`, `alerts-db`, `alerts-digest`, `deleted-wallets`, `vanity-plans-db` |
| `lib/dlp-lab/` | 2 | Finite-field toy-curve arithmetic and live DLP algorithm race (Linear, BSGS, Kangaroo, Pollard's Rho, Pohlig-Hellman) |
| `lib/guards/` | 8 | Blocklist, entropy tier-1 checks, key/seed/vanity/custom-pool validation guards |
| `lib/partial-key-recovery/` | 28 | Key template parser, combinadics enumerator, sharding, cursor, batched-affine linear worker, deterministic BSGS (`<=32`-bit), Pollard's Kangaroo, TX pubkey resolver, history/checkpoints/sync |
| `lib/sheets/` | 21 | Google Sheets Apps Script client, write queue, dedup, payload mappers, activity reconcile, balance flow, migration, self-test |
| `lib/storage-backend/` | 5 | Storage routing abstraction (`mongo-backend`, `sheet-backend`, `routing`, `types`) |
| `lib/tasks/` | 6 | Background task manager types, helpers, local persistence, visibility, task runners |
| `lib/url-state/` | 4 | Zod-validated URL query state parser and Markets URL codecs |
| `lib/validations/` | 1 | Named lists Zod schemas (`lists.ts`) |
| `lib/vanity-plan/` | 12 | Multi-pattern Address Plan builder, slot allocation, dedupe, quick select, filters, codec |
| `lib/vanity-positions/` | 6 | Position feasibility checks, smart scoring, pattern construction |
| `lib/wordlist-sequential/` | 6 | Deterministic sequential/permuted Feistel cursor, sharding, weak-pattern stream |

Root `lib/` modules cover crypto/derivation (`bip39.ts`, `derive.ts`, `derive-verify.ts`, `btc.ts`, `secp256k1-key.ts`, `safe-wallet.ts`, `vault.ts`), vanity engines (`vanity-*.ts`), wallet analytics (`wallet-analytics-*.ts`), RPC/explorer/balances (`rpc*.ts`, `balance-fetcher.ts`, `explorer-proxy.ts`, `activity-*.ts`), markets (`market-*.ts`, `indicators.ts`, `macro-data.ts`), sync/export (`sync.ts`, `bulk-*.ts`, `backup.ts`, `csv-export.ts`, `batch-export.ts`), and utilities (`time-vn.ts`, `vietnam-time.ts`, `app-version.ts`, `update-detection.ts`, `ai-redactor.ts`, `utils.ts`).

## 3. Pages & Routes

### App Router Pages & Shell (15 files)
| Route / File | Purpose |
| --- | --- |
| `app/layout.tsx` | Root dark-theme shell with `Header`, `<main>`, and `MobileBottomNav` |
| `app/globals.css` | Tailwind v4 global styles |
| `app/not-found.tsx` | 404 fallback page |
| `/` (`app/page.tsx`) | Home dashboard (`HomeDashboard`) |
| `/login` (`app/login/page.tsx`) | Passcode login and one-time login link redemption target |
| `/markets` (`app/markets/page.tsx`) | Markets hub (Overview, Chart, Backtest, Analysis, Watchlist, Alerts) |
| `/markets/[symbol]` (`app/markets/[symbol]/page.tsx`) | Dynamic USDT pair detail view |
| `/wallets` (`app/wallets/page.tsx`) | Wallets management (`WalletsTabsShell`) |
| `/balances` (`app/balances/page.tsx`) | Legacy redirect to `/wallets` |
| `/activity` (`app/activity/page.tsx`) | Multi-chain network feed, history, and address activity lookup |
| `/safe-wallet` (`app/safe-wallet/page.tsx`) | Offline-ready Safe Wallet generation wizard |
| `/wordlist` (`app/wordlist/page.tsx`) | Offline BIP-39 Wordlist & Batch Generator |
| `/vanity` (`app/vanity/page.tsx`) | Vanity address generator with `SheetRoutingToggle` and `VanityPanel` |
| `/recover` (`app/recover/page.tsx`) | BIP-39 mnemonic recovery & 5. Partial Key Recovery workbench |
| `/settings` (`app/settings/page.tsx`) | RPC endpoints, tokens, explorers, automation, storage, and backups |

Configured temporary redirects in `next.config.ts`: `/derive` (built dynamically), `/approvals`, and `/send` redirect to `/wallets`. Global request protection runs through `middleware.ts` (allows `/api/auth*` and `/login`, verifies `ledgerly_session`, strips secret query params, redeems `?token=`).

### API Routes (33 `route.ts` endpoints)

| Endpoint | File | Purpose |
| --- | --- | --- |
| `/api/health` | `app/api/health/route.ts` | Lightweight health check |
| `/api/version` | `app/api/version/route.ts` | Public no-store `{ version, sha, buildId, buildTime }` |
| `/api/auth` | `app/api/auth/route.ts` | Passcode login, one-time HMAC token redemption, session verify |
| `/api/auth/session` | `app/api/auth/session/route.ts` | Session cookie verification for client bootstrap |
| `/api/auth/logout` | `app/api/auth/logout/route.ts` | Revoke MongoDB session and clear cookie |
| `/api/addresses` | `app/api/addresses/route.ts` | Public wallet address CRUD via `writeWalletAddressRecord` (watch-only insert-only guard) |
| `/api/addresses/bulk` | `app/api/addresses/bulk/route.ts` | Bulk public address upsert (re-add safe) |
| `/api/addresses/bulk-delete` | `app/api/addresses/bulk-delete/route.ts` | Chunked bulk delete with tombstones (`deleted_wallet_ids`) and secret purge |
| `/api/addresses/check-batch` | `app/api/addresses/check-batch/route.ts` | Server-side batch balance check job control |
| `/api/address-book` | `app/api/address-book/route.ts` | Address book MongoDB GET/POST/DELETE |
| `/api/lists` | `app/api/lists/route.ts` | Named wallet lists and membership CRUD |
| `/api/portfolio/snapshots` | `app/api/portfolio/snapshots/route.ts` | Daily portfolio valuation snapshots and 30-day history |
| `/api/secrets` | `app/api/secrets/route.ts` | Secret upload (single/batch) with address re-derivation check |
| `/api/secrets/bulk` | `app/api/secrets/bulk/route.ts` | Bulk secret upload (up to 500 items) with re-derivation check |
| `/api/secrets/batch` | `app/api/secrets/batch/route.ts` | Paginated batch secret read (max 200 ids) for in-memory Wallets table |
| `/api/secrets/[id]` | `app/api/secrets/[id]/route.ts` | Single secret reveal (GET), verified PATCH, DELETE |
| `/api/secrets/status` | `app/api/secrets/status/route.ts` | Secret presence check (`{ walletId, present }` only) |
| `/api/settings` | `app/api/settings/route.ts` | Global app settings GET/PUT (`app_settings`) |
| `/api/sheet-store` | `app/api/sheet-store/route.ts` | Server proxy to Google Sheets Apps Script web app |
| `/api/explorer` | `app/api/explorer/route.ts` | Etherscan V2 proxy with rate queue, 60s cache, RPC fallback |
| `/api/alerts` | `app/api/alerts/route.ts` | Tracked wallet alert rules CRUD and manual evaluation |
| `/api/cron/alerts` | `app/api/cron/alerts/route.ts` | Scheduled/manual alert evaluation and weekly digest |
| `/api/ai` | `app/api/ai/route.ts` | Redacted server-side technical explanation (`GEMINI_API_KEY`) |
| `/api/market` | `app/api/market/route.ts` | 20-pair USDT spot market snapshot (Binance + CoinGecko fallback) |
| `/api/market/klines` | `app/api/market/klines/route.ts` | Historical candlestick klines (`200`, `1000`, `full`) |
| `/api/market/macro` | `app/api/market/macro/route.ts` | FRED macro series (`FEDFUNDS`, `DFF`) and BTC return correlations |
| `/api/vanity/presets` | `app/api/vanity/presets/route.ts` | Vanity pattern presets CRUD (stable session `userId` scope) |
| `/api/vanity/runs` | `app/api/vanity/runs/route.ts` | Vanity run metadata history CRUD |
| `/api/vanity/matches` | `app/api/vanity/matches/route.ts` | Vanity match metadata bulk upsert (delegates to `upsertVanityMatchMetaBatch`, projects out `privateKey`) |
| `/api/vanity/plans` | `app/api/vanity/plans/route.ts` | Save 30+ pattern shared Vanity plans (30-day TTL, zero secrets) |
| `/api/vanity/plans/[id]` | `app/api/vanity/plans/[id]/route.ts` | Load non-expired shared Vanity plan by ID |
| `/api/wordlist/progress` | `app/api/wordlist/progress/route.ts` | MongoDB fallback store for Wordlist sequential/permuted shard checkpoints |
| `/api/recover/history` | `app/api/recover/history/route.ts` | Non-secret Key Recovery run history CRUD with stable `userId` scoping, legacy session migration, CSRF checks |

## 4. Features

1. **Site Auth & Sessions** — Single-passcode login (`SITE_PASSCODE`), one-time HMAC login links (`LOGIN_LINK_SECRET`), 30-day MongoDB sessions, cookie policy for preview vs production, CSRF origin verification.
   - *Key files*: `middleware.ts`, `lib/auth/{session,cookie-policy,secret-auth,password,redirect-target}.ts`, `app/api/auth/**/route.ts`, `app/login/page.tsx`, `components/vault/site-login-form.tsx`.
   - *Depends on*: MongoDB (`users`, `sessions`, `one_time_tokens`, `rate_limits`).
2. **Home Dashboard & Portfolio** — Portfolio summary cards, 30-day snapshots, quick market card.
   - *Key files*: `app/page.tsx`, `components/vault/home-dashboard*.tsx`, `components/vault/home-portfolio-tab.tsx`, `components/vault/home-market-card.tsx`, `lib/portfolio.ts`, `app/api/portfolio/snapshots/route.ts`.
   - *Depends on*: `store/wallets.ts`, `lib/market-client.ts`, MongoDB `portfolio_daily_snapshots`.
3. **Wallets, Lists, Address Book & Analytics** — Unified wallet table with ownership/batch/compatibility/analytics tabs, named lists, address traits, NL search, uniqueness lookup, bulk actions.
   - *Key files*: `app/wallets/page.tsx`, `components/vault/wallets-*.tsx`, `components/vault/vault-list*.tsx`, `components/vault/wallet-analytics-*.tsx`, `components/vault/address-book-*.tsx`, `lib/wallet-analytics*.ts`, `lib/address-traits/*`, `lib/named-lists*.ts`, `app/api/addresses/**/route.ts`, `app/api/lists/route.ts`, `app/api/address-book/route.ts`.
   - *Depends on*: `store/wallets.ts`, `lib/db/wallet-addresses-write-guard.ts`, `lib/chains/*`, `lib/storage-backend/*`.
4. **Secret Vault & Storage Routing** — Local WebCrypto encryption (`PBKDF2-SHA256` + `AES-GCM`), per-source routing (`MongoDB` / `Sheet` / `Both`), re-derivation-verified secret writes, 15s single-reveal modal, volatile in-memory table reads.
   - *Key files*: `lib/vault.ts`, `lib/storage.ts`, `lib/db/secrets-db.ts`, `lib/storage-backend/*`, `lib/sheets/*`, `app/api/secrets/**/route.ts`, `app/api/sheet-store/route.ts`, `components/vault/{secret-reveal-modal,db-secret-reveal-box,sheet-routing-toggle,upload-secrets-dialog}.tsx`.
   - *Depends on*: `lib/auth/secret-auth.ts`, `lib/derive-verify.ts`, `SHEETS_WEBAPP_URL`, `SHEETS_TOKEN`.
5. **Multi-Chain Balances, RPC & Background Tasks** — Multicall EVM and non-EVM balance fetching with persistent snapshots, global task drawer, RPC queue.
   - *Key files*: `lib/balance-fetcher.ts`, `lib/rpc*.ts`, `lib/chains/*`, `lib/tasks/*`, `store/background-tasks.ts`, `components/layout/header-tasks-chip.tsx`, `components/vault/{balances-table,wallets-check-balances-panel,use-task-balance-check}.*`.
   - *Depends on*: `store/wallets.ts`, `app/api/addresses/check-batch/route.ts`, `app/api/settings/route.ts`.
6. **Activity Feed, Explorer Proxy & Alerts** — Multi-chain feed, counterparty analysis, watch-address dialogs, alert rules, cron evaluation & weekly digest.
   - *Key files*: `app/activity/page.tsx`, `components/vault/activity-*.tsx`, `components/vault/alerts-panel.tsx`, `lib/activity-*.ts`, `lib/explorer-proxy.ts`, `lib/db/{alerts-db,alerts-digest}.ts`, `app/api/explorer/route.ts`, `app/api/alerts/route.ts`, `app/api/cron/alerts/route.ts`.
   - *Depends on*: `ETHERSCAN_API_KEY`, RPC config, MongoDB.
7. **Markets Hub** — 20-pair USDT spot overview, TradingView `lightweight-charts` candlesticks, backtesting, candlestick patterns, confluence/divergence, FRED macro correlation, watchlist, alerts, redacted AI explain box.
   - *Key files*: `app/markets/page.tsx`, `app/markets/[symbol]/page.tsx`, `components/markets/*`, `lib/market-*.ts`, `lib/indicators.ts`, `lib/macro-data.ts`, `app/api/market/**/route.ts`.
   - *Depends on*: Binance/CoinGecko (optional `COINGECKO_API_KEY`), `FRED_API_KEY`, `lib/url-state/markets-url.ts`.
8. **Safe Wallet Generation Wizard** — Guided offline-ready entropy collection, checklist, reveal, challenge, and save wizard.
   - *Key files*: `app/safe-wallet/page.tsx`, `components/vault/safe-wallet-*.tsx`, `lib/safe-wallet.ts`, `lib/guards/*`.
   - *Depends on*: `lib/derive.ts`, `lib/bip39*.ts`, `store/wallets.ts`.
9. **Wordlist & Batch Generator** — Offline BIP-39 phrase generation, fixed last word, custom word pools, deterministic Feistel sequential/permuted sharding, background worker pool.
   - *Key files*: `app/wordlist/page.tsx`, `components/vault/{wordlist-*,batch-generator-*,use-wordlist-*}.*`, `lib/wordlist-sequential/*`, `lib/batch-generator-worker.ts`, `store/wordlist-save.ts`, `app/api/wordlist/progress/route.ts`.
   - *Depends on*: `lib/storage-backend/*`, `lib/vanity-seed-core.ts`, `lib/fast-bip39-seed.ts`.
10. **Vanity Address Generator** — Multi-mode EVM/Base58/seed vanity worker pools, feasibility gating, Quick Use position picker, Address Plan (up to 500 patterns), shared plans, presets, runs, match metadata, activity log, benchmarks/perf probe.
    - *Key files*: `app/vanity/page.tsx`, `components/vault/{vanity-*,quick-use-*,pick-from-wallets-*}.*`, `lib/vanity-*.ts`, `lib/vanity-plan/*`, `lib/vanity-positions/*`, `app/api/vanity/**/route.ts`.
    - *Depends on*: `lib/guards/vanity-validator.ts`, `lib/vanity-preset-db-helpers.ts`, `lib/storage-backend/*`, MongoDB.
11. **Recovery Workbench (BIP-39 + 5. Partial Key Recovery + DLP Algorithm Lab)** — Mnemonic recovery grid/worker plus 64-hex Partial Key Recovery with auto-routed Linear batched-affine workers, deterministic BSGS (`<=32`-bit, `<=65,536` baby steps), Pollard's Kangaroo (pubkey or outgoing TX hash), cross-device run history & exact per-shard sequential resume, and toy-curve DLP Algorithm Lab (Linear, BSGS, Kangaroo, Pollard's Rho, Pohlig-Hellman).
    - *Key files*: `app/recover/page.tsx`, `components/vault/{recovery-*,partial-key-recovery-*,use-partial-key-recovery*,use-tx-public-key-resolver,dlp-algorithm-lab,dlp-secp256k1-matrix}.*`, `lib/recovery-*.ts`, `lib/partial-key-recovery/*`, `lib/dlp-lab/*`, `app/api/recover/history/route.ts`.
    - *Depends on*: `lib/vanity-preset-db-helpers.ts`, `lib/auth/{cookie-policy,session}.ts`, MongoDB `recovery_history`, `store/wallets.ts` (own EVM addresses).
12. **Settings, Storage Management, Backups & Versioning** — RPC/token/explorer config, automation toggles, Google Sheet self-test & migration, encrypted backups, Semver version popover (`package.json`), update detection.
    - *Key files*: `app/settings/page.tsx`, `components/vault/{rpc-config-panel,token-manager-panel,chain-explorer-settings-panel,automation-settings-panel,storage-management-panel,backup-panel,sheet-self-test-panel,sheet-migration-dialog}.*`, `components/layout/header-version-popover.tsx`, `lib/{settings-sync,storage-management,backup,app-version,update-detection}.ts`, `app/api/settings/route.ts`, `app/api/version/route.ts`.
    - *Depends on*: `next.config.ts`, `app_settings` collection, `lib/sheets/*`.
13. **AI Redacted Explanation** — Server-side technical explanation endpoint rejecting keys/seeds via `redactAiPayload`.
    - *Key files*: `app/api/ai/route.ts`, `lib/ai-redactor.ts`, `components/vault/ai-explain-modal.tsx`, `components/markets/market-ai-explain-box.tsx`.
    - *Depends on*: `GEMINI_API_KEY`, `GEMINI_MODEL`.

## 5. Shared Components & Utilities
- **Navigation & shell**: `components/layout/header.tsx` (ResizeObserver overflow nav, gas/ETH chips, sync button), `mobile-bottom-nav.tsx`, `command-palette.tsx`, `header-tasks-chip.tsx`, `header-gas-chip.tsx`, `header-version-popover.tsx`.
- **UI primitives**: `components/ui/{button,eip8117-address,number-stepper-input,portal-address-menu,sortable-table,url-state-bar}.tsx`.
- **Shared hooks**: `hooks/{use-mobile,use-mobile-layer,use-idle-lock,use-update-detection,use-vanity-draft,use-pickable-wallets,use-address-trait-context,use-base58-working-state,use-run-results-sheet-loader}.ts`.
- **State stores**: `store/wallets.ts` (main wallet/settings/sync store), `store/background-tasks.ts` (global task runner state), `store/wordlist-save.ts` (wordlist save coordinator).
- **Shared types**: `types/{wallet,wallet-lists,wallet-store,vault}.ts`.
- **Core utilities**: `lib/db/mongo.ts` (cached client + typed collections + startup indexes), `lib/db/wallet-addresses-write-guard.ts`, `lib/time-vn.ts` & `lib/vietnam-time.ts` (Vietnam ISO/date formatting), `lib/utils.ts` (`cn()`), `lib/url-state/*` (Zod URL state codecs), `lib/vanity-preset-db-helpers.ts` (`resolveVanityPresetUserScope`), `lib/canonical-wallet-save.ts` (canonical save wrapper).

## 6. Conventions for Adding New Things
- **Layer direction (`RULES.md §4`)**: `types -> lib -> store -> components -> app`. Keep `lib/` free of `store/`, `components/`, and `app/` imports.
- **File size (`RULES.md §3`)**: New modules <=200 code lines; components 80–150 lines; API routes <100 lines. Put new logic in focused helper modules instead of growing oversized files (`store/wallets.ts`, etc.).
- **Type safety (`RULES.md §8`)**: TypeScript strict; no `any`, no `@ts-ignore`, avoid `as` casts (use type guards and Zod).
- **Secrets & DB (`RULES.md §5–6`)**: Route all `wallet_addresses` writes through `writeWalletAddressRecord()`. Never include private keys/seeds/WIF in `/api/addresses*`, `/api/vanity/*`, logs, URLs, or RPC payloads. Use stable `userId` scoping (`resolveVanityPresetUserScope` / `validateSessionToken`), never raw per-device session cookies. Env vars stay server-only except explicit `NEXT_PUBLIC_*` build metadata.
- **Verification & versioning (`RULES.md §9–10`, `GLOBAL-RULES.md`)**: Bump `package.json` patch version for code/UI/config changes (docs/reports/offline scripts exempt). Run `typecheck`, `lint`, and `build`; save a new timestamped report in `report/` every run; update `STATE.md` every run.
- **UI**: Tailwind CSS utilities, `lucide-react` icons, `motion/react` animations, `min-h-[44px]` touch targets and `text-base` inputs on mobile, max 4Hz UI updates from worker loops.

---

# Part 2 — Data Models, Endpoints, Services & Storage

Appended from read-only data/services scan at `2026-12-22T07-16-22Z` (app version `0.1.17`, no code modified).

## 7. Data Models & MongoDB Collections (21 Collections)

All MongoDB access runs through `getMongoDb()` (`lib/db/mongo.ts`) except `wordlist_progress`, which calls `getMongoDb()` directly inside `app/api/wordlist/progress/route.ts`.

| # | Collection | Defined In | Key Fields | Indexes & TTL | Logical Relations |
| ---: | --- | --- | --- | --- | --- |
| 1 | `users` | `lib/auth/session.ts` | `id`, `username`, `passwordHash`, `createdAt` | Unique `username`; unique `id` | Referenced by `sessions.userId` and scoped collections |
| 2 | `sessions` | `lib/auth/session.ts` | `id`, `tokenHash`, `userId`, `createdAt`, `expiresAt`, `ip`, `userAgent` | Unique `tokenHash`; TTL `expiresAt` (0s); `userId` | `userId -> users.id` |
| 3 | `one_time_tokens` | `lib/auth/session.ts` | `nonce`, `expiry`, `token`, `used`, `createdAt`, `expiresAt`, `usedAt?` | Unique `nonce`; TTL `expiresAt` (0s) | Exchanges into `sessions` row on login |
| 4 | `wallet_addresses` | `lib/db/mongo.ts` (+ write guard) | `id`, `userId?`, `family?`, `chainFamily?`, `batchId?`, `runId?`, `label`, `chain`, `chains?`, `address`, `addressLower`, `type?`, `wordCount?`, `tracked`, `trackedAt?`, `createdAt`, `updatedAt?`, `tags?`, `listIds?`, `note?`, `contractType?`, `chainTypes?`, `seenIn?`, `balance?`, `balances?`, `isInternalBatch?`, `isVaultRecovery?` | Unique `(userId, family, address)`; `(userId, batchId)`; `(userId, tracked)`; no TTL | Soft-linked to `wallet_secrets.walletId` / `address`, `wallet_list_members.walletId` / `addressLower`, `wallet_alert_rules.walletId` / `addressLower`, `vanity_runs.id` via `runId` |
| 5 | `rate_limits` | `lib/db/mongo.ts` | `key`, `ip`, `windowMinute`, `count`, `createdAt`, `expiresAt` | Unique `key`; TTL `expiresAt` (0s, 120s window) | Shared by `checkSecretRateLimit()` |
| 6 | `app_settings` | `lib/db/mongo.ts` | `key: 'global'`, `customChains`, `rpcUrls`, `tokens`, `vanityPresets?`, `allowLinkAutostart?`, `autostartDelaySeconds?`, `rollingBufferCap?`, `saveResultsToSheet?`, `updatedAt` | **None created in code** | Singleton keyed by `key: 'global'` |
| 7 | `vanity_presets` | `lib/db/mongo.ts` | `id`, `userId`, `name`, `patterns[]`, `targetGroups?[]`, `workerCount`, `stopMode`, `generationMode?`, `seedScanMode?`, `seedWordCount?`, `targetMatches`, `targetSeconds`, `maxRunMinutes`, `maxAttemptsCap`, `updatedAt` | **None created in code** | Scoped by `userId` (`resolveVanityPresetUserScope`) |
| 8 | `vanity_runs` | `lib/db/mongo.ts` | `id`, `userId`, `timestamp`, `patterns[]`, `targetGroups?[]`, `patternSummary`, `mode`, `workerCount`, `stopMode`, `generationMode?`, `seedScanMode?`, `seedWordCount?`, `targetMatches`, `targetSeconds`, `maxRunMinutes`, `maxAttemptsCap`, `attempts`, `durationMs`, `speed`, `stopReason`, `interrupted`, `matchCount`, `savedCount?`, `source?` | **None created in code** | Referenced by `vanity_matches.runId` and `wallet_addresses.runId` |
| 9 | `vanity_matches` | `lib/db/mongo.ts` | `id`, `userId`, `runId?`, `address`, `privateKey` *(legacy field; `upsertVanityMatchMetaBatch` writes `''`, GET excludes it)*, `matchedPattern`, `matchedLabel?`, `matchedPatternIds?`, `matchedLabels?`, `wordCount?`, `highlightRanges`, `attempts`, `elapsedMs`, `createdAt`, `targetGroupId?`, `targetGroupLabel?`, `matchedRuleCount?`, `totalGroupRules?`, `targetQualified?` | **None created in code** | `runId -> vanity_runs.id` |
| 10 | `portfolio_daily_snapshots` | `lib/db/mongo.ts` | `userId`, `dateKey`, `totalUsd`, `byChain`, `byCoin`, `stale`, `updatedAt` | Unique `(userId, dateKey)` | One row per user per Vietnam date key |
| 11 | `address_book` | `lib/db/mongo.ts` | `id`, `userId`, `address`, `addressLower`, `label`, `group`, `note`, `source`, `updatedAt` | Unique `(userId, addressLower)` | Independent user-scoped contact records |
| 12 | `recovery_history` | `lib/db/mongo.ts` | `id`, `userId`, `templateSignature`, `maskedPreview`, `granularity`, `engineMode`, `status`, `workerCount`, `totalCombinations`, `shardRanges[]`, `overallNextStartIndex`, `evaluatedCount`, `testedCount`, `elapsedMs`, `matchCount`, `targetAddress?`, `targetPublicKey?`, `targetTxHash?`, `kangarooMeta?`, `bsgsMeta?`, `label?`, `createdAt`, `updatedAt` | Unique `(userId, id)`; `(userId, updatedAt desc)` | Non-secret checkpoints; optional `targetAddress` matches wallet EVM address |
| 13 | `wallet_secrets` | `lib/db/secrets-db.ts` | `walletId`, `userId`, `family?`, `address?`, `type: 'seed'|'key'|'wif'`, `wordCount?`, `secret` *(plain per owner decision in `RULES.md §5`)*, `createdAt`, `updatedAt?` | Unique `(walletId, userId)`; `(userId, family, address)`; `userId`; `walletId` | `walletId -> wallet_addresses.id` (or `address` fallback) |
| 14 | `wallet_secret_audit` | `lib/db/secrets-db.ts` | `time`, `walletId`, `ip` | **None created in code** | Append-only audit log for `GET /api/secrets/[id]` and `POST /api/secrets/batch` |
| 15 | `wallet_lists` | `lib/db/lists-db.ts` | `userId`, `id`, `name`, `color`, `createdAt`, `updatedAt` | Unique `(userId, id)` | Parent of `wallet_list_members.listId` |
| 16 | `wallet_list_members` | `lib/db/lists-db.ts` | `userId`, `listId`, `memberKey` (`chain:addressLower`), `walletId?`, `address`, `addressLower`, `chain`, `createdAt`, `updatedAt` | Unique `(userId, listId, memberKey)`; `(userId, memberKey)` | `listId -> wallet_lists.id`; `walletId -> wallet_addresses.id` |
| 17 | `deleted_wallet_ids` | `lib/db/deleted-wallets.ts` | `id` (or `addr:<addressLower>`), `addressLower?`, `reason: 'deleted'|'migrated_to_sheet'`, `deletedAt` | Unique `id`; `addressLower` | Tombstones preventing deleted/migrated wallets from re-appearing on sync |
| 18 | `vanity_shared_plans` | `lib/db/vanity-plans-db.ts` | `id`, `userId`, `patterns[]`, `targetGroups[]`, `options`, `createdAt`, `expiresAt` | Unique `id`; TTL `expiresAt` (0s, 30-day TTL) | Shareable zero-secret plan snapshots |
| 19 | `wallet_alert_rules` | `lib/db/alerts-db.ts` | `id`, `userId`, `walletId`, `address`, `addressLower`, `chain`, `label`, `enabled`, `mode`, `thresholdAmount`, `lastBalanceFormatted`, `lastCheckedAt`, `updatedAt` | Unique `(userId, addressLower, chain)`; `enabled` | Parent of `wallet_alert_history.ruleId`; soft-linked to `wallet_addresses` |
| 20 | `wallet_alert_history` | `lib/db/alerts-db.ts` | `id`, `userId`, `dedupeKey`, `ruleId`, `address`, `chain`, `symbol`, `previousBalance`, `newBalance`, `deltaFormatted`, `explorerUrl`, `triggeredAt` | Unique `dedupeKey`; `(userId, triggeredAt desc)` | `ruleId -> wallet_alert_rules.id` |
| 21 | `wordlist_progress` | `app/api/wordlist/progress/route.ts` | `userId`, `shardId`, `dateKey`, `daySlot`, `workerId`, `workerCount`, `mode`, `wordCount`, `rangeStart`, `rangeEnd`, `rangeTotal`, `visitIndex`, `cursor`, `total`, `attempts`, `phase`, `updatedAt` | **None created in code** | MongoDB fallback mirror of Sheet `saveProgress`/`loadProgress` checkpoints |

*Note on relations*: MongoDB stores no enforced foreign-key constraints; links above are logical string references. Bulk deletes (`POST /api/addresses/bulk-delete`) delete from `wallet_addresses` and `wallet_secrets` and write tombstones to `deleted_wallet_ids`, but do not cascade-delete `wallet_list_members` or `wallet_alert_rules`.

## 8. API Endpoints & Returned Fields (33 Route Files)

### Secret-Field List Response Audit (Flagged)
- **FLAGGED — `POST /api/secrets/batch`** (`app/api/secrets/batch/route.ts:46-54`): Returns a **list** (`{ ok, items: [{ walletId, type, secret, address?, createdAt }] }`) containing plaintext `secret` values (up to 200 ids per request). Intentional for Wallets table in-memory display per `RULES.md §5`. Protected by fail-closed `authenticateSecretRoute()` (`503` if `SITE_PASSCODE` unset, `401` if missing/invalid session/token) and `middleware.ts` (`v0.1.18`).
- **FLAGGED (proxy passthrough) — `POST /api/sheet-store`** (`app/api/sheet-store/route.ts`, `lib/sheets/runs-proxy.ts:59-72`): `sanitizeSheetProxyResponse()` strips `secret`/`privateKey`/`seed`/`seedPhrase`/`wif`/`mnemonic` for `listByRun`, `listRuns`, `list`, and `loadProgress`, but intentionally passes upstream responses through unmodified for `revealSecret` and **`revealSecretsBatch`** (batch list of secrets from Google Sheets). Protected by fail-closed `authenticateSecretRoute()`.
- **Single-record secret read (not a list) — `GET /api/secrets/[id]`**: Returns `{ walletId, type, secret, createdAt }` for one `walletId`/address. Protected by fail-closed `authenticateSecretRoute()`.
- **All other list endpoints verified free of secret fields**: `GET /api/secrets/status` returns only `{ walletId, present }`; `GET /api/addresses` uses `toPublicDto`; `GET /api/vanity/matches` projects `{ _id: 0, privateKey: 0 }`; `GET /api/vanity/presets`, `GET /api/vanity/runs`, `GET /api/recover/history`, `GET /api/wordlist/progress`, `GET /api/lists`, `GET /api/address-book`, `GET /api/alerts`, and `GET /api/portfolio/snapshots` return public metadata only.

### Complete Endpoint Reference

| Endpoint | Methods | Auth / Scope Helper | Success JSON Returned Fields | Error Fields |
| --- | --- | --- | --- | --- |
| `/api/health` | `GET` | Public *(allowed in `middleware.ts`)* | `{ ok, status, timestamp }` | — |
| `/api/version` | `GET` | Public (`no-store`, allowed in `middleware.ts`) | `{ version, sha, buildId, buildTime }` | — |
| `/api/auth` | `GET`, `POST` | Fail-closed (`503` unset `SITE_PASSCODE`, `401` invalid) + CSRF | `GET`: `{ ok, authenticated, user: { id, username } }` · `POST`: `{ ok, authenticated, ... }` + sets session cookie | `{ ok: false, authenticated?, error }` |
| `/api/auth/session` | `GET` | Fail-closed (`503`/`401`, never auto-creates sessions) | `{ ok, authenticated, user: { id, username } }` | `{ ok: false, authenticated: false, error }` |
| `/api/auth/logout` | `POST` | Session cookie | `{ ok: true }` + clears cookie | `{ ok: false, error }` |
| `/api/addresses` | `GET`, `POST`, `PATCH`, `DELETE` | `authenticateSecretRoute` *(fail-closed)* | `GET`: `{ addresses[], deletedIds[], migratedIds[] }` · `POST`/`PATCH`: `{ address }` (`toPublicDto`) · `DELETE`: `{ ok: true }` | `{ error }` |
| `/api/addresses/bulk` | `POST` | `authenticateSecretRoute` *(fail-closed)* | `{ ok, succeededCount, failedCount, failures[] }` | `{ error }` |
| `/api/addresses/bulk-delete` | `POST` | `authenticateSecretRoute` *(fail-closed)* | `{ ok: true, deletedCount }` | `{ error }` |
| `/api/addresses/check-batch` | `GET`, `POST` | `authenticateSecretRoute` *(fail-closed)* | `{ job }` (`CheckBatchJobSnapshot`) | `{ error }` |
| `/api/address-book` | `GET`, `POST`, `DELETE` | `authenticateSecretRoute` *(fail-closed)* | `GET`: `{ items[] }` · `POST`/`DELETE`: `{ ok: true }` | `{ error }` / empty `items[]` |
| `/api/lists` | `GET`, `POST` | `authenticateSecretRoute` *(fail-closed; reads keep legacy `'site-owner'` docs)* | `GET`: `{ ok, lists[], memberships[] }` · `POST`: `{ ok, list? \| updatedCount? }` | `{ ok: false, error \| lists/memberships }` |
| `/api/portfolio/snapshots` | `GET`, `POST` | `authenticateSecretRoute` *(fail-closed)* | `{ ok: true, snapshots: [{ day, totalUsd }] }` | `{ ok: true, snapshots: [] }` |
| `/api/secrets` | `POST` | `authenticateSecretRoute` *(fail-closed)* + rate limit (60/m) | `{ success, uploadedCount, failedCount, results: [{ walletId, verified, error? }] }` | `{ error }` |
| `/api/secrets/bulk` | `POST` | `authenticateSecretRoute` *(fail-closed)* + rate limit (120/m) | `{ ok, succeededCount, failedCount, failures: [{ address?, error }] }` | `{ error }` |
| `/api/secrets/batch` | `POST` | `authenticateSecretRoute` *(fail-closed)* + rate limit (120/m) | **`{ ok: true, items: [{ walletId, type, secret, address?, createdAt }] }`** *(FLAGGED)* | `{ error }` |
| `/api/secrets/[id]` | `GET`, `PATCH`, `DELETE` | `authenticateSecretRoute` *(fail-closed)* + rate limit (60/30/none) | `GET`: **`{ walletId, type, secret, createdAt }`** *(single reveal)* · `PATCH`/`DELETE`: `{ ok: true }` | `{ error }` |
| `/api/secrets/status` | `GET` | `authenticateSecretRoute` *(fail-closed)* | `{ items: [{ walletId, present: true }] }` | `{ items: [] }` |
| `/api/settings` | `GET`, `PUT` | `authenticateSecretRoute` *(fail-closed)* | `{ settings }` (`AppSettingsDocument`) | `{ error }` / defaults |
| `/api/sheet-store` | `POST` | `authenticateSecretRoute` *(fail-closed)* | Proxied Apps Script JSON (`{ ok, ... }`); **strips secret keys on `list*`/`loadProgress`, passes through `revealSecret`/`revealSecretsBatch`** *(FLAGGED)* | `{ ok: false, error, busy? }` |
| `/api/explorer` | `GET` | `middleware.ts` fail-closed *(no handler check)* | Coverage: `{ ok, action, chainKey, chainId, coveredByKey, coverageMode, coverageNote, supportedChains[] }` · Query: `{ ok, action, chainKey, chainId, source, coveredByKey, coverageMode, coverageNote, result[] }` | `{ ok: false, errorCode, message }` |
| `/api/alerts` | `GET`, `POST`, `DELETE` | `authenticateSecretRoute` *(fail-closed)* | `GET`: `{ rules[], history[] }` · `POST`: `{ ok: true, rule? \| checkedCount?, triggeredCount?, alerts? }` · `DELETE`: `{ ok: true }` | `{ error }` / empty arrays |
| `/api/cron/alerts` | `GET`, `POST` | `authenticateSecretRoute` *(fail-closed)* | Digest (`?digest=1`): `{ ok: true, digest: { source, messageText } }` · Check: `{ ok: true, checkedCount, triggeredCount, alerts[] }` | `{ ok: false, error }` |
| `/api/ai` | `POST` | `middleware.ts` fail-closed + `redactAiPayload` | `{ ok: true, result: { explanationVi, summary }, addressMap }` | `{ ok: false, error }` |
| `/api/market` | `GET` | `middleware.ts` fail-closed | Shared market snapshot payload (`ok, source, stale, updatedAt, usedWeight1m, endpointWeights, coins[]`) | Same shape with `ok: false, stale: true, coins: [], error` |
| `/api/market/klines` | `GET` | `middleware.ts` fail-closed | `{ ok: true, symbol, interval, range, candles[] }` | `{ ok: false, candles: [] }` |
| `/api/market/macro` | `GET` | `middleware.ts` fail-closed | `{ updatedAt, disclaimer, apiTermsNote, series[] }` | Same shape (HTTP 200 fallback) |
| `/api/vanity/presets` | `GET`, `POST`, `PATCH`, `DELETE` | `authenticateSecretRoute` + `buildVanityPresetUserScope` | `GET`: `{ presets[] }` · `POST`: `{ ok: true, savedCount }` · `PATCH`/`DELETE`: `{ ok: true }` | `{ error }` / `{ presets: [] }` |
| `/api/vanity/runs` | `GET`, `POST`, `DELETE` | `authenticateSecretRoute` + `resolveVanityUserId` | `GET`: `{ runs[] }` · `POST`/`DELETE`: `{ ok: true }` | `{ error }` / `{ runs: [] }` |
| `/api/vanity/matches` | `GET`, `POST`, `DELETE` | `authenticateSecretRoute` + `resolveVanityUserId` | `GET`: `{ matches[] }` *(no `privateKey`)* · `POST`: `{ ok: true, savedCount, skippedCount }` · `DELETE`: `{ ok: true }` | `{ error }` / `{ matches: [] }` |
| `/api/vanity/plans` | `POST` | CSRF + `requirePlanRouteSession` *(delegates to `authenticateSecretRoute`)* + rate limit (60/m) | `{ ok: true, id, createdAt, expiresAt, patternCount, groupCount }` | `{ ok: false, error }` |
| `/api/vanity/plans/[id]` | `GET` | `requirePlanRouteSession` *(delegates to `authenticateSecretRoute`)* | `{ ok: true, plan }` | `{ ok: false, error }` |
| `/api/wordlist/progress` | `GET`, `POST` | `authenticateSecretRoute` + `resolveVanityUserId` | `GET`: `{ ok: true, shards[] }` · `POST`: `{ ok: true, saved }` | `{ ok: false, error \| shards: [] }` |
| `/api/recover/history` | `GET`, `POST`, `DELETE` | `authenticateSecretRoute` + `buildVanityPresetUserScope` + CSRF on write | `GET`: `{ runs[] }` *(source `'synced'`)` · `POST`: `{ ok: true, saved }` · `DELETE`: `{ ok: true }` | `{ error, offline? }` / `{ runs: [], offline: true }` |

## 9. External Services & RPC Chains

### External HTTP Services (Verified Hosts)
- **Market Data**: Binance (`api.binance.com`, `data-api.binance.vision`), CoinGecko (`api.coingecko.com`, optional `COINGECKO_API_KEY`).
- **Macro Data**: Federal Reserve FRED (`api.stlouisfed.org`, `fred.stlouisfed.org`, `FRED_API_KEY`).
- **Block Explorers / Indexing APIs**: Etherscan V2 (`api.etherscan.io`, `ETHERSCAN_API_KEY`), plus chain explorer hosts referenced for links/fallbacks (`api.arbiscan.io`, `api.basescan.org`, `api.bscscan.com`, `api-optimistic.etherscan.io`, `api.polygonscan.com`, `api.snowtrace.io`, `api.blockcypher.com`, `blockstream.info`, `blockchair.com`, `lineascan.build`, `etherscan.io`, `bscscan.com`, `polygonscan.com`, `arbiscan.io`, `basescan.org`, `optimistic.etherscan.io`, `snowtrace.io`, `mempool.space`, `litecoinspace.org`, `dogechain.info`, `solscan.io`, `nearblocks.io`, `explorer.aptoslabs.com`, `suiscan.xyz`, `tonviewer.com`, `stellar.expert`, `tronscan.org`, `www.mintscan.io`, `xrpscan.com`).
- **AI**: Google Gemini via `@google/genai` (`GEMINI_API_KEY`, `GEMINI_MODEL`, default `gemini-3.5-flash`).
- **Google Sheets**: Deployed Apps Script Web App (`SHEETS_WEBAPP_URL`, `SHEETS_TOKEN`) via `POST /api/sheet-store`.
- **Database**: MongoDB (`MONGODB_URI`, `MONGODB_DB`).
- **Additional EVM Public RPC Fallbacks Referenced in Code**: `cloudflare-eth.com`, `endpoints.omniatech.io`, `eth.llamarpc.com`, `eth.merkle.io`, `polygon-rpc.com`, `rpc.ankr.com`, `rpc.flashbots.net`, `solana.drpc.org`, `solana-rpc.publicnode.com`, `tron-rpc.publicnode.com`.

### Seeded RPC Chains (`lib/chains/registry-data.ts` — 20 Chains)

| Chain ID | Family | Numeric ID | Symbol | Default RPC / API Endpoint | Explorer Base | Capabilities (feed / history / lookup) |
| --- | --- | ---: | --- | --- | --- | --- |
| `ethereum` | `evm` | `1` | `ETH` | `https://ethereum-rpc.publicnode.com` | `etherscan.io` | true / true / true |
| `bnb` | `evm` | `56` | `BNB` | `https://bsc-rpc.publicnode.com` | `bscscan.com` | true / false / true |
| `polygon` | `evm` | `137` | `POL` | `https://polygon-bor-rpc.publicnode.com` | `polygonscan.com` | true / true / true |
| `arbitrum` | `evm` | `42161` | `ETH` | `https://arbitrum-one-rpc.publicnode.com` | `arbiscan.io` | true / true / true |
| `base` | `evm` | `8453` | `ETH` | `https://base-rpc.publicnode.com` | `basescan.org` | true / false / true |
| `optimism` | `evm` | `10` | `ETH` | `https://optimism-rpc.publicnode.com` | `optimistic.etherscan.io` | true / true / true |
| `avalanche` | `evm` | `43114` | `AVAX` | `https://avalanche-c-chain-rpc.publicnode.com` | `snowtrace.io` | true / true / true |
| `bitcoin` | `bitcoin` | `0` | `BTC` | `https://mempool.space/api` | `mempool.space` | true / true / true |
| `litecoin` | `bitcoin` | `2` | `LTC` | `https://litecoinspace.org/api` | `litecoinspace.org` | false / false / false |
| `dogecoin` | `bitcoin` | `3` | `DOGE` | `https://dogechain.info/api/v1` | `dogechain.info` | false / false / false |
| `bitcoincash` | `bitcoin` | `145` | `BCH` | `https://api.haskoin.com/bch` | `blockchair.com/bitcoin-cash` | false / false / false |
| `solana` | `solana` | `501` | `SOL` | `https://api.mainnet-beta.solana.com` | `solscan.io` | false / false / false |
| `near` | `ed25519` | `397` | `NEAR` | `https://rpc.mainnet.near.org` | `nearblocks.io` | false / false / false |
| `aptos` | `ed25519` | `637` | `APT` | `https://fullnode.mainnet.aptoslabs.com` | `explorer.aptoslabs.com` | false / false / false |
| `sui` | `ed25519` | `784` | `SUI` | `https://fullnode.mainnet.sui.io` | `suiscan.xyz` | false / false / false |
| `ton` | `ed25519` | `607` | `TON` | `https://toncenter.com/api/v2` | `tonviewer.com` | false / false / false |
| `stellar` | `ed25519` | `148` | `XLM` | `https://horizon.stellar.org` | `stellar.expert/explorer/public` | false / false / false |
| `tron` | `tron` | `195` | `TRX` | `https://api.trongrid.io` | `tronscan.org` | false / false / false |
| `cosmos` | `cosmos` | `118` | `ATOM` | `https://rest.cosmos.directory/cosmoshub` | `www.mintscan.io/cosmos` | false / false / false |
| `xrp` | `xrp` | `144` | `XRP` | `https://s1.ripple.com:51234` | `xrpscan.com` | false / false / false |

## 10. Storage Layers

### MongoDB
Primary server persistence for the 21 collections documented in Section 7. `app/api/addresses/*` protects `wallet_addresses` via `writeWalletAddressRecord()` and tombstones via `deleted_wallet_ids`.

### Google Sheets (`POST /api/sheet-store` / `lib/sheets/client.ts`)
Optional Apps Script backend (chunk size `200`, timeout `30s`, max busy retries `2`). All 16 supported `SheetStoreAction` values:
`ping`, `upsertWallets`, `upsertRuns`, `listRuns`, `listByRun`, `listIndex`, `list`, `revealSecret`, `revealSecretsBatch`, `listForCheck`, `updateBalances`, `setPrices`, `deleteWallets`, `rollup`, `saveProgress`, `loadProgress`.
Client routing (`lib/storage-backend/*`) switches between MongoDB, Sheet, or Both per source (`ledgerly.storage_config.v1`).

### Browser `localStorage`, `IndexedDB`, and `sessionStorage`
- **Core / Vault / Settings**: `ledgerly.wallets.v1`, `ledgerly.address_book.v1`, `ledgerly.deleted_wallet_ids.v1`, `ledgerly.wallet_origins.v1`, `ledgerly.source_prefixes.v1`, `ledgerly.token_meta.v1`, `ledgerly.analytics.trait_groups.v1`, `ledgerly.eip8117_compressed.v1`, `ledgerly.storage_config.v1`, `ledgerly.storage_banner_dismissed.v1`, `ledgerly.initial_upload_done.v1`, `ledgerly.last_sync_at`, `ledgerly.last_backup_at`, `ledgerly.allow_link_autostart`, `ledgerly.autostart_delay_seconds`, `ledgerly.rolling_buffer_cap.v1`, `ledgerly.rolling_buffer_warn_seen.v1`, `ledgerly.save_results_to_sheet`, `ledgerly_wallets_ownership_tab_v1`, `ledgerly.background_tasks.v1`.
- **Named Lists**: `ledgerly_named_lists_v1`, `ledgerly_named_list_members_v1`, `ledgerly_named_list_member_records_v1`.
- **Markets**: `ledgerly_market_alerts_v1`, `ledgerly_market_alert_history_v1`, `ledgerly_market_watchlist_v1`.
- **Vanity**: `ledgerly.vanity_auto_save`, `ledgerly.vanity_odds_display.v1`, `ledgerly.vanity.draft.v2`, `ledgerly.vanity.presets.v1`, `ledgerly.vanity.history.v1`, `ledgerly.vanity.inprogress.v1`, `ledgerly.vanity.deleted_runs.v1`, `ledgerly.vanity.measured_speed.v1`, `ledgerly.vanity.mongoImported.v1`, `ledgerly.vanity.working_patterns.v1`, `ledgerly.vanity.base58_state.v1`, `ledgerly.vanity.planDefaultKinds.v1`, `ledgerly.vanity.planDefaultSettings.v1`, `ledgerly.vanity.autostart.claims.local.v1`, `ledgerly.vanity.autostart.consumed.session.v1`.
- **Wordlist**: `ledgerly.wordlist_auto_save`, `ledgerly.wordlist.config.v1`, `ledgerly.wordlist.ordering_mode.v1`, `ledgerly.wordlist.runs.v1`, `ledgerly.wordlist.shard.progress.v2`, `ledgerly.wordlist.log_effects.v1`, `ledgerly.wordlist.log_show_history.v1`, `ledgerly.wordlist.show_seeds.v1`.
- **Partial Key Recovery (`lib/partial-key-recovery/history-storage.ts`)**: `ledgerly:partial-key-recovery:history:v1`, `ledgerly:partial-key-recovery:save-templates:v1`, `ledgerly:partial-key-recovery:templates:v1` *(opt-in, default OFF, never synced to server)*.
- **Legacy Non-`ledgerly` Keys**: `vault_explorer_settings`, `vault_exposure_ledger_v1`, `web3_vault_balance_dust_usd_v1`, `web3_vault_balance_fresh_hours_v1`.
- **IndexedDB Databases**: `ledgerly-background-tasks` (`lib/tasks/task-manager-storage.ts`), `ledgerly_vanity_drafts` (`lib/vanity-draft-store.ts`).
- **Volatile RAM Caches / In-Memory State**: In-memory Wallets table secret map (cleared on lock/reload), explorer 60s cache (`lib/explorer-proxy.ts`), market snapshot cache (`lib/market-proxy.ts`), batch balance check job map (`lib/addresses/check-batch-job.ts`), Sheet in-flight read deduplicator (`lib/sheets/in-flight-dedup.ts`), OTT fallback memory map (`lib/auth/session.ts`).
- **Other Identifiers (not `localStorage` keys)**: Cookies `ledgerly_session` / `ledgerly_user`; DOM event `ledgerly-storage-routing-change`; default vault key constant `ledgerly-unlocked-vault-key` (`store/wallets.ts:29`).

## 11. Environment Variable Names (Names Only — Never Values)

**23** names referenced across repo:
- **App/Auth/Hosting (8)**: `APP_URL`, `DISABLE_HMR`, `LOGIN_LINK_SECRET`, `NEXT_BUILD_DIR`, `NEXT_OUTPUT_STANDALONE`, `NODE_ENV`, `PREVIEW_ORIGIN`, `SITE_PASSCODE`.
- **Build Metadata (5)**: `NEXT_PUBLIC_APP_VERSION`, `NEXT_PUBLIC_BUILD_ID`, `NEXT_PUBLIC_BUILD_TIME`, `NEXT_PUBLIC_GIT_SHA`, `VERCEL_GIT_COMMIT_SHA`.
- **Databases & Storage (4)**: `MONGODB_DB`, `MONGODB_URI`, `SHEETS_TOKEN`, `SHEETS_WEBAPP_URL`.
- **External APIs (5)**: `COINGECKO_API_KEY`, `ETHERSCAN_API_KEY`, `FRED_API_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`.
- **Offline Script Only (1)**: `API_URL` (`scripts/test-balance-persist.ts:7`).

## 12. Known Gaps (Data & Services)

1. **Remaining route-level auth defense-in-depth**: Core auth (`authenticateSecretRoute`, `requirePlanRouteSession`, `resolveVanityPresetUserScope`, `/api/auth`, `/api/auth/session`, `/api/lists`, `/api/addresses/bulk-delete`, `/api/settings`, `/api/vanity/*`, `/api/wordlist/progress`, `/api/recover/history`) and `middleware.ts` now fail closed (`503` if `SITE_PASSCODE` unset, `401` if unauthenticated). `explorer`, `ai`, and `market*` still rely on `middleware.ts` rather than in-handler checks.
2. **Fail-open rate limiter**: `checkSecretRateLimit()` (`lib/auth/secret-auth.ts:41-43`) returns `true` on any MongoDB error.
3. **Plaintext secret storage & batch list return**: `wallet_secrets.secret` and Google Sheets store plaintext secrets (documented owner decision in `RULES.md §5`), and `POST /api/secrets/batch` + `POST /api/sheet-store` (`revealSecretsBatch`) return arrays of plaintext secrets.
4. **6 collections missing explicit indexes**: `app_settings`, `vanity_presets`, `vanity_runs`, `vanity_matches`, `wallet_secret_audit`, `wordlist_progress`.
5. **Inconsistent `userId` scoping**: `app/api/vanity/runs/route.ts`, `app/api/vanity/matches/route.ts`, and `app/api/wordlist/progress/route.ts` still use per-session `resolveVanityUserId` (fallback `'global'`) instead of stable `resolveVanityPresetUserScope`.
6. **Non-cascading bulk deletes**: `POST /api/addresses/bulk-delete` deletes `wallet_addresses` and `wallet_secrets` and writes `deleted_wallet_ids` tombstones, but does not delete orphaned `wallet_list_members` or `wallet_alert_rules`.
7. **Legacy `privateKey` field in vanity match types/helper**: `VanityMatchDocument.privateKey` (`lib/db/mongo.ts`) and `sanitizeVanityMatch` (`lib/vanity-db.ts`) remain even though `app/api/vanity/matches/route.ts` no longer stores or returns keys.
8. **Volatile server-side job/cache state**: `check-batch-job.ts` stores active balance-check jobs in process RAM (lost on serverless cold start/restart); `one_time_tokens` also keeps an in-memory fallback map when MongoDB is unavailable.
9. **Mixed/legacy browser storage**: Four non-`ledgerly` `localStorage` keys (`vault_explorer_settings`, `vault_exposure_ledger_v1`, `web3_vault_balance_dust_usd_v1`, `web3_vault_balance_fresh_hours_v1`) coexist with `ledgerly.*` and `ledgerly_*` naming conventions.
10. **Docs typo in Part 1**: Row `app/` in Section 2 table above states `34 route.ts` while Section 3 accurately lists all `33` `route.ts` files.
