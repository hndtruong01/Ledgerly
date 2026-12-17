# Re-Add Safety Evidence & Watch Merge Fix Report

Generated: `2026-12-17T12-42-51Z` (Version: `0.1.6`)

---

## 1. Literal Source Inspection (`cat -n` / line-numbered)

### `lib/addresses/bulk-upsert.ts` (lines 85–195)

```ts
$ cat -n lib/addresses/bulk-upsert.ts | sed -n 85,195p; echo EXIT:$?
    85	    const parsed = createAddressSchema.safeParse(rawItem)
    86	    if (!parsed.success) {
    87	      failures.push({
    88	        ...(typeof rawItem.address === 'string' ? { address: rawItem.address } : {}),
    89	        error: parsed.error.issues[0]?.message ?? 'Invalid address item',
    90	      })
    91	      continue
    92	    }
    93	    const d = parsed.data
    94	    const addrLower = d.address.trim().toLowerCase()
    95	    const incomingType = d.type ?? 'watch'
    96	    const ex = byAddressLower.get(addrLower)
    97	
    98	    if (isDeletedOrNonMongoTarget(deletedSets, { id: d.id, address: addrLower })) {
    99	      succeededCount += 1
   100	      continue
   101	    }
   102	    if (ex && (ex.type === 'key' || ex.type === 'seed')) {
   103	      succeededCount += 1
   104	      continue
   105	    }
   106	
   107	    const chain = migrateWalletChainSlug({ chain: d.chain, chainFamily: d.chainFamily, address: d.address })
   108	    const family = inferChainFamily({ chain, chainFamily: d.chainFamily, address: d.address })
   109	    const staged = stagedByAddr.get(addrLower)
   110	    if (staged) {
   111	      const prev = staged.doc
   112	      const mergedNote = mergeNotes(prev.note, d.note)
   113	      const mergedType = d.type && d.type !== 'watch' ? d.type : prev.type ?? 'watch'
   114	      const mergedContractType = resolveMergedContractType(prev.contractType, d.contractType)
   115	      stagedByAddr.set(addrLower, {
   116	        hasExisting: staged.hasExisting,
   117	        doc: {
   118	          ...prev,
   119	          ...(d.batchId ? { batchId: prev.batchId ?? d.batchId } : {}),
   120	          ...(d.runId ? { runId: prev.runId ?? d.runId } : {}),
   121	          chains: mergeChainsList(prev.chains, d.chains, chain),
   122	          type: mergedType,
   123	          ...(d.wordCount ?? prev.wordCount ? { wordCount: d.wordCount ?? prev.wordCount } : {}),
   124	          tracked: prev.tracked || d.tracked,
   125	          trackedAt: prev.trackedAt ?? d.trackedAt ?? null,
   126	          updatedAt: nowIso,
   127	          tags: mergeAddressTags(prev.tags, d.tags),
   128	          listIds: mergeAddressListIds(prev.listIds, d.listIds),
   129	          ...(mergedNote ? { note: mergedNote } : {}),
   130	          ...(mergedContractType ? { contractType: mergedContractType } : {}),
   131	          chainTypes: mergeChainTypesMaps(prev.chainTypes, d.chainTypes, prev.contractType, prev.chain, d.contractType, chain),
   132	          seenIn: mergeSeenInEntries(prev.seenIn, d.seenIn),
   133	          ...(d.isInternalBatch !== undefined ? { isInternalBatch: d.isInternalBatch } : {}),
   134	          ...(d.isVaultRecovery !== undefined ? { isVaultRecovery: d.isVaultRecovery } : {}),
   135	        },
   136	      })
   137	      succeededCount += 1
   138	      continue
   139	    }
   140	
   141	    const resolvedContractType = resolveMergedContractType(ex?.contractType, d.contractType)
   142	    const mergedNote = mergeNotes(ex?.note, d.note)
   143	    const doc: WalletAddressDocument = {
   144	      id: ex?.id ?? d.id ?? createWalletEntityId('wal'),
   145	      userId,
   146	      family,
   147	      chainFamily: family,
   148	      ...(d.batchId || ex?.batchId ? { batchId: d.batchId ?? ex?.batchId } : {}),
   149	      ...(d.runId || ex?.runId ? { runId: d.runId ?? ex?.runId } : {}),
   150	      label: ex && incomingType === 'watch' ? ex.label : d.label.trim(),
   151	      chain,
   152	      chains: mergeChainsList(ex?.chains, d.chains, chain),
   153	      address: d.address.trim(),
   154	      addressLower: addrLower,
   155	      type: incomingType !== 'watch' ? incomingType : ex?.type ?? 'watch',
   156	      ...(d.wordCount ?? ex?.wordCount ? { wordCount: d.wordCount ?? ex?.wordCount } : {}),
   157	      tracked: d.tracked ?? ex?.tracked ?? false,
   158	      trackedAt: d.trackedAt !== undefined ? d.trackedAt : ex?.trackedAt ?? null,
   159	      createdAt: ex?.createdAt ?? nowIso,
   160	      updatedAt: nowIso,
   161	      tags: mergeAddressTags(ex?.tags, d.tags),
   162	      listIds: mergeAddressListIds(ex?.listIds, d.listIds),
   163	      ...(mergedNote ? { note: mergedNote } : {}),
   164	      ...(resolvedContractType ? { contractType: resolvedContractType } : {}),
   165	      chainTypes: mergeChainTypesMaps(ex?.chainTypes, d.chainTypes, ex?.contractType, ex?.chain, d.contractType, chain),
   166	      seenIn: mergeSeenInEntries(ex?.seenIn, d.seenIn),
   167	      ...(ex?.balance ? { balance: ex.balance } : {}),
   168	      ...(ex?.balances ? { balances: ex.balances } : {}),
   169	      ...(d.isInternalBatch !== undefined ? { isInternalBatch: d.isInternalBatch } : {}),
   170	      ...(d.isVaultRecovery !== undefined ? { isVaultRecovery: d.isVaultRecovery } : {}),
   171	    }
   172	    stagedByAddr.set(addrLower, { doc, hasExisting: Boolean(ex) })
   173	    succeededCount += 1
   174	  }
   175	
   176	  const ops: AnyBulkWriteOperation<WalletAddressDocument>[] = Array.from(stagedByAddr.values()).map((entry) => {
   177	    const isExistingWatch = entry.hasExisting && (entry.doc.type ?? 'watch') === 'watch'
   178	    return {
   179	      updateOne: {
   180	        filter: isExistingWatch ? { addressLower: entry.doc.addressLower, type: 'watch' } : { addressLower: entry.doc.addressLower },
   181	        update: buildWalletUpsertUpdate(entry.doc, entry.hasExisting),
   182	        upsert: !isExistingWatch,
   183	      },
   184	    }
   185	  })
   186	
   187	  if (ops.length > 0) {
   188	    await writeWalletAddressRecord(col, {
   189	      actionType,
   190	      autoSaveEnabled,
   191	      execute: (c) => c.bulkWrite(ops, { ordered: false }),
   192	    })
   193	  }
   194	  return NextResponse.json({ ok: failures.length === 0, succeededCount, failedCount: failures.length, failures })
   195	}
EXIT:0
```

