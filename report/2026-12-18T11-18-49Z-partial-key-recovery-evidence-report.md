# Partial Key Recovery Evidence Report — 2026-12-18T11-18-49Z

## 1. Full Diff of `components/vault/secret-reveal-modal.tsx`

```diff
diff --git a/components/vault/secret-reveal-modal.tsx b/components/vault/secret-reveal-modal.tsx
index a6b78d2..27bc961 100644
--- a/components/vault/secret-reveal-modal.tsx
+++ b/components/vault/secret-reveal-modal.tsx
@@ -10,12 +10,14 @@ export interface EphemeralSecretRevealProps {
   onResolveSecret: () => string | null
   disabled?: boolean
   buttonLabel?: string
+  secretLabel?: string
 }
 
 export const EphemeralSecretReveal = ({
   onResolveSecret,
   disabled = false,
   buttonLabel = 'Reveal',
+  secretLabel = 'Ephemeral Mnemonic',
 }: EphemeralSecretRevealProps): React.ReactElement => {
   const [revealedSecret, setRevealedSecret] = useState<string | null>(null)
   const [secondsLeft, setSecondsLeft] = useState<number>(0)
@@ -38,8 +40,18 @@ export const EphemeralSecretReveal = ({
       })
     }, 1000)
 
+    const onVisibility = (): void => {
+      if (document.visibilityState === 'hidden') {
+        setRevealedSecret(null)
+        setSecondsLeft(0)
+        setCopied(false)
+      }
+    }
+    document.addEventListener('visibilitychange', onVisibility)
+
     return () => {
       clearInterval(timerId)
+      document.removeEventListener('visibilitychange', onVisibility)
     }
   }, [revealedSecret, secondsLeft])
 
@@ -83,7 +95,7 @@ export const EphemeralSecretReveal = ({
           type="button"
           disabled={disabled}
           onClick={handleReveal}
-          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-md hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
+          className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-md hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
         >
           {revealedSecret ? (
             <>
@@ -111,7 +123,7 @@ export const EphemeralSecretReveal = ({
         <div className="w-full max-w-xl p-3 rounded-md bg-slate-950 border border-amber-500/40 text-left">
           <div className="flex items-center justify-between gap-4 mb-1.5 text-xs text-slate-400">
             <span>
-              Ephemeral Mnemonic · Auto-hides in{' '}
+              {secretLabel} · Auto-hides in{' '}
               <strong className="text-amber-400 font-mono tabular-nums">
                 {secondsLeft}s
               </strong>
@@ -121,7 +133,7 @@ export const EphemeralSecretReveal = ({
               onClick={() => {
                 void handleCopy()
               }}
-              className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
+              className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2 text-xs text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
             >
               {copied ? (
                 <>
@@ -131,7 +143,7 @@ export const EphemeralSecretReveal = ({
               ) : (
                 <>
                   <Copy className="w-3 h-3" />
-                  <span>Copy Phrase</span>
+                  <span>Copy</span>
                 </>
               )}
             </button>
```

### Prop Contract Compatibility & Every Call Site

`EphemeralSecretRevealProps` kept `onResolveSecret`, `disabled`, and `buttonLabel` unchanged and only added an optional `secretLabel?: string` (defaulting to `'Ephemeral Mnemonic'`).

Every caller of `components/vault/secret-reveal-modal.tsx` in the codebase:
1. `components/vault/wallet-form.tsx:234`:
   `<EphemeralSecretReveal onResolveSecret={() => revealPayload || null} buttonLabel="Reveal Draft (15s)" />`
2. `components/vault/wallet-form.tsx:245`:
   `<EphemeralSecretReveal onResolveSecret={() => revealPayload || null} disabled={!normalizedPhrase} buttonLabel="Reveal Input (15s)" />`
3. `components/vault/partial-key-recovery-match-card.tsx:64`:
   `<EphemeralSecretReveal onResolveSecret={() => onResolveSecret(match.id)} buttonLabel="Reveal Key (15s)" secretLabel="Ephemeral Private Key" />`

Related reveal controls verified unchanged:
- Vanity match reveal (`components/vault/vanity-result-row.tsx:223`) uses `<CompactSecretView />`.
- Recovery panel (`components/vault/recovery-result-card.tsx:138`) uses its own inline 15-second reveal toggle (`handleToggleReveal`).

