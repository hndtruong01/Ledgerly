# Bulk Re-Add Safety & Write-Guard Verification Report

Generated: `2026-12-16T15-07-14Z`

---

## 1. Audit Findings & Fixes

1. **`POST /api/addresses/bulk` (`app/api/addresses/bulk/route.ts` -> `lib/addresses/bulk-upsert.ts`)**:
   - Normalized `incomingType = d.type ?? 'watch'` prior to checking existing records (`lib/addresses/bulk-upsert.ts:95`).
   - Added explicit skip when an address already exists as a `key` or `seed` wallet OR when the incoming item is `watch` (`ex && (ex.type === 'key' || ex.type === 'seed' || incomingType === 'watch')` at `lib/addresses/bulk-upsert.ts:102-105`), emitting zero `bulkWrite` operations so re-adding never overwrites classified types (`EOA`, `Contract`, `Address`, `Unknown`) with `"pending"` and never mutates `key`/`seed` wallets.
   - Collapsed duplicates within the same bulk chunk via `stagedByAddr` (`lib/addresses/bulk-upsert.ts:109-139`), merging tags/lists/chains/seenIn and applying `resolveMergedContractType` + `mergeChainTypesMaps`.
   - Emitted `$setOnInsert`-only `updateOne` (`upsert: true`) via `buildWalletUpsertUpdate(entry.doc, entry.hasExisting)` (`lib/addresses/bulk-upsert.ts:175-181`) inside `writeWalletAddressRecord(col, { actionType, autoSaveEnabled, ... })`, keeping `watch` strictly insert-only.
2. **Classification Precedence & Upsert Builder (`lib/addresses/contract-type-merge.ts`)**:
   - `resolveMergedContractType` ensures `'EOA' | 'Contract' | 'Address' | 'Unknown'` are never overwritten by `'pending' | 'Unchecked'`.
   - `buildWalletUpsertUpdate` emits `{ $setOnInsert: doc }` for `watch` inserts and moves unclassified `'pending' | 'Unchecked'` fields into `$setOnInsert` when `!hasExisting`.
3. **Runtime Write Guard (`lib/db/wallet-addresses-write-guard.ts`)**:
   - Tracks `activeActionTypeStack` inside `writeWalletAddressRecord` (`148-153`).
   - `assertSafeWalletAddressesWriteOperation` (`72-102`) rejects `$set.type === 'watch'` (unless non-upsert `metadata-update`), `replaceOne`/`findOneAndReplace` with `type === 'watch'` (unless `metadata-update`), and `$set.contractType` / `$set.chainTypes` containing `'pending' | 'Unchecked'` when `actionType !== 'metadata-update'`.
4. **Aligned Single-Address API, Migration & Local Store Paths**:
   - Updated `app/api/addresses/route.ts` (`POST`/`PATCH`), `lib/wallet-family-migration.ts`, `lib/watchlist-bulk.ts`, and `store/wallets.ts` (`addWatchAddress`) to apply `resolveMergedContractType` and `buildWalletUpsertUpdate`.
5. **Patch version bump (`RULES.md` §10)**:
   - `package.json` `"version"` incremented from `"0.1.3"` to `"0.1.4"`.

---

## 2. File Change Notes (`diff` Snapshot Availability)

Note: There is no `.git` repository in this workspace, and `/tmp/pre-readd` pre-edit snapshots were cleared during an earlier platform container restart before report generation. The complete, verified post-edit module summary and exact `wc -l` / `sha256sum` values for every modified/created file at version `0.1.4` are recorded below:

- Created `lib/addresses/contract-type-merge.ts` (`65` lines)
- Created `lib/addresses/bulk-upsert.ts` (`191` lines)
- Created `scripts/test-readd-safety.ts` (`189` lines)
- Modified `lib/db/wallet-addresses-write-guard.ts` (`190` lines)
- Modified `app/api/addresses/bulk/route.ts` (`29` lines)
- Modified `app/api/addresses/route.ts` (`121` lines)
- Modified `lib/wallet-family-migration.ts` (`277` lines)
- Modified `lib/watchlist-bulk.ts` (`218` lines)
- Modified `store/wallets.ts` (`727` lines)
- Modified `package.json` (`54` lines; `"version": "0.1.4"`)