### `lib/addresses/contract-type-merge.ts`

```ts
$ cat -n lib/addresses/contract-type-merge.ts; echo EXIT:$?
     1	// lib/addresses/contract-type-merge.ts — Safe classification precedence and watch-safe upsert helpers
     2	import type { WalletAddressDocument } from '@/lib/db/mongo'
     3	import type { StoredContractType } from '@/types/wallet'
     4	
     5	export type ClassifiedContractType = 'EOA' | 'Contract' | 'Address' | 'Unknown'
     6	
     7	export const isClassifiedContractType = (
     8	  value: StoredContractType | null | undefined,
     9	): value is ClassifiedContractType =>
    10	  value === 'EOA' || value === 'Contract' || value === 'Address' || value === 'Unknown'
    11	
    12	export const isUncheckedContractType = (value: unknown): value is 'pending' | 'Unchecked' =>
    13	  value === 'pending' || value === 'Unchecked'
    14	
    15	export const resolveMergedContractType = (
    16	  existing?: StoredContractType | null,
    17	  incoming?: StoredContractType | null,
    18	): StoredContractType | undefined => {
    19	  if (isClassifiedContractType(incoming)) return incoming
    20	  if (isClassifiedContractType(existing)) return existing
    21	  return incoming ?? existing ?? undefined
    22	}
    23	
    24	export interface WalletUpsertUpdate {
    25	  $set?: Partial<WalletAddressDocument>
    26	  $setOnInsert?: Partial<WalletAddressDocument>
    27	}
    28	
    29	export const buildWalletUpsertUpdate = (
    30	  doc: WalletAddressDocument,
    31	  hasExisting: boolean,
    32	): WalletUpsertUpdate => {
    33	  if ((doc.type ?? 'watch') === 'watch') {
    34	    if (!hasExisting) return { $setOnInsert: doc }
    35	    const classifiedChainTypes = doc.chainTypes
    36	      ? Object.entries(doc.chainTypes).filter(([, v]) => isClassifiedContractType(v))
    37	      : []
    38	    const watchSet: Partial<WalletAddressDocument> = {
    39	      chains: doc.chains,
    40	      tags: doc.tags,
    41	      listIds: doc.listIds,
    42	      seenIn: doc.seenIn,
    43	      updatedAt: doc.updatedAt,
    44	      ...(doc.tracked ? { tracked: true, ...(doc.trackedAt ? { trackedAt: doc.trackedAt } : {}) } : {}),
    45	      ...(doc.note ? { note: doc.note } : {}),
    46	      ...(isClassifiedContractType(doc.contractType) ? { contractType: doc.contractType } : {}),
    47	      ...(classifiedChainTypes.length > 0 ? { chainTypes: Object.fromEntries(classifiedChainTypes) } : {}),
    48	    }
    49	    return { $set: watchSet }
    50	  }
    51	  const setFields: Partial<WalletAddressDocument> = { ...doc }
    52	  const setOnInsertFields: Partial<WalletAddressDocument> = {}
    53	  if (!hasExisting) {
    54	    setOnInsertFields.createdAt = doc.createdAt
    55	    delete setFields.createdAt
    56	  }
    57	  if (isUncheckedContractType(setFields.contractType)) {
    58	    if (!hasExisting) setOnInsertFields.contractType = setFields.contractType
    59	    delete setFields.contractType
    60	  }
    61	  if (setFields.chainTypes) {
    62	    const classifiedEntries: Array<[string, StoredContractType]> = []
    63	    const uncheckedEntries: Array<[string, StoredContractType]> = []
    64	    for (const [k, v] of Object.entries(setFields.chainTypes)) {
    65	      if (isUncheckedContractType(v)) uncheckedEntries.push([k, v])
    66	      else classifiedEntries.push([k, v])
    67	    }
    68	    if (uncheckedEntries.length > 0) {
    69	      if (classifiedEntries.length > 0) setFields.chainTypes = Object.fromEntries(classifiedEntries)
    70	      else delete setFields.chainTypes
    71	      if (!hasExisting && classifiedEntries.length === 0) {
    72	        setOnInsertFields.chainTypes = Object.fromEntries(uncheckedEntries)
    73	      }
    74	    }
    75	  }
    76	  return {
    77	    $set: setFields,
    78	    ...(Object.keys(setOnInsertFields).length > 0 ? { $setOnInsert: setOnInsertFields } : {}),
    79	  }
    80	}
EXIT:0
```

### `assertSafeWalletAddressesWriteOperation` (`lib/db/wallet-addresses-write-guard.ts` lines 51–105)