All callers compile with `tsc --noEmit` (`EXIT:0`).

## 2. `saveCanonicalWalletRecord` `actionType` Type Verification

`saveCanonicalWalletRecord` already constrains `actionType` to the union type `WalletSaveActionType` (no loose `string` type found; no app/code edits required).

`types/wallet.ts:108`:
```ts
export type WalletSaveActionType = 'manual-save' | 'auto-save-on-match'
```

`lib/canonical-wallet-save.ts:39`:
```ts
  actionType?: WalletSaveActionType
```

`lib/db/wallet-addresses-write-guard.ts:22`:
```ts
export type WalletWriteActionType = 'manual-save' | 'auto-save-on-match' | 'metadata-update'
```

Calls in Partial Key Recovery (`lib/partial-key-recovery/pool.ts:98` and `components/vault/use-partial-key-recovery.ts:139`) both pass `actionType: 'manual-save'`, which is a valid member of `WalletSaveActionType`.

## 3. Diff for New Offline Tests (`scripts/test-partial-key-recovery-worker.ts`)

```
git diff --stat
 scripts/test-partial-key-recovery-worker.ts | 88 +++++++++++++++++++++++++++++
 1 file changed, 88 insertions(+)
```

```diff
diff --git a/scripts/test-partial-key-recovery-worker.ts b/scripts/test-partial-key-recovery-worker.ts
index 0041db2..c450533 100644
--- a/scripts/test-partial-key-recovery-worker.ts
+++ b/scripts/test-partial-key-recovery-worker.ts
@@ -5,6 +5,7 @@ import {
   createRecoveryShards,
   indexToPrivateKey,
   parseKeyTemplate,
+  privateKeyToIndex,
   runPartialKeyRecoverySearch,
   startPartialKeyRecoveryPool,
   type PartialKeyRecoveryWorkerMessage,
@@ -103,6 +104,93 @@ const run = async (): Promise<void> => {
   assert.equal(poolFinishedCalled, true)
   handle.stop()
   console.log('PASS case 2: Worker pool successfully coordinated shards, matched target, and invoked secure callbacks')
+
+  // Case 3: Byte-granularity equivalence test over a small space (2 blank bytes = 65,536 keys)
+  const byteTargetKey: `0x${string}` = '0x0123456789abcdef0123456789abcdef0123456789abcdef01234567c3a9ef10'
+  const byteTargetAddr = privateKeyToAddress(byteTargetKey).toLowerCase()
+  const byteTemplate = '0123456789abcdef0123456789abcdef0123456789abcdef01234567????ef10'
+  const parsedByte = parseKeyTemplate(byteTemplate, 'byte')
+  assert.equal(parsedByte.isValid, true)
+  assert.equal(parsedByte.blankCount, 2)
+  assert.equal(parsedByte.totalCombinations, BigInt(256) ** BigInt(2))
+  assert.equal(parsedByte.slots.every((s) => s.charLength === 2 && s.radix === 256), true)
+
+  const byteShards = createRecoveryShards(parsedByte.totalCombinations, 4)
+  let byteMatchedKey = ''
+  let byteMatchedAddr = ''
+  let byteMatchedIndex = ''
+  let byteCompleted = 0
+
+  await new Promise<void>((resolve) => {
+    for (const shard of byteShards) {
+      runPartialKeyRecoverySearch(
+        { template: byteTemplate, granularity: 'byte', shard, startOffset: shard.startIndex, targetAddress: byteTargetAddr },
+        (msg) => {
+          if (msg.type === 'match') {
+            byteMatchedKey = msg.foundKey
+            byteMatchedAddr = msg.derivedAddress
+            byteMatchedIndex = msg.index
+          } else if (msg.type === 'finished') {
+            byteCompleted += 1
+            if (byteCompleted === byteShards.length) resolve()
+          }
+        },
+      )
+    }
+  })
+
+  assert.equal(`0x${byteMatchedKey}`, byteTargetKey)
+  assert.equal(byteMatchedAddr, byteTargetAddr)
+  assert.equal(byteMatchedIndex, String(0xc3 * 256 + 0xa9))
+  console.log(`PASS case 3: Byte-granularity equivalence test found planted key at byte index ${byteMatchedIndex} matching ${byteTargetAddr}`)
+
+  // Case 4: Non-adjacent scattered blank pattern across 5 shards confirms zero duplicates & worker match
+  const scatteredTemplate = '0_23456789abcdef01?3456789abcdef012345?789abcdef0123456789abc_ef'
+  const parsedScattered = parseKeyTemplate(scatteredTemplate, 'nibble')
+  assert.equal(parsedScattered.isValid, true)
+  assert.deepEqual(parsedScattered.slots.map((s) => s.charOffset), [1, 18, 38, 61])
+  assert.equal(parsedScattered.totalCombinations, BigInt(16) ** BigInt(4))
+
+  const scatteredShards = createRecoveryShards(parsedScattered.totalCombinations, 5)
+  assert.equal(scatteredShards.length, 5)
+  const seenKeys = new Set<string>()
+  const seenIndices = new Set<bigint>()
+
+  for (const shard of scatteredShards) {
+    for (let idx = shard.startIndex; idx < shard.endIndex; idx += BigInt(1)) {
+      const candidate = indexToPrivateKey(idx, parsedScattered)
+      assert.equal(seenKeys.has(candidate), false, `Duplicate candidate '${candidate}' at index ${idx}`)
+      seenKeys.add(candidate)
+      const roundTrip = privateKeyToIndex(candidate, parsedScattered)
+      assert.equal(roundTrip, idx)
+      assert.equal(seenIndices.has(roundTrip), false)
+      seenIndices.add(roundTrip)
+    }
+  }
+  assert.equal(seenKeys.size, Number(parsedScattered.totalCombinations))
+
+  const scatteredKey: `0x${string}` = '0x0d23456789abcdef01b3456789abcdef0123457789abcdef0123456789abcaef'
+  const scatteredAddr = privateKeyToAddress(scatteredKey).toLowerCase()
+  let scatteredMatched = ''
+  let scatteredFinished = 0
+
+  await new Promise<void>((resolve) => {
+    for (const shard of scatteredShards) {
+      runPartialKeyRecoverySearch(
+        { template: scatteredTemplate, granularity: 'nibble', shard, startOffset: shard.startIndex, targetAddress: scatteredAddr },
+        (msg) => {
+          if (msg.type === 'match') scatteredMatched = msg.foundKey
+          if (msg.type === 'finished') {
+            scatteredFinished += 1
+            if (scatteredFinished === scatteredShards.length) resolve()
+          }
+        },
+      )
+    }
+  })
+
+  assert.equal(`0x${scatteredMatched}`, scatteredKey)
+  console.log(`PASS case 4: Non-adjacent scattered blank pattern enumerated ${seenKeys.size} unique keys across ${scatteredShards.length} shards with zero duplicates and matched ${scatteredAddr}`)
 }
 
 void run()
```

