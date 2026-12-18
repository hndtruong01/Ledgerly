# Partial Key Recovery Core Implementation & Verification Report

Generated: `2026-12-18T07-42-08Z` (Version: `0.1.8`)

---

## 1. Overview & Architecture

We have designed and built a new **"Partial Key Recovery"** mode, architecturally separate from Vanity's random generator. It provides a deterministic combinadic enumerator for 64-hex-character private key templates with known characters and blanks (`_` or `?`), supporting both **nibble** (16 radix per blank) and **byte** (256 radix per blank) granularity.

### Core Modules Created (`lib/partial-key-recovery/`)
1. **`types.ts`**: Defines strict TypeScript interfaces for templates, blank slots, shard ranges, resumable cursors, and speed estimates.
2. **`template.ts`**: Sanitizes inputs (stripping optional `0x` prefixes), validates 64-hex length and allowed characters, parses nibble/byte blank slots, and calculates total combination space (`bigint`).
3. **`enumerator.ts`**: Implements deterministic combinadic bijection (`indexToFillIn`, `fillInToIndex`, `indexToPrivateKey`, `privateKeyToIndex`) mapping global index to unique fill-ins and 64-hex keys with zero repeats.
4. **`sharding.ts`**: Partitions combination space into contiguous, non-overlapping index range shards (`[startIndex, endIndex)`) for distributed worker execution.
5. **`cursor.ts`**: Tracks resumable progress within a shard from an exact saved offset without skipping or repeating indices.
6. **`estimates.ts`**: Formats combination counts (`M`, `B`, `T`, scientific notation) and computes non-blocking estimated durations at current search speeds as information-only.
7. **`index.ts`**: Cleanly exports the public API.

### UI & Verification Components (`components/vault/`)
- **`partial-key-recovery-panel.tsx`**, **`partial-key-recovery-stats.tsx`**, **`partial-key-recovery-shards.tsx`**: Phone-first layout (`min-h-[44px]`, `text-base` inputs, zero popovers, strict file size limits `< 180` lines) displaying live combination counts, non-blocking ETA, granularity toggle, shard counts, and resume offset.
- **`scripts/test-partial-key-recovery.ts`**: Comprehensive offline test suite verifying round-trips, shard disjointness, resumption, and in-memory execution security.

---

## 2. Offline Test Outputs & Verification

```text
$ bun run scripts/test-partial-key-recovery.ts; echo EXIT:$?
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

---

## 3. Typecheck & Lint Results

```text
$ PATH="./node_modules/.bin:$PATH" tsc --noEmit; echo EXIT:$?
EXIT:0

$ PATH="./node_modules/.bin:$PATH" eslint .; echo EXIT:$?
EXIT:0
```

---

## 4. File Checksums (`sha256sum`)

```text
$ sha256sum lib/partial-key-recovery/*.ts components/vault/partial-key-recovery-*.tsx scripts/test-partial-key-recovery.ts package.json; echo EXIT:$?
b8fbef48d91aa94339d325d72a83fecfa9adf70d907370c9005cf9a9e0ea0b05  lib/partial-key-recovery/cursor.ts
5fa70477498972fc2d998051c98c3b9ded3ba1fd7a4818a0234d503cc54d6693  lib/partial-key-recovery/enumerator.ts
f6c140a60e74325c8fedb68a4384770be87bc0ecfc61385afc8808b06d274012  lib/partial-key-recovery/estimates.ts
9127886c4b5e673cd5be2ca7785627cb0ecac362a6e5804136a5fe1e84f75faa  lib/partial-key-recovery/index.ts
1e7734b71f796a09d0e220887e709b8827fc0e5c22c5c9105239a9bfd49b721e  lib/partial-key-recovery/sharding.ts
a1ca438244605ffbd5457778376a0657ca80c34b39135b6d3cf012b0dd321eaa  lib/partial-key-recovery/template.ts
86bb2f104771ad4c3b48d4f7cb2148526e563647cc8686ba1f2dcb6ef6cb75fa  lib/partial-key-recovery/types.ts
525be158ec020a1c4b38513a83a8cb831cf993eda95e6415a2be74ccec5252f2  components/vault/partial-key-recovery-panel.tsx
71559036f9d83fb80281d2f04cee69a4d99a8f99464948a9bb5a3cd0934d7a7d  components/vault/partial-key-recovery-shards.tsx
7fafd12251f99c5f3ef1deacdb7499f1b25a179d4215da2116a712878a090f38  components/vault/partial-key-recovery-stats.ts
b82b688dd895ad439f20b80b489a0834089bab9a93b65bdd26da64449150b85a  scripts/test-partial-key-recovery.ts
6b3177b18627ec48a83ad81ed0a4ce8bdac4d48b412852318db1b39e63348d8c  package.json
EXIT:0
```