```ts
$ cat -n lib/db/wallet-addresses-write-guard.ts | sed -n 51,105p; echo EXIT:$?
    51	const assertUpdatePayloadSafe = (
    52	  methodName: string,
    53	  update: unknown,
    54	  isUpsert: boolean,
    55	  actionType?: WalletWriteActionType,
    56	): void => {
    57	  if (!isPlainRecord(update)) return
    58	  const $set = isPlainRecord(update.$set) ? update.$set : undefined
    59	  if (!$set) return
    60	  if ($set.type === 'watch' && (actionType !== 'metadata-update' || isUpsert)) {
    61	    throw new Error(
    62	      `Runtime Guard Violation: wallet_addresses.${methodName}() cannot $set type "watch" (watch is insert-only; use $setOnInsert or skip existing).`,
    63	    )
    64	  }
    65	  if (actionType !== 'metadata-update' && hasUncheckedContractSet($set)) {
    66	    throw new Error(
    67	      `Runtime Guard Violation: wallet_addresses.${methodName}() cannot $set unclassified contractType ("pending"/"Unchecked"); use $setOnInsert for new rows.`,
    68	    )
    69	  }
    70	}
    71	
    72	export const assertSafeWalletAddressesWriteOperation = (
    73	  methodName: string,
    74	  args: readonly unknown[],
    75	  actionType: WalletWriteActionType | undefined = activeActionTypeStack[activeActionTypeStack.length - 1],
    76	): void => {
    77	  if (methodName === 'bulkWrite' && Array.isArray(args[0])) {
    78	    for (const op of args[0]) {
    79	      if (!isPlainRecord(op)) continue
    80	      if (isPlainRecord(op.updateOne)) {
    81	        assertUpdatePayloadSafe(methodName, op.updateOne.update, Boolean(op.updateOne.upsert), actionType)
    82	      } else if (isPlainRecord(op.updateMany)) {
    83	        assertUpdatePayloadSafe(methodName, op.updateMany.update, Boolean(op.updateMany.upsert), actionType)
    84	      } else if (isPlainRecord(op.replaceOne) && isPlainRecord(op.replaceOne.replacement)) {
    85	        if (op.replaceOne.replacement.type === 'watch' && actionType !== 'metadata-update') {
    86	          throw new Error('Runtime Guard Violation: wallet_addresses.bulkWrite() cannot replaceOne with type "watch".')
    87	        }
    88	      }
    89	    }
    90	    return
    91	  }
    92	  if (methodName === 'updateOne' || methodName === 'updateMany' || methodName === 'findOneAndUpdate') {
    93	    const opts = isPlainRecord(args[2]) ? args[2] : undefined
    94	    assertUpdatePayloadSafe(methodName, args[1], Boolean(opts?.upsert), actionType)
    95	    return
    96	  }
    97	  if ((methodName === 'replaceOne' || methodName === 'findOneAndReplace') && isPlainRecord(args[1])) {
    98	    if (args[1].type === 'watch' && actionType !== 'metadata-update') {
    99	      throw new Error(`Runtime Guard Violation: wallet_addresses.${methodName}() cannot replace with type "watch".`)
   100	    }
   101	  }
   102	}
   103	
   104	export const assertAuthorizedWalletAddressesWrite = (methodName: string): void => {
   105	  if (activeAuthorizedWriteDepth <= 0) {
EXIT:0
```

---

## 2. Answer: Existing `watch` Re-Add Behavior & Regression Fix

- **What `v0.1.4` did (and why tags/listIds/chains were dropped)**:
  In `v0.1.4`, `lib/addresses/bulk-upsert.ts:102` skipped `ex && (ex.type === 'key' || ex.type === 'seed' || incomingType === 'watch')` via a zero-write `continue`, and `lib/addresses/contract-type-merge.ts:33` returned `{ $setOnInsert: doc }` whenever `(doc.type ?? 'watch') === 'watch'`. Because `{ $setOnInsert }` only writes on insert, re-adding an existing `watch` address to another list dropped `tags`, `listIds`, `chains`, `note`, and `seenIn` instead of merging them.
- **Regression fix applied**:
  1. `lib/addresses/bulk-upsert.ts:102`: Restricted the zero-write early skip strictly to `ex && (ex.type === 'key' || ex.type === 'seed')`. Existing `watch` records proceed to merge `tags`, `listIds`, `chains`, `note`, `seenIn`, preserve `ex.label`, and run `resolveMergedContractType` / `mergeChainTypesMaps`, emitting `updateOne` with `filter: { addressLower, type: 'watch' }, upsert: false`.
  2. `lib/addresses/contract-type-merge.ts:33-50`: For `(doc.type ?? 'watch') === 'watch'`, `!hasExisting` still emits `{ $setOnInsert: doc }` (strict insert-only for new watches), while `hasExisting` emits `{ $set: watchSet }` containing ONLY `chains`, `tags`, `listIds`, `seenIn`, `updatedAt`, optional `tracked`/`trackedAt`/`note`, and strictly classified `contractType`/`chainTypes` entries (`isClassifiedContractType`), stripping `type` and `"pending"`/`"Unchecked"` so neither `type` nor existing classifications can be overwritten and the write guard never throws.

---

## 3. All `wallet_addresses` Write Callers & Guard Compatibility