## 4. Test, Typecheck, and Lint Outputs

### `bun run scripts/test-partial-key-recovery-worker.ts ; echo EXIT:$?`
```
PASS case 1: Equivalence test found planted key '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef' at index 52719 matching address 0xfcad0b19bb29d4674531d6f115237e16afce377c
PASS case 2: Worker pool successfully coordinated shards, matched target, and invoked secure callbacks
PASS case 3: Byte-granularity equivalence test found planted key at byte index 50089 matching 0xd7a5908f1c2644811843dbde15d714035c4fd8ce
PASS case 4: Non-adjacent scattered blank pattern enumerated 65536 unique keys across 5 shards with zero duplicates and matched 0xd4dbb4bf4aded937794d57020644efac47d1b8d4
EXIT:0
```

### `bun run scripts/test-partial-key-recovery.ts ; echo EXIT:$?`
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

### `bun run scripts/test-partial-key-recovery-ui.tsx ; echo EXIT:$?`
```
PASS case 1: Partial Key Recovery appears as a dedicated tab outside Vanity pattern list
PASS case 2: 64-slot grid toggles slots blank/fixed, supports paste, inline hex editor, and >=44px/16px mobile ergonomics
PASS case 3: Warning-colored combination/ETA note renders without blocking Start; optional target address field validates cleanly
PASS case 4: Match card displays address only and reveals secret via 15-second ephemeral reveal
EXIT:0
```

### `PATH="./node_modules/.bin:$PATH" tsc --noEmit ; echo EXIT:$?`
```
EXIT:0
```

### `PATH="./node_modules/.bin:$PATH" eslint . ; echo EXIT:$?`
```
EXIT:0
```
