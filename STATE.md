# Ledgerly — Project State

Last updated: `2026-12-22T07-16-22Z` (scan part 2 of 2: data and services, read-only).

## What Exists
- **App**: Ledgerly `v0.1.17` (`package.json`), Next.js 15 App Router, React 19, TypeScript 5.9, Tailwind CSS v4, Zustand, Zod, MongoDB (**21 collections**; 15 indexed, 6 unindexed), optional Google Sheets Apps Script proxy (16 actions).
- **Scale**: 48 files in `app/` (12 pages, **33** API `route.ts` endpoints, `layout.tsx`, `not-found.tsx`, `globals.css`), 260 files in `components/` (`layout`: 6, `markets`: 14, `ui`: 6, `vault`: 234), 314 files in `lib/` (16 subfolders), 9 files in `hooks/`, 3 files in `store/`, 4 files in `types/`, 107 files in `scripts/`, 55+ files in `report/`, 1 doc (`docs/SETUP.md`), 10 static assets in `public/`, 20 seeded blockchain RPC chains, 2 IndexedDB databases.
- **Environment variable names referenced in code** (23 total; values never read/printed): `API_URL` *(offline script only)*, `APP_URL`, `COINGECKO_API_KEY`, `DISABLE_HMR`, `ETHERSCAN_API_KEY`, `FRED_API_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `LOGIN_LINK_SECRET`, `MONGODB_DB`, `MONGODB_URI`, `NEXT_BUILD_DIR`, `NEXT_OUTPUT_STANDALONE`, `NEXT_PUBLIC_APP_VERSION`, `NEXT_PUBLIC_BUILD_ID`, `NEXT_PUBLIC_BUILD_TIME`, `NEXT_PUBLIC_GIT_SHA`, `NODE_ENV`, `PREVIEW_ORIGIN`, `SHEETS_TOKEN`, `SHEETS_WEBAPP_URL`, `SITE_PASSCODE`, `VERCEL_GIT_COMMIT_SHA`.
- **Docs**: `GLOBAL-RULES.md`, `RULES.md`, `README.md`, `docs/SETUP.md`, `ARCHITECTURE.md` (parts 1 & 2 complete), `STATE.md`.

## Done (Recent Verified State)
- Created `GLOBAL-RULES.md` (`2026-12-22T07-05-50Z`).
- Completed read-only structural scan part 1 of 2 (`2026-12-22T07-09-59Z`): created `ARCHITECTURE.md` and `STATE.md`.
- Completed read-only data/services scan part 2 of 2 (`2026-12-22T07-16-22Z`): appended 21 MongoDB collections, 33 API endpoints with secret-field list audit, 20 RPC chains, external services, storage keys, 23 env var names, and data/service gaps to `ARCHITECTURE.md`.
- Flagged secret-returning list endpoints: `POST /api/secrets/batch` (returns `{ ok, items: [{ walletId, type, secret, address?, createdAt }] }`, intentional per `RULES.md §5`) and `POST /api/sheet-store` (`revealSecretsBatch` passthrough, no response stripping). Also flagged soft `'site-owner'` auth fallback in `lib/auth/secret-auth.ts:72-88` and missing route-level auth checks on several routes.
- Prior feature work present on disk: Partial Key Recovery with auto-BSGS (`<=32`-bit), Pollard's Kangaroo, DLP Algorithm Lab, history & exact per-shard sequential resume, cross-device `userId` scoping in `/api/recover/history`, and Resume field-sync fixes (`v0.1.17`).

## Next
- Decide whether to harden `authenticateSecretRoute()` (`lib/auth/secret-auth.ts`) to fail closed (401/503) instead of falling back to `'site-owner'`, and add missing indexes for the 6 unindexed MongoDB collections.
- Create `ROADMAP.md` (required by `GLOBAL-RULES.md`, currently missing).
- Trigger/confirm a fresh `build` in a stable container window for `v0.1.17` (previous turn noted transient container filesystem timeout during `compile_applet`).
- Fix `RULES.md` violations listed below only when explicitly requested (e.g., `lib/named-lists.ts` importing `store/wallets.ts`, 3 routes still calling `resolveVanityUserId`, oversized API routes/components).

## Known Issues & Where Code Breaks `RULES.md`
`RULES.md` was **not** edited. Verified violations found during this read-only scan:

1. **`RULES.md §3` (File size caps — new/general files max 200 code lines)**:
   - **72** `.ts`/`.tsx` files exceed 200 code lines (non-blank, non-`//`-comment). Largest:
     - `store/wallets.ts` (678 code / 727 total — noted in `RULES.md §3`)
     - `components/vault/vault-list.tsx` (390 code / 417 total)
     - `components/vault/storage-management-panel.tsx` (354 code / 376 total)
     - `lib/vanity-draft-store.ts` (316 code / 344 total)
     - `components/vault/use-partial-key-recovery.ts` (308 code / 334 total)
     - `components/ui/portal-address-menu.tsx` (294 code / 314 total)
     - `components/vault/batches-cleanup-bar.tsx` (293 code / 315 total)
     - `lib/wallet-store-helpers.ts` (277 code / 293 total)
     - `lib/wallet-analytics-descriptive.ts` (276 code / 298 total)
     - `components/vault/vanity-panel.tsx` (273 code / 274 total)
     - Also `lib/dlp-lab/algorithms.ts` (242 code / 274 total) and `lib/partial-key-recovery/history-storage.ts` (225 code / 247 total).