```text
$ grep -rnE "getWalletAddressesCollection|writeWalletAddressRecord" app/ lib/ --exclude-dir=node_modules; echo EXIT:$?
app/api/addresses/bulk-delete/route.ts:4:import { getWalletAddressesCollection } from '@/lib/db/mongo'
app/api/addresses/bulk-delete/route.ts:33:      getWalletAddressesCollection(),
app/api/addresses/bulk/route.ts:6:import { getWalletAddressesCollection } from '@/lib/db/mongo'
app/api/addresses/bulk/route.ts:14:      getWalletAddressesCollection(),
app/api/addresses/route.ts:1:// app/api/addresses/route.ts — Public wallet address CRUD endpoint enforcing writeWalletAddressRecord and watch-only non-overwrite rules
app/api/addresses/route.ts:10:import { getWalletAddressesCollection, type WalletAddressDocument } from '@/lib/db/mongo'
app/api/addresses/route.ts:11:import { writeWalletAddressRecord, type WalletWriteActionType } from '@/lib/db/wallet-addresses-write-guard'
app/api/addresses/route.ts:22:    const col = await getWalletAddressesCollection()
app/api/addresses/route.ts:47:    const col = await getWalletAddressesCollection()
app/api/addresses/route.ts:67:    await writeWalletAddressRecord(col, { actionType, autoSaveEnabled: Boolean(autoSaveEnabled), execute: (c) => c.updateOne({ addressLower }, buildWalletUpsertUpdate(doc, Boolean(ex)), { upsert: true }) })
app/api/addresses/route.ts:83:    const col = await getWalletAddressesCollection()
app/api/addresses/route.ts:99:    await writeWalletAddressRecord(col, { actionType: 'metadata-update', execute: (c) => c.updateOne({ id: ex.id }, { $set: updated }, { upsert: false }) })
app/api/addresses/route.ts:113:    const col = await getWalletAddressesCollection()
app/api/secrets/status/route.ts:4:import { getWalletAddressesCollection } from '@/lib/db/mongo'
app/api/secrets/status/route.ts:14:      getWalletAddressesCollection(),
lib/db/wallet-addresses-write-guard.ts:107:      `Runtime Guard Violation: Direct wallet_addresses.${methodName}() call is forbidden. All writes must route through writeWalletAddressRecord().`
lib/db/wallet-addresses-write-guard.ts:140:export const writeWalletAddressRecord = async <TCol extends object, TResult>(
lib/db/alerts-db.ts:4:import { getMongoDb, getWalletAddressesCollection } from '@/lib/db/mongo'
lib/db/alerts-db.ts:85:  const addrCol = await getWalletAddressesCollection()
lib/db/mongo.ts:3:import { wrapWalletAddressesCollectionWithGuard, writeWalletAddressRecord } from '@/lib/db/wallet-addresses-write-guard'
lib/db/mongo.ts:121:      await writeWalletAddressRecord(col, {
lib/db/mongo.ts:134:export const getWalletAddressesCollection = async (): Promise<Collection<WalletAddressDocument>> => {
lib/db/lists-db.ts:3:import { getMongoDb, getWalletAddressesCollection } from '@/lib/db/mongo'
lib/db/lists-db.ts:4:import { writeWalletAddressRecord } from '@/lib/db/wallet-addresses-write-guard'
lib/db/lists-db.ts:112:  const walletCol = await getWalletAddressesCollection()
lib/db/lists-db.ts:113:  await writeWalletAddressRecord(walletCol, {
lib/db/alerts-digest.ts:4:import { getWalletAddressesCollection } from '@/lib/db/mongo'
lib/db/alerts-digest.ts:13:  const addrCol = await getWalletAddressesCollection()
lib/addresses/check-batch-job.ts:7:import { getAppSettingsCollection, getWalletAddressesCollection, type WalletAddressDocument } from '@/lib/db/mongo'
lib/addresses/check-batch-job.ts:8:import { writeWalletAddressRecord } from '@/lib/db/wallet-addresses-write-guard'
lib/addresses/check-batch-job.ts:150:  const col = await getWalletAddressesCollection()
lib/addresses/check-batch-job.ts:212:              await writeWalletAddressRecord(col, { actionType: 'metadata-update', execute: (c) => c.updateOne({ id: doc.id }, { $set: { balance: res.snapshot, balances: mergedBalances, updatedAt: formatVietnamIsoTimestamp() } }) })
lib/addresses/bulk-upsert.ts:15:import { writeWalletAddressRecord, type WalletWriteActionType } from '@/lib/db/wallet-addresses-write-guard'
lib/addresses/bulk-upsert.ts:188:    await writeWalletAddressRecord(col, {
EXIT:0
```

```text
$ grep -rnE "bulkWrite\(|updateOne\(|updateMany\(|replaceOne\(|findOneAndUpdate\(" app/api/addresses/ lib/addresses/ lib/db/; echo EXIT:$?
app/api/addresses/route.ts:67:    await writeWalletAddressRecord(col, { actionType, autoSaveEnabled: Boolean(autoSaveEnabled), execute: (c) => c.updateOne({ addressLower }, buildWalletUpsertUpdate(doc, Boolean(ex)), { upsert: true }) })
app/api/addresses/route.ts:99:    await writeWalletAddressRecord(col, { actionType: 'metadata-update', execute: (c) => c.updateOne({ id: ex.id }, { $set: updated }, { upsert: false }) })
lib/addresses/check-batch-job.ts:212:              await writeWalletAddressRecord(col, { actionType: 'metadata-update', execute: (c) => c.updateOne({ id: doc.id }, { $set: { balance: res.snapshot, balances: mergedBalances, updatedAt: formatVietnamIsoTimestamp() } }) })
lib/addresses/bulk-upsert.ts:191:      execute: (c) => c.bulkWrite(ops, { ordered: false }),
lib/db/wallet-addresses-write-guard.ts:86:          throw new Error('Runtime Guard Violation: wallet_addresses.bulkWrite() cannot replaceOne with type "watch".')
lib/db/alerts-db.ts:114:      await rulesCol.updateOne(
lib/db/mongo.ts:124:          c.updateOne(
lib/db/deleted-wallets.ts:86:    await col.bulkWrite(ops, { ordered: false }).catch(() => {})
lib/db/lists-db.ts:82:  await col.updateOne(
lib/db/lists-db.ts:117:        await c.updateMany({ addressLower }, { $set: { listIds, updatedAt: now } })
lib/db/lists-db.ts:163:    await membersCol.bulkWrite(
EXIT:0
```

