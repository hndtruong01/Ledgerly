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