2. **`RULES.md §3` (API routes under 100 code lines)**:
   - **2** API routes exceed 100 code lines:
     - `app/api/recover/history/route.ts` (180 code / 194 total)
     - `app/api/addresses/route.ts` (115 code / 121 total)
3. **`RULES.md §4` (Module boundaries — `lib/` must never import `store/`)**:
   - `lib/canonical-wallet-save.ts:2` — `import { useWalletStore } from '@/store/wallets'` (already documented in `RULES.md §4`).
   - `lib/named-lists.ts:13` — `import { useWalletStore } from '@/store/wallets'` (**undocumented** boundary violation).
4. **`RULES.md §6` (One canonical save function; no UI calls `addWallet` or `postRemote*` directly)**:
   - `components/vault/generated-phrase-derive-step.tsx:68` — direct `addWallet({`
   - `components/vault/recovery-result-card.tsx:97` — direct `addWallet({`
   - `components/vault/safe-wallet-complete.tsx:70` — direct `addWallet({`
   - `components/vault/wallet-form.tsx:104` — direct `addWallet({`
   - `components/vault/import-private-key-dialog.tsx:119` and `:130` — direct `addWallet({`
   - `components/vault/upload-secrets-dialog.tsx:65` — direct `postRemoteSecret({`
5. **`RULES.md §8` (No type casts, no `any`, no `@ts-ignore`)**:
   - `any`: **0** hits. `@ts-ignore` / `@ts-expect-error`: **0** hits.
   - `as` type casts: **65** hits across `app/`, `components/`, `lib/`, `store/`, `hooks/`, `types/` (examples: `components/markets/market-alerts-tab.tsx:138`, `components/vault/exposure-ledger-modal.tsx:38,93,97,106`, `components/vault/recovery-options-bar.tsx:58,136`, `components/vault/vanity-link-bar.tsx:51,52`, `lib/markets-storage.ts:59`).
6. **`RULES.md §5` (Legacy secret-typed vanity helper & local partial templates)**:
   - `lib/db/mongo.ts:41` (`VanityMatchDocument`) and `lib/vanity-db.ts:164-180` (`sanitizeVanityMatch`) still declare/accept `privateKey`, even though `app/api/vanity/matches/route.ts` now routes writes through `upsertVanityMatchMetaBatch` (`lib/vanity-matches-bulk.ts:63` sets `privateKey: ''`) and projects out `privateKey` on reads.
   - `lib/partial-key-recovery/history-storage.ts` supports opt-in local browser storage of partial key templates (`PKR_TEMPLATES_KEY`, default OFF), which is intentionally local-only and never sent to the server, though `RULES.md §5` states "no local copy" for full keys.
7. **Build/tooling & other gaps**:
   - `next.config.ts:35-40` sets `eslint.ignoreDuringBuilds: true` and `typescript.ignoreBuildErrors: true` (relying on explicit `package.json` `build`/`typecheck`/`lint` scripts).
   - `store/wallets.ts:185` — `lockVault: (): void => { set({ isUnlocked: true }) }` (no-op; also noted in `README.md`).
   - `app/api/wordlist/progress/route.ts`, `app/api/vanity/runs/route.ts`, and `app/api/vanity/matches/route.ts` still call `resolveVanityUserId` (per-session cookie token) instead of stable `resolveVanityPresetUserScope`.
   - `ROADMAP.md` does not exist yet at the repository root.
   - `/app/applet` is not initialized as a git repository (`git diff --stat` exits `129`), preventing git-diff evidence and per-task commits required by `RULES.md §9`.
   - `console.log`/`warn`/`error`/`info` check in `app/`, `components/`, `lib/`, `store/`, `hooks/`: **0** hits.
   - Direct `wallet_addresses` collection access check: only `lib/db/mongo.ts:154` creates the guarded collection wrapped by `lib/db/wallet-addresses-write-guard.ts`.
