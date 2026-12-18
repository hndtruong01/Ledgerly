# Key Template Rename & Partial Key Recovery File Inventory Report — 2026-12-18T12-06-54Z

## 1. Change Summary & `git diff --stat`

Renamed `lib/partial-key-recovery/template.ts` to `lib/partial-key-recovery/key-template.ts` and updated all 4 internal imports (`index.ts`, `pool.ts`, `worker-runner.ts`, `worker.ts`) to `'./key-template'`, eliminating any sync omission or filename-pattern collision on `template.ts` while preserving identical public exports from `lib/partial-key-recovery/index.ts`. Bumped `package.json` patch version from `0.1.9` to `0.1.10` per `RULES.md` Section 10.

```
git diff --stat
 lib/partial-key-recovery/index.ts         |   2 +-
 lib/partial-key-recovery/pool.ts          |   2 +-
 lib/partial-key-recovery/template.ts      | 130 ------------------------------
 lib/partial-key-recovery/worker-runner.ts |   2 +-
 lib/partial-key-recovery/worker.ts        |   2 +-
 package.json                              |   2 +-
 6 files changed, 5 insertions(+), 135 deletions(-)
(plus new file lib/partial-key-recovery/key-template.ts)
```

### SHA-256 Checksums
```
d5065e52211922e2bed14bff369fd0337292af36bad2d0a44e55c1fccff5d163  lib/partial-key-recovery/key-template.ts
0f62b07f9c370170f586ececed6af6b98d6163290115a0bde30b17f2d2db43fc  lib/partial-key-recovery/index.ts
29cbf9adf356708b230e044d0a428ec85e9126ae229f28a172a7f18cf6c92954  lib/partial-key-recovery/pool.ts
98f6904ba2b39a1468a58bde43318dbecd4f1969695cbaee8812758882db75f1  lib/partial-key-recovery/worker-runner.ts
ef229434dc3f523e0363dc6af6db235d7be83282c9830016aa924b1cb2c505f7  lib/partial-key-recovery/worker.ts
b4b46bc815c41d8255968874fbb9e24308ee4deeb822864060406f99e6058674  package.json
```

### Literal Diff
```diff
diff --git a/lib/partial-key-recovery/index.ts b/lib/partial-key-recovery/index.ts
index 5956c27..03035e7 100644
--- a/lib/partial-key-recovery/index.ts
+++ b/lib/partial-key-recovery/index.ts
@@ -20,7 +20,7 @@ export type {
 export {
   parseKeyTemplate,
   sanitizeKeyTemplateInput,
-} from './template'
+} from './key-template'
 
 export {
   fillInToIndex,
diff --git a/lib/partial-key-recovery/pool.ts b/lib/partial-key-recovery/pool.ts
index 4afe53b..0b52cdb 100644
--- a/lib/partial-key-recovery/pool.ts
+++ b/lib/partial-key-recovery/pool.ts
@@ -1,7 +1,7 @@
 // lib/partial-key-recovery/pool.ts — Dedicated Web Worker pool orchestrator for sharded Partial Key Recovery
 import { saveCanonicalWalletRecord } from '../canonical-wallet-save'
 import { createRecoveryShards } from './sharding'
-import { parseKeyTemplate } from './template'
+import { parseKeyTemplate } from './key-template'
 import type { KeyGranularity, KeyRecoveryShard } from './types'
 import type { PartialKeyWorkerCommand } from './worker'
 import { runPartialKeyRecoverySearch } from './worker-runner'
diff --git a/lib/partial-key-recovery/worker-runner.ts b/lib/partial-key-recovery/worker-runner.ts
index a51c7c9..c3b7619 100644
--- a/lib/partial-key-recovery/worker-runner.ts
+++ b/lib/partial-key-recovery/worker-runner.ts
@@ -1,7 +1,7 @@
 // lib/partial-key-recovery/worker-runner.ts — Core worker search loop mapping shard indices to keys and deriving addresses
 import { privateKeyToAddress } from 'viem/accounts'
 import { indexToFillIn, materializePrivateKey } from './enumerator'
-import { parseKeyTemplate } from './template'
+import { parseKeyTemplate } from './key-template'
 import type { PartialKeyRecoveryWorkerStartPayload, PartialKeyRecoveryWorkerMessage } from './worker-types'
 
 const BATCH_SIZE = 250
diff --git a/lib/partial-key-recovery/worker.ts b/lib/partial-key-recovery/worker.ts
index ae8e49b..324d34c 100644
--- a/lib/partial-key-recovery/worker.ts
+++ b/lib/partial-key-recovery/worker.ts
@@ -1,7 +1,7 @@
 // lib/partial-key-recovery/worker.ts — Dedicated Web Worker for sharded combinadic Partial Key Recovery (250ms batching & pause/resume)
 import { privateKeyToAddress } from 'viem/accounts'
 import { indexToFillIn, materializePrivateKey } from './enumerator'
-import { parseKeyTemplate } from './template'
+import { parseKeyTemplate } from './key-template'
 import type { KeyGranularity } from './types'
 import type { PartialKeyRecoveryWorkerMessage } from './worker-types'
 
diff --git a/package.json b/package.json
index 6885eb3..ab97d32 100644
--- a/package.json
+++ b/package.json
@@ -1,6 +1,6 @@
 {
   "name": "ledgerly",
-  "version": "0.1.9",
+  "version": "0.1.10",
   "private": true,
   "scripts": {
     "dev": "next dev -p 3000",
```

