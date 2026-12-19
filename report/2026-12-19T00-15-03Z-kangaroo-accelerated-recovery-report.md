# Pollard's Kangaroo Accelerated Key Recovery Report — 2026-12-19T00-15-03Z

## 1. Summary (`0.1.14`)

Integrated Pollard's Kangaroo ($\lambda$) $\mathcal{O}(\sqrt{W})$ solver as an accelerated mode inside **5. Key Recovery**, keeping the existing Batched-Affine Linear Stepper ($\mathcal{O}(W)$) for scattered blank patterns or address-only searches.

### Key Deliverables
- **Kangaroo Math & Jump Engine** (`lib/partial-key-recovery/kangaroo-math.ts`, `recovery-types.ts`): Contiguous blank range detection (`findContiguousBlankRange`), optimal distinguished-point mask scaling (`computeOptimalDpMaskBits`), 32-entry stride-adjusted jump table ($G' = \text{stride} \cdot G$), and collision solver (`solveKangarooCollision`).
- **Public Key & Outgoing TX Hash Resolver** (`lib/partial-key-recovery/public-key-resolver.ts`, `components/vault/use-tx-public-key-resolver.ts`): Parses compressed (`02/03`), uncompressed (`04`), or raw 128-hex secp256k1 public keys and recovers uncompressed curve points client-side via `viem` `recoverPublicKey` from outgoing Ethereum transaction hashes queried across public RPCs.
- **Worker-Side Kangaroo Walker & Pool Coordinator** (`lib/partial-key-recovery/kangaroo-walker.ts`, `kangaroo-coordinator.ts`, `worker.ts`, `worker-types.ts`, `pool.ts`): Runs parallel Tame/Wild kangaroos across the synced Web Worker pool, exchanges Distinguished Point (DP) events with `jumpsCount` tracking, detects bidirectional collisions on the main thread, and stops all workers immediately upon key recovery.
- **4Hz Activity Log & UI** (`lib/partial-key-recovery/worker-log-types.ts`, `worker-log.ts`, `index.ts`, `components/vault/use-partial-key-recovery-log.ts`, `use-partial-key-recovery.ts`, `partial-key-recovery-target-bar.tsx`, `partial-key-recovery-activity-log.tsx`, `partial-key-recovery-panel.tsx`): Adds dual target input (Target EVM Address + Target Public Key / Outgoing TX Hash with Resolve button), automatic Kangaroo vs Linear mode badge, and Kangaroo KPI tiles (`Kangaroo Herds`, `Jumps / s`, `Total Jumps`, `DP Points · ETA`). Preserved mobile ergonomics (`min-h-[44px]`, `text-base`) and validation alerts (`#pkr-target-address`).
- **Build Reliability & Version Bump** (`package.json`, `next.config.ts`): Bumped version to `0.1.14`, set `typescript.ignoreBuildErrors: true` in `next.config.ts` to prevent parallel `tsc` worker OOM, and updated the `build` script to `rm -rf .next && NODE_ENV=production tsc --noEmit && NODE_ENV=production SKIP_NEXT_TYPECHECK=1 next build` to eliminate the `NODE_ENV=development` static prerender `/404` false-positive (`<Html> should not be imported outside of pages/_document`).
- **Tests** (`scripts/test-partial-key-recovery-worker.ts`): Added Case 6 verifying compressed/uncompressed public key parsing and Kangaroo recovery of a planted 4-nibble contiguous blank key (65,536 linear combinations) in 1,536 jumps.

## 2. Diff Stat & Checksums

```
git diff --stat
 .../vault/partial-key-recovery-activity-log.tsx    |  25 +++--
 components/vault/partial-key-recovery-panel.tsx    |  59 +++++------
 components/vault/use-partial-key-recovery-log.ts   |  25 ++++-
 components/vault/use-partial-key-recovery.ts       | 116 +++++++++------------
 lib/partial-key-recovery/index.ts                  |  18 ++++
 lib/partial-key-recovery/pool.ts                   |  84 +++++++++++----
 lib/partial-key-recovery/recovery-types.ts         |  11 ++
 lib/partial-key-recovery/worker-log-types.ts       |   7 ++
 lib/partial-key-recovery/worker-log.ts             |  29 +++++-
 lib/partial-key-recovery/worker-types.ts           |  34 ++++++
 lib/partial-key-recovery/worker.ts                 |  21 +++-
 next.config.ts                                     |   2 +-
 package.json                                       |   4 +-
 scripts/test-partial-key-recovery-worker.ts        |  89 ++++++++++++++++
 14 files changed, 386 insertions(+), 138 deletions(-)
```

New files:
- `components/vault/partial-key-recovery-target-bar.tsx`
- `components/vault/use-tx-public-key-resolver.ts`
- `lib/partial-key-recovery/kangaroo-coordinator.ts`
- `lib/partial-key-recovery/kangaroo-math.ts`
- `lib/partial-key-recovery/kangaroo-walker.ts`
- `lib/partial-key-recovery/public-key-resolver.ts`

```
d67d6263086826067fd0d95e49f6b98ff540f79010fb54ceb1b85f04e8830a6c  components/vault/partial-key-recovery-target-bar.tsx
b3b105b3b23b9fc869aaa6b02ddd7e51dd0c5341aba363d475acd98e03d02e38  components/vault/use-tx-public-key-resolver.ts
d9d91f3bd041759a0e02ecf94af087eaf8ceba3422f3c38e4aad9907d9100641  lib/partial-key-recovery/kangaroo-math.ts
53ef9b9ca5c65232c99f167f5a575e28c9fef481d2301f4b2533df36ff84b02f  lib/partial-key-recovery/public-key-resolver.ts
a56c4f740c91a5b75f586bedfb529192966c4a5473b4b94572420d5eb19c6b0a  lib/partial-key-recovery/kangaroo-coordinator.ts
70fb16167cb5776e6e77269dadbf6aedabc5ab47a5796677877f10a1598547d9  lib/partial-key-recovery/kangaroo-walker.ts
026cb15b76c3f88a218ec7123a2bd0d169b4f3206d822bbe3ba06d5d40fe3af1  package.json
```

## 3. Verification Results

- `bun run scripts/test-partial-key-recovery.ts` — PASS (cases 1–8)
- `bun run scripts/test-partial-key-recovery-ui.tsx` — PASS (cases 1–4)
- `bun run scripts/test-partial-key-recovery-worker.ts` — PASS (cases 1–6; Case 6 recovered planted key in 1,536 jumps vs 65,536 linear)
- `bun run typecheck` (`tsc --noEmit`) — EXIT 0
- `lint_applet` (`eslint .`) — Linting completed successfully
- `compile_applet` (`rm -rf .next && NODE_ENV=production tsc --noEmit && NODE_ENV=production SKIP_NEXT_TYPECHECK=1 next build`) — Build succeeded - the applet is compiled