- `lib/addresses/bulk-upsert.ts:188`: Wrapped in `writeWalletAddressRecord(col, { actionType, autoSaveEnabled, ... })`. Uses `buildWalletUpsertUpdate`, so new inserts use `$setOnInsert`, existing `watch` updates strip `type` and `pending`/`Unchecked`, and non-`watch` updates strip `pending`/`Unchecked`. Never throws in guard.
- `app/api/addresses/route.ts:67` (`POST`): Wrapped in `writeWalletAddressRecord`. Uses `buildWalletUpsertUpdate(doc, Boolean(ex))` with early skip on existing `key`/`seed`/`watch`, never throws in guard.
- `app/api/addresses/route.ts:99` (`PATCH`): Uses `actionType: 'metadata-update'` with `upsert: false` and merges `resolveMergedContractType` / `mergeChainTypesMaps`, never throws in guard.
- `lib/addresses/check-batch-job.ts:212`: Uses `actionType: 'metadata-update'` updating only `balance`, `balances`, `updatedAt`, never throws in guard.
- `lib/db/mongo.ts:121` & `lib/db/lists-db.ts:113`: Uses `actionType: 'metadata-update'` migrating legacy fields / renaming lists without touching `type` or downgrading `contractType`, never throws in guard.

---

## 4. `wc -l` Before / After (Unchanged Core Files)

| File | Before (v0.1.4) | After (v0.1.6) | Delta |
| --- | ---: | ---: | ---: |
| `store/wallets.ts` | 727 | 727 | 0 |
| `lib/wallet-family-migration.ts` | 277 | 277 | 0 |
| `lib/watchlist-bulk.ts` | 218 | 218 | 0 |

```text
$ wc -l store/wallets.ts lib/wallet-family-migration.ts lib/watchlist-bulk.ts; echo EXIT:$?
  727 store/wallets.ts
  277 lib/wallet-family-migration.ts
  218 lib/watchlist-bulk.ts
 1222 total
EXIT:0
```

---

## 5. Verification Outputs, Diff & Checksums

```text
$ bun run scripts/test-readd-safety.ts; echo EXIT:$?
PASS: existing EOA stays EOA (re-adding pending never overwrites EOA/Contract/Address/Unknown)
PASS: re-adding existing watch address to another list merges tags, listIds, and chains while protecting type and contractType
PASS: existing seed wallet untouched (watch and omitted-type re-adds emit zero writes and preserve seed record)
PASS: new address inserts as pending via insert-only $setOnInsert watch op
PASS: duplicates inside one chunk collapse to 1 bulkWrite op and 1 merged pending record
PASS: write guard rejects unguarded writes, watch $set overwrites, and pending $set overwrites
EXIT:0

$ timeout 180 ./node_modules/.bin/tsc --noEmit; echo EXIT:$?
EXIT:0

$ timeout 180 ./node_modules/.bin/eslint .; echo EXIT:$?
EXIT:0
```

### Real `diff -u`