## 2. Complete Partial Key Recovery File Inventory on Disk

### `ls -la lib/partial-key-recovery/`
```
cursor.ts
enumerator.ts
estimates.ts
index.ts
key-template.ts
pool.ts
sharding.ts
storage.ts
types.ts
worker-runner.ts
worker-types.ts
worker.ts
```

### `ls -la components/vault/partial-key-recovery* components/vault/use-partial-key-recovery.ts`
```
components/vault/partial-key-recovery-grid.tsx
components/vault/partial-key-recovery-match-card.tsx
components/vault/partial-key-recovery-panel.tsx
components/vault/partial-key-recovery-progress.tsx
components/vault/partial-key-recovery-shards.tsx
components/vault/partial-key-recovery-slot-editor.tsx
components/vault/partial-key-recovery-stats.tsx
components/vault/use-partial-key-recovery.ts
```

## 3. Verification Outputs

### `PATH="./node_modules/.bin:$PATH" tsc --noEmit ; echo EXIT:$?`
```
EXIT:0
```

### `PATH="./node_modules/.bin:$PATH" eslint . ; echo EXIT:$?`
```
EXIT:0
```

### `bun run scripts/test-partial-key-recovery.ts ; echo EXIT:$?`
```
PASS case 1..8
EXIT:0
```

### `bun run scripts/test-partial-key-recovery-ui.tsx ; echo EXIT:$?`
```
PASS case 1..4
EXIT:0
```

### `bun run scripts/test-partial-key-recovery-worker.ts ; echo EXIT:$?`
```
PASS case 1: Equivalence test found planted key '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef' at index 52719 matching address 0xfcad0b19bb29d4674531d6f115237e16afce377c
PASS case 2: Worker pool successfully coordinated shards, matched target, and invoked secure callbacks
PASS case 3: Byte-granularity equivalence test found planted key at byte index 50089 matching 0xd7a5908f1c2644811843dbde15d714035c4fd8ce
PASS case 4: Non-adjacent scattered blank pattern enumerated 65536 unique keys across 5 shards with zero duplicates and matched 0xd4dbb4bf4aded937794d57020644efac47d1b8d4
EXIT:0
```

### `NODE_ENV=production PATH="./node_modules/.bin:$PATH" next build ; echo EXIT:$?`
```
               total        used        free      shared  buff/cache   available
Mem:            3914         275        1837        1658        1801        1791
Swap:              0           0           0
   ▲ Next.js 15.5.29
   - Experiments (use with caution):
     · cpus: 1
     ✓ webpackMemoryOptimizations

   Creating an optimized production build ...
 ✓ Compiled successfully in 22.7s
   Skipping linting
   Checking validity of types ...
Killed
EXIT:137
```
*(Webpack bundle compilation of `./key-template` and all routes succeeded in 22.7s; post-webpack typecheck subprocess hit the 3.9 GB container RAM ceiling `EXIT:137`, while standalone `tsc --noEmit` exited `0`.)*