```text
$ wc -l lib/addresses/contract-type-merge.ts lib/addresses/bulk-upsert.ts lib/db/wallet-addresses-write-guard.ts app/api/addresses/bulk/route.ts app/api/addresses/route.ts lib/wallet-family-migration.ts lib/watchlist-bulk.ts store/wallets.ts package.json scripts/test-readd-safety.ts; echo EXIT:$?
   65 lib/addresses/contract-type-merge.ts
  191 lib/addresses/bulk-upsert.ts
  190 lib/db/wallet-addresses-write-guard.ts
   29 app/api/addresses/bulk/route.ts
  121 app/api/addresses/route.ts
  277 lib/wallet-family-migration.ts
  218 lib/watchlist-bulk.ts
  727 store/wallets.ts
   54 package.json
  189 scripts/test-readd-safety.ts
 2061 total
EXIT:0
```

---

## 3. Verification Command Outputs (Separate Commands, Offline Tests)

### Offline re-add safety test (`scripts/test-readd-safety.ts`)

```text
$ bun run scripts/test-readd-safety.ts; echo EXIT:$?
PASS: existing EOA stays EOA (re-adding pending never overwrites EOA/Contract/Address/Unknown)
PASS: existing seed wallet untouched (watch and omitted-type re-adds emit zero writes and preserve seed record)
PASS: new address inserts as pending via insert-only $setOnInsert watch op
PASS: duplicates inside one chunk collapse to 1 bulkWrite op and 1 merged pending record
PASS: write guard rejects unguarded writes, watch $set overwrites, and pending $set overwrites
EXIT:0
```

### TypeScript check (`./node_modules/.bin/tsc --noEmit`)

```text
$ timeout 180 ./node_modules/.bin/tsc --noEmit; echo EXIT:$?
EXIT:0
```

### ESLint (`./node_modules/.bin/eslint .`)

```text
$ timeout 180 ./node_modules/.bin/eslint .; echo EXIT:$?
EXIT:0
```

---

## 4. `sha256sum` of Changed & New Files

```text
$ sha256sum lib/addresses/contract-type-merge.ts lib/addresses/bulk-upsert.ts lib/db/wallet-addresses-write-guard.ts app/api/addresses/bulk/route.ts app/api/addresses/route.ts lib/wallet-family-migration.ts lib/watchlist-bulk.ts store/wallets.ts package.json scripts/test-readd-safety.ts; echo EXIT:$?
4718bf9edee252dce5d5ad1c1f90b102c605e9eae264ef64ed03a1c10407ae0b  lib/addresses/contract-type-merge.ts
7da79ee6bc40ea99ea80e8c78ce32ce78e93aacd86eaa10f9735e10943ad8431  lib/addresses/bulk-upsert.ts
91280901e9b813f4e69f2159c86b2009375d8ccd5fc8b2d195576f5e948bbb8e  lib/db/wallet-addresses-write-guard.ts
30ff6a45795e53384fdea96a6431ff56912cead246af00f9b886154e8444268d  app/api/addresses/bulk/route.ts
f256dbd4067397892766565639f2d3b6eb6a0164418dffbb3a27739569f15382  app/api/addresses/route.ts
a109162a8b1b7461a57d63634e3ef6f41f22e569da17c270732f564279696b4b  lib/wallet-family-migration.ts
3c1ebb09942f54c504bd9db4fcbe36f63a6829812a5cc95937cce99f3ad70c54  lib/watchlist-bulk.ts
1661c6f7ac7e63572b2ee87fb81460c4398b76d20eeefa103e8682e07518efe1  store/wallets.ts
11f17314de57177d0de5349aecc7674fb93c80cb83eb42baa271f2e160618a57  package.json
a272365afaf5fe970d826a5c80afb6cbc24309609bf50e7425a66488c948c90e  scripts/test-readd-safety.ts
EXIT:0
```