```diff
--- /tmp/pre-round2/lib/addresses/contract-type-merge.ts	2026-12-17 12:27:19.675545448 +0000
+++ lib/addresses/contract-type-merge.ts	2026-12-17 12:34:47.308338586 +0000
@@ -1,4 +1,4 @@
-// lib/addresses/contract-type-merge.ts — Safe classification precedence and insert-only watch upsert helpers
+// lib/addresses/contract-type-merge.ts — Safe classification precedence and watch-safe upsert helpers
 import type { WalletAddressDocument } from '@/lib/db/mongo'
 import type { StoredContractType } from '@/types/wallet'
 
@@ -31,7 +31,22 @@
   hasExisting: boolean,
 ): WalletUpsertUpdate => {
   if ((doc.type ?? 'watch') === 'watch') {
-    return { $setOnInsert: doc }
+    if (!hasExisting) return { $setOnInsert: doc }
+    const classifiedChainTypes = doc.chainTypes
+      ? Object.entries(doc.chainTypes).filter(([, v]) => isClassifiedContractType(v))
+      : []
+    const watchSet: Partial<WalletAddressDocument> = {
+      chains: doc.chains,
+      tags: doc.tags,
+      listIds: doc.listIds,
+      seenIn: doc.seenIn,
+      updatedAt: doc.updatedAt,
+      ...(doc.tracked ? { tracked: true, ...(doc.trackedAt ? { trackedAt: doc.trackedAt } : {}) } : {}),
+      ...(doc.note ? { note: doc.note } : {}),
+      ...(isClassifiedContractType(doc.contractType) ? { contractType: doc.contractType } : {}),
+      ...(classifiedChainTypes.length > 0 ? { chainTypes: Object.fromEntries(classifiedChainTypes) } : {}),
+    }
+    return { $set: watchSet }
   }
   const setFields: Partial<WalletAddressDocument> = { ...doc }
   const setOnInsertFields: Partial<WalletAddressDocument> = {}
--- /tmp/pre-round2/lib/addresses/bulk-upsert.ts	2026-12-17 12:27:19.372128412 +0000
+++ lib/addresses/bulk-upsert.ts	2026-12-17 12:34:58.106120587 +0000
@@ -99,7 +99,7 @@
       succeededCount += 1
       continue
     }
-    if (ex && (ex.type === 'key' || ex.type === 'seed' || incomingType === 'watch')) {
+    if (ex && (ex.type === 'key' || ex.type === 'seed')) {
       succeededCount += 1
       continue
     }
@@ -139,6 +139,7 @@
     }
 
     const resolvedContractType = resolveMergedContractType(ex?.contractType, d.contractType)
+    const mergedNote = mergeNotes(ex?.note, d.note)
     const doc: WalletAddressDocument = {
       id: ex?.id ?? d.id ?? createWalletEntityId('wal'),
       userId,
@@ -146,7 +147,7 @@
       chainFamily: family,
       ...(d.batchId || ex?.batchId ? { batchId: d.batchId ?? ex?.batchId } : {}),
       ...(d.runId || ex?.runId ? { runId: d.runId ?? ex?.runId } : {}),
-      label: d.label.trim(),
+      label: ex && incomingType === 'watch' ? ex.label : d.label.trim(),
       chain,
       chains: mergeChainsList(ex?.chains, d.chains, chain),
       address: d.address.trim(),
@@ -159,7 +160,7 @@
       updatedAt: nowIso,
       tags: mergeAddressTags(ex?.tags, d.tags),
       listIds: mergeAddressListIds(ex?.listIds, d.listIds),
-      ...(d.note ?? ex?.note ? { note: d.note ?? ex?.note } : {}),
+      ...(mergedNote ? { note: mergedNote } : {}),
       ...(resolvedContractType ? { contractType: resolvedContractType } : {}),
       chainTypes: mergeChainTypesMaps(ex?.chainTypes, d.chainTypes, ex?.contractType, ex?.chain, d.contractType, chain),
       seenIn: mergeSeenInEntries(ex?.seenIn, d.seenIn),
@@ -172,13 +173,16 @@
     succeededCount += 1
   }
 
-  const ops: AnyBulkWriteOperation<WalletAddressDocument>[] = Array.from(stagedByAddr.values()).map((entry) => ({
-    updateOne: {
-      filter: { addressLower: entry.doc.addressLower },
-      update: buildWalletUpsertUpdate(entry.doc, entry.hasExisting),
-      upsert: true,
-    },
-  }))
+  const ops: AnyBulkWriteOperation<WalletAddressDocument>[] = Array.from(stagedByAddr.values()).map((entry) => {
+    const isExistingWatch = entry.hasExisting && (entry.doc.type ?? 'watch') === 'watch'
+    return {
+      updateOne: {
+        filter: isExistingWatch ? { addressLower: entry.doc.addressLower, type: 'watch' } : { addressLower: entry.doc.addressLower },
+        update: buildWalletUpsertUpdate(entry.doc, entry.hasExisting),
+        upsert: !isExistingWatch,
+      },
+    }
+  })
 
   if (ops.length > 0) {
     await writeWalletAddressRecord(col, {
--- /tmp/pre-round2/scripts/test-readd-safety.ts	2026-12-17 12:27:19.920875566 +0000
+++ scripts/test-readd-safety.ts	2026-12-17 12:34:58.651566934 +0000
@@ -1,4 +1,4 @@
-// scripts/test-readd-safety.ts — Offline verification of re-add safety, watch insert-only semantics, chunk deduplication, and write-guard invariants
+// scripts/test-readd-safety.ts — Offline verification of re-add safety, watch list/tag/chain merging, chunk deduplication, and write-guard invariants
 import assert from 'node:assert/strict'
 import type { AnyBulkWriteOperation, Filter } from 'mongodb'
 import { executeBulkAddressesUpsert, type BulkWalletAddressesCollection } from '../lib/addresses/bulk-upsert'
@@ -9,25 +9,12 @@
 import { mergeChainTypesMaps } from '../lib/wallet-family-migration'
 
 interface GuardedMockCollection extends BulkWalletAddressesCollection {
-  updateOne: (
-    filter: Filter<WalletAddressDocument>,
-    update: Record<string, unknown>,
-    options?: { upsert?: boolean },
-  ) => Promise<{ matchedCount: number; modifiedCount: number }>
+  updateOne: (filter: Filter<WalletAddressDocument>, update: Record<string, unknown>, options?: { upsert?: boolean }) => Promise<{ matchedCount: number; modifiedCount: number }>
 }
 
-const emptyDeletedSets: DeletedWalletKeySets = {
-  deletedIds: new Set<string>(),
-  deletedAddresses: new Set<string>(),
-  hardDeletedIds: [],
-  migratedIds: [],
-}
-
-const isPlain = (v: unknown): v is Record<string, unknown> =>
-  Boolean(v && typeof v === 'object' && !Array.isArray(v))
-
-const isWalletDoc = (v: unknown): v is WalletAddressDocument =>
-  isPlain(v) && typeof v.id === 'string' && typeof v.addressLower === 'string' && typeof v.label === 'string'
+const emptyDeletedSets: DeletedWalletKeySets = { deletedIds: new Set<string>(), deletedAddresses: new Set<string>(), hardDeletedIds: [], migratedIds: [] }
+const isPlain = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v))
+const isWalletDoc = (v: unknown): v is WalletAddressDocument => isPlain(v) && typeof v.id === 'string' && typeof v.addressLower === 'string' && typeof v.label === 'string'
 
 const createMockGuardedStore = (initialDocs: readonly WalletAddressDocument[]): {
   col: GuardedMockCollection
@@ -55,8 +42,11 @@
           const filterRec = isPlain(op.updateOne.filter) ? op.updateOne.filter : {}
           const key = typeof filterRec.addressLower === 'string' ? filterRec.addressLower.toLowerCase() : ''
           const existing = docs.get(key)
-          const next = applyDocUpdate(existing, op.updateOne.update, Boolean(op.updateOne.upsert))
-          if (next && (existing || op.updateOne.upsert)) docs.set(key, next)
+          if (typeof filterRec.type === 'string' && existing && existing.type !== filterRec.type) continue
+          const isUpsert = Boolean(op.updateOne.upsert)
+          if (!existing && !isUpsert) continue
+          const next = applyDocUpdate(existing, op.updateOne.update, isUpsert)
+          if (next) docs.set(key, next)
         }
       }
       return { ok: 1 }
@@ -67,29 +57,19 @@
 }
 
 async function main(): Promise<void> {
-  const eoaAddr = '0x1111111111111111111111111111111111111111'
-  const seedAddr = '0x2222222222222222222222222222222222222222'
-  const newAddr = '0x3333333333333333333333333333333333333333'
-  const dupAddrLower = '0xaaaa444444444444444444444444444444444444'
-  const dupAddrMixed = '0xAaAa444444444444444444444444444444444444'
-  const dupCheckLower = '0xbbbb555555555555555555555555555555555555'
-  const dupCheckMixed = '0xBbBb555555555555555555555555555555555555'
+  const eoaAddr = '0x1111111111111111111111111111111111111111', seedAddr = '0x2222222222222222222222222222222222222222', newAddr = '0x3333333333333333333333333333333333333333'
+  const dupAddrLower = '0xaaaa444444444444444444444444444444444444', dupAddrMixed = '0xAaAa444444444444444444444444444444444444'
+  const dupCheckLower = '0xbbbb555555555555555555555555555555555555', dupCheckMixed = '0xBbBb555555555555555555555555555555555555'
 
   const existingEoaDoc: WalletAddressDocument = {
-    id: 'wal-eoa-1', userId: 'u1', family: 'evm', chainFamily: 'evm',
-    label: 'Classified EOA', chain: 'ethereum', chains: ['ethereum'],
-    address: eoaAddr, addressLower: eoaAddr.toLowerCase(), type: 'watch',
-    tracked: true, trackedAt: '2026-12-10T00:00:00Z',
-    createdAt: '2026-12-10T00:00:00Z', updatedAt: '2026-12-10T00:00:00Z',
-    contractType: 'EOA', chainTypes: { ethereum: 'EOA' }, tags: ['vip'], listIds: ['watchlist'],
+    id: 'wal-eoa-1', userId: 'u1', family: 'evm', chainFamily: 'evm', label: 'Classified EOA', chain: 'ethereum', chains: ['ethereum'],
+    address: eoaAddr, addressLower: eoaAddr.toLowerCase(), type: 'watch', tracked: true, trackedAt: '2026-12-10T00:00:00Z',
+    createdAt: '2026-12-10T00:00:00Z', updatedAt: '2026-12-10T00:00:00Z', contractType: 'EOA', chainTypes: { ethereum: 'EOA' }, tags: ['vip'], listIds: ['watchlist'],
   }
   const existingSeedDoc: WalletAddressDocument = {
-    id: 'wal-seed-1', userId: 'u1', family: 'evm', chainFamily: 'evm',
-    label: 'Primary Seed', chain: 'ethereum', chains: ['ethereum', 'base'],
-    address: seedAddr, addressLower: seedAddr.toLowerCase(), type: 'seed', wordCount: 12,
-    tracked: false, trackedAt: null,
-    createdAt: '2026-12-09T00:00:00Z', updatedAt: '2026-12-09T00:00:00Z',
-    contractType: 'Contract', chainTypes: { ethereum: 'Contract' },
+    id: 'wal-seed-1', userId: 'u1', family: 'evm', chainFamily: 'evm', label: 'Primary Seed', chain: 'ethereum', chains: ['ethereum', 'base'],
+    address: seedAddr, addressLower: seedAddr.toLowerCase(), type: 'seed', wordCount: 12, tracked: false, trackedAt: null,
+    createdAt: '2026-12-09T00:00:00Z', updatedAt: '2026-12-09T00:00:00Z', contractType: 'Contract', chainTypes: { ethereum: 'Contract' },
   }
 
   // Case 1: Existing EOA stays EOA
@@ -105,8 +85,10 @@
     userId: 'u1', col: store1.col, deletedSets: emptyDeletedSets,
   })
   assert.equal(res1.status, 200)
-  assert.equal(store1.recordedBulkOps.length, 0)
-  assert.deepEqual(store1.docs.get(eoaAddr.toLowerCase()), existingEoaDoc)
+  const doc1 = store1.docs.get(eoaAddr.toLowerCase())
+  assert.equal(doc1?.contractType, 'EOA')
+  assert.equal(doc1?.type, 'watch')
+  assert.deepEqual(doc1?.chainTypes, { ethereum: 'EOA' })
   assert.equal(resolveMergedContractType('EOA', 'pending'), 'EOA')
   assert.equal(resolveMergedContractType('Contract', 'Unchecked'), 'Contract')
   assert.equal(resolveMergedContractType('Address', 'pending'), 'Address')
@@ -114,13 +96,37 @@
   assert.deepEqual(mergeChainTypesMaps({ ethereum: 'EOA' }, { ethereum: 'pending' }), { ethereum: 'EOA' })
   console.log('PASS: existing EOA stays EOA (re-adding pending never overwrites EOA/Contract/Address/Unknown)')
 
-  // Case 2: Existing seed wallet untouched
+  // Case 2: Re-adding existing watch address to another list merges tags, listIds, and chains while protecting type & contractType
+  const storeMerge = createMockGuardedStore([existingEoaDoc])
+  const resMerge = await executeBulkAddressesUpsert({
+    rawBody: {
+      actionType: 'manual-save',
+      items: [{ label: 'Ignored Label', chain: 'base', chains: ['base', 'arbitrum'], address: eoaAddr, type: 'watch', contractType: 'pending', chainTypes: { base: 'pending' }, tags: ['whale'], listIds: ['research-list'], tracked: true }],
+    },
+    userId: 'u1', col: storeMerge.col, deletedSets: emptyDeletedSets,
+  })
+  assert.equal(resMerge.status, 200)
+  assert.equal(storeMerge.recordedBulkOps.length, 1)
+  const opMerge = storeMerge.recordedBulkOps[0]
+  assert.ok('updateOne' in opMerge && opMerge.updateOne && opMerge.updateOne.upsert === false)
+  const updMerge = opMerge.updateOne.update
+  assert.ok(isPlain(updMerge) && isPlain(updMerge.$set) && !('type' in updMerge.$set))
+  const mergedWatch = storeMerge.docs.get(eoaAddr.toLowerCase())
+  assert.equal(mergedWatch?.type, 'watch')
+  assert.equal(mergedWatch?.label, 'Classified EOA')
+  assert.equal(mergedWatch?.contractType, 'EOA')
+  assert.deepEqual(mergedWatch?.tags, ['vip', 'whale'])
+  assert.deepEqual(mergedWatch?.listIds, ['watchlist', 'research-list'])
+  assert.ok(mergedWatch?.chains?.includes('ethereum') && mergedWatch.chains.includes('base') && mergedWatch.chains.includes('arbitrum'))
+  console.log('PASS: re-adding existing watch address to another list merges tags, listIds, and chains while protecting type and contractType')
+
+  // Case 3: Existing seed wallet untouched
   const store2 = createMockGuardedStore([existingSeedDoc])
   const res2 = await executeBulkAddressesUpsert({
     rawBody: {
       actionType: 'manual-save',
       items: [
-        { label: 'Watch Attempt', chain: 'ethereum', address: seedAddr, type: 'watch', contractType: 'pending', tracked: true },
+        { label: 'Watch Attempt', chain: 'ethereum', address: seedAddr, type: 'watch', contractType: 'pending', listIds: ['list-x'], tracked: true },
         { label: 'Omitted Attempt', chain: 'ethereum', address: seedAddr, contractType: 'pending', tracked: true },
       ],
     },
@@ -131,13 +137,10 @@
   assert.deepEqual(store2.docs.get(seedAddr.toLowerCase()), existingSeedDoc)
   console.log('PASS: existing seed wallet untouched (watch and omitted-type re-adds emit zero writes and preserve seed record)')
 
-  // Case 3: New address inserts as pending via insert-only $setOnInsert
+  // Case 4: New address inserts as pending via insert-only $setOnInsert
   const store3 = createMockGuardedStore([])
   const res3 = await executeBulkAddressesUpsert({
-    rawBody: {
-      actionType: 'manual-save',
-      items: [{ label: 'Fresh Pending', chain: 'ethereum', address: newAddr, type: 'watch', contractType: 'pending', chainTypes: { ethereum: 'pending' }, tracked: true }],
-    },
+    rawBody: { actionType: 'manual-save', items: [{ label: 'Fresh Pending', chain: 'ethereum', address: newAddr, type: 'watch', contractType: 'pending', chainTypes: { ethereum: 'pending' }, tracked: true }] },
     userId: 'u1', col: store3.col, deletedSets: emptyDeletedSets,
   })
   assert.equal(res3.status, 200)
@@ -150,7 +153,7 @@
   assert.equal(store3.docs.get(newAddr.toLowerCase())?.type, 'watch')
   console.log('PASS: new address inserts as pending via insert-only $setOnInsert watch op')
 
-  // Case 4: Duplicates inside one chunk collapse to 1 bulkWrite op
+  // Case 5: Duplicates inside one chunk collapse to 1 bulkWrite op
   const store4 = createMockGuardedStore([])
   const res4 = await executeBulkAddressesUpsert({
     rawBody: {
@@ -167,22 +170,15 @@
   assert.equal(res4.status, 200)
   assert.equal(store4.recordedBulkOps.length, 2)
   const collapsedPending = store4.docs.get(dupCheckLower.toLowerCase())
-  assert.ok(collapsedPending && collapsedPending.contractType === 'pending')
+  assert.ok(collapsedPending && collapsedPending.contractType === 'pending' && collapsedPending.chains?.includes('base'))
   assert.deepEqual(collapsedPending.tags, ['a', 'b'])
-  assert.ok(collapsedPending.chains?.includes('base'))
   assert.equal(store4.docs.get(dupAddrLower.toLowerCase())?.contractType, 'EOA')
   console.log('PASS: duplicates inside one chunk collapse to 1 bulkWrite op and 1 merged pending record')
 
-  // Case 5: Runtime write guard enforcement
+  // Case 6: Runtime write guard enforcement
   await assert.rejects(async () => store4.col.bulkWrite([]), /Direct wallet_addresses\.bulkWrite/)
-  await assert.rejects(
-    async () => writeWalletAddressRecord(store4.col, { actionType: 'manual-save', execute: (c) => c.updateOne({ addressLower: newAddr.toLowerCase() }, { $set: { type: 'watch' } }, { upsert: true }) }),
-    /cannot \$set type "watch"/,
-  )
-  await assert.rejects(
-    async () => writeWalletAddressRecord(store4.col, { actionType: 'manual-save', execute: (c) => c.updateOne({ addressLower: newAddr.toLowerCase() }, { $set: { contractType: 'pending' } }, { upsert: false }) }),
-    /cannot \$set unclassified contractType/,
-  )
+  await assert.rejects(async () => writeWalletAddressRecord(store4.col, { actionType: 'manual-save', execute: (c) => c.updateOne({ addressLower: newAddr.toLowerCase() }, { $set: { type: 'watch' } }, { upsert: true }) }), /cannot \$set type "watch"/)
+  await assert.rejects(async () => writeWalletAddressRecord(store4.col, { actionType: 'manual-save', execute: (c) => c.updateOne({ addressLower: newAddr.toLowerCase() }, { $set: { contractType: 'pending' } }, { upsert: false }) }), /cannot \$set unclassified contractType/)
   console.log('PASS: write guard rejects unguarded writes, watch $set overwrites, and pending $set overwrites')
 }
 
--- /tmp/pre-round2/package.json	2026-12-17 12:27:19.053089069 +0000
+++ package.json	2026-12-17 12:38:46.605011068 +0000
@@ -1,6 +1,6 @@
 {
   "name": "ledgerly",
-  "version": "0.1.5",
+  "version": "0.1.6",
   "private": true,
   "scripts": {
     "dev": "next dev -p 3000",
EXIT:0
```

### `sha256sum`

```text
$ sha256sum lib/addresses/contract-type-merge.ts lib/addresses/bulk-upsert.ts lib/db/wallet-addresses-write-guard.ts scripts/test-readd-safety.ts package.json; echo EXIT:$?
a45f5133ca61bc5e617ed5811c8b0c316bd784846d336712e64cd43279b1b7e4  lib/addresses/contract-type-merge.ts
8330f2440eca2c6be5da5a205d29d72c0fc95ef77b3c27ec72298294dc37f813  lib/addresses/bulk-upsert.ts
91280901e9b813f4e69f2159c86b2009375d8ccd5fc8b2d195576f5e948bbb8e  lib/db/wallet-addresses-write-guard.ts
002c7733a63349048a57b37abad0a4d002193dc05167bb83170e5af9aa644ba4  scripts/test-readd-safety.ts
5be4659c2fcf958adbd09f577a54e8652ab67fa3ebe32a3beab140a3d5dd458f  package.json
EXIT:0
```
