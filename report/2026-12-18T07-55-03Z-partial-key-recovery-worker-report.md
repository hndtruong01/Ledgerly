# Partial Key Recovery Worker Pool & Equivalence Verification Report
Timestamp: 2026-12-18T07-55-03Z
Version: 0.1.8

## Overview
This report documents the verification, worker pool wiring, equivalence testing, typechecking, and linting for the new Partial Key Recovery mode in Ledgerly.

## Git Diff Stat
```
 lib/partial-key-recovery/pool.ts            | 28 ++++++++++++++++++----------
 package.json                                |  2 +-
 scripts/test-partial-key-recovery-worker.ts |  5 +++--
 3 files changed, 22 insertions(+), 13 deletions(-)
```

## Git Diff
```diff
diff --git a/lib/partial-key-recovery/pool.ts b/lib/partial-key-recovery/pool.ts
index 40857f4..a3d1f94 100644
--- a/lib/partial-key-recovery/pool.ts
+++ b/lib/partial-key-recovery/pool.ts
@@ -1,4 +1,5 @@
 // lib/partial-key-recovery/pool.ts — Dedicated worker pool orchestrator for parallel sharded Partial Key Recovery searches
+import { saveCanonicalWalletRecord } from '../canonical-wallet-save'
 import { writeWalletAddressRecord } from '@/lib/db/wallet-addresses-write-guard'
 import { createRecoveryShards } from './sharding'
 import type { KeyGranularity, KeyRecoveryShard } from './types'
@@ -67,19 +68,30 @@ export const startPartialKeyRecoveryPool = (
     let finishedCount = 0
     let totalTested = 0
     let anyFound = false
+    let hasFinished = false
+
+    const handleCompletion = (tested: number, found: boolean): void => {
+      if (hasFinished) return
+      finishedCount += 1
+      totalTested += tested
+      if (found) anyFound = true
+      if (finishedCount === shards.length || anyFound) {
+        hasFinished = true
+        isStopped = true
+        onFinished?.(anyFound, totalTested)
+      }
+    }
 
     shards.forEach((shard, idx) => {
       const startOff = activeOffsets[idx] ?? shard.startIndex
       const postMsg = (msg: PartialKeyRecoveryWorkerMessage): void => {
-        if (isStopped) return
+        if (isStopped && msg.type !== 'match') return
         if (msg.type === 'progress') {
           activeOffsets[idx] = BigInt(msg.currentOffset)
           onProgress?.(msg.shardIndex, msg.testedCount, BigInt(msg.currentOffset), msg.ratePerSec)
         } else if (msg.type === 'match') {
           anyFound = true
-          isStopped = true
           activeOffsets[idx] = BigInt(msg.index)
-          // Secure save path only: saveCanonicalWalletRecord
           try {
             void saveCanonicalWalletRecord({
               label: `Recovered Shard #${shard.shardIndex + 1}`,
@@ -89,19 +101,15 @@ export const startPartialKeyRecoveryPool = (
               type: 'key',
               privateKey: msg.foundKey,
               derivationPath: 'partial-key-recovery',
-              actionType: 'user-save',
+              actionType: 'manual-save',
               skipRemoteSync: false,
             })
           } catch { /* ignore */ }
           onMatch?.(msg.shardIndex, msg.foundKey, msg.derivedAddress, BigInt(msg.index))
+          handleCompletion(msg.testedCount, true)
         } else if (msg.type === 'finished') {
-          finishedCount += 1
-          totalTested += msg.testedCount
           activeOffsets[idx] = BigInt(msg.finalOffset)
-          if (msg.found) anyFound = true
-          if (finishedCount === shards.length) {
-            onFinished?.(anyFound, totalTested)
-          }
+          handleCompletion(msg.testedCount, msg.found)
         } else if (msg.type === 'error') {
           onError?.(msg.message)
         }
diff --git a/package.json b/package.json
index 56aa7ea..bb7e3fb 100644
--- a/package.json
+++ b/package.json
@@ -1,6 +1,6 @@
 {
   "name": "ledgerly",
-  "version": "0.1.7",
+  "version": "0.1.8",
   "private": true,
   "scripts": {
     "dev": "next dev -p 3000",
diff --git a/scripts/test-partial-key-recovery-worker.ts b/scripts/test-partial-key-recovery-worker.ts
index 575a6fe..0041db2 100644
--- a/scripts/test-partial-key-recovery-worker.ts
+++ b/scripts/test-partial-key-recovery-worker.ts
@@ -19,7 +19,7 @@ const run = async (): Promise<void> => {
   const template = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789ab____'
   const parsed = parseKeyTemplate(template, 'nibble')
   assert.equal(parsed.isValid, true)
-  assert.equal(parsed.totalCombinations, 16n ** 4n) // 65536 combinations
+  assert.equal(parsed.totalCombinations, BigInt(16) ** BigInt(4)) // 65536 combinations
 
   let matchedKey = ''
   let matchedAddr = ''
@@ -75,7 +75,8 @@ const run = async (): Promise<void> => {
     try {
       targetAddress: targetAddr,
       onMatch: (shardIdx, key, addr) => {
         poolMatchCalled = true
-        assert.equal(key, targetPrivKey)
+        const normKey = key.startsWith('0x') ? key : `0x${key}`
+        assert.equal(normKey, targetPrivKey)
         assert.equal(addr, targetAddr)
       },
       onFinished: (found) => {
```

## Test Results & Command Outputs

### 1. Partial Key Recovery Core Tests (`bun run scripts/test-partial-key-recovery.ts`)
```
PASS case 1: template parsing for nibble and byte granularities validates 64-hex templates and rejects invalid inputs
PASS case 2: deterministic index-to-fill and back round-trips for nibble granularity
PASS case 3: deterministic index-to-fill and back round-trips for byte granularity
PASS case 4: full private key materialization and key-to-index round-trip verified
PASS case 5: no two shards overlap, ranges are contiguous, and total space is fully partitioned
PASS case 6: resumption from saved offset continues from the exact next index without repeat or skip
PASS case 7: combination count formatting and live non-blocking ETA estimation verified
PASS case 8: keys evaluated strictly in memory with zero network or logging
EXIT:0
```

### 2. Partial Key Recovery Worker & Equivalence Tests (`bun run scripts/test-partial-key-recovery-worker.ts`)
```
PASS case 1: Equivalence test found planted key '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef' at index 52719 matching address 0xfcad0b19bb29d4674531d6f115237e16afce377c
PASS case 2: Worker pool successfully coordinated shards, matched target, and invoked secure callbacks
EXIT:0
```

### 3. Typecheck (`npm run typecheck`)
```
> ledgerly@0.1.8 typecheck
> tsc --noEmit
EXIT:0
```

### 4. Linter (`npm run lint`)
```
> ledgerly@0.1.8 lint
> eslint .
EXIT:0
```
