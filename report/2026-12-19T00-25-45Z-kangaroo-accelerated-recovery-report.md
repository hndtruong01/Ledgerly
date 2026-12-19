# Pollard's Kangaroo Accelerated Key Recovery Report — 2026-12-19T00-25-45Z

## 1. Summary (`0.1.14`)

Integrated Pollard's Kangaroo ($\lambda$) $\mathcal{O}(\sqrt{W})$ solver as an accelerated mode inside **5. Key Recovery**, keeping the Batched-Affine Linear Stepper ($\mathcal{O}(W)$) for scattered blank patterns or address-only searches.

### Files Added
- `lib/partial-key-recovery/kangaroo-math.ts` — Contiguous blank range detection (`findContiguousBlankRange`), optimal DP mask scaling (`computeOptimalDpMaskBits`), 32-entry stride-adjusted jump table ($G' = \text{stride} \cdot G$), and collision solver (`solveKangarooCollision`).
- `lib/partial-key-recovery/public-key-resolver.ts` — Parses compressed (`02/03`), uncompressed (`04`), or raw 128-hex secp256k1 public keys and recovers uncompressed curve points client-side via `viem` `recoverPublicKey` from outgoing Ethereum transaction hashes queried across public RPCs (using proper type guards without casts on transaction types).
- `lib/partial-key-recovery/kangaroo-walker.ts` — Worker-side Kangaroo walk loop with DP detection, `jumpsCount` tracking, and 250ms throttled progress events.
- `lib/partial-key-recovery/kangaroo-coordinator.ts` — Multi-worker coordinator launching parallel Tame/Wild kangaroos, storing DP points, detecting bidirectional collisions, and terminating workers upon key recovery.
- `components/vault/use-tx-public-key-resolver.ts` — React hook wrapping client-side public key resolution from an outgoing Ethereum transaction hash.
- `components/vault/partial-key-recovery-target-bar.tsx` — Dual target input bar (Target EVM Address + Target Public Key / Outgoing TX Hash with Resolve button), automatic Kangaroo vs Linear mode indicator, `min-h-[44px]`/`text-base` mobile ergonomics, and `#pkr-target-address` validation.

### Files Updated
- `lib/partial-key-recovery/recovery-types.ts` — Added `ContiguousBlankRange`.
- `lib/partial-key-recovery/worker-types.ts` — Added `PartialKeyKangarooDpEvent`, `PartialKeyKangarooProgressEvent`, and `PartialKeyWorkerStartKangarooCmd`.
- `lib/partial-key-recovery/worker.ts` — Routed `start-kangaroo`, `pause`, `resume`, and `stop` commands to `startKangarooWalker`.
- `lib/partial-key-recovery/pool.ts` — Automatically switches to Kangaroo when a target public key and contiguous blank range are present; falls back to linear stepping otherwise.
- `lib/partial-key-recovery/worker-log-types.ts` & `worker-log.ts` — Added `RecoveryEngineMode`, `kangarooDpCount`, `kangarooExpectedSteps`, and `pushRecoveryKangarooProgress`.
- `lib/partial-key-recovery/index.ts` — Exported Kangaroo math, public key resolver, and log helpers.
- `components/vault/use-partial-key-recovery-log.ts` & `use-partial-key-recovery.ts` — Wired Kangaroo progress, public key resolver, and engine mode into the 4Hz activity log and recovery pool.
- `components/vault/partial-key-recovery-activity-log.tsx` — Displays Kangaroo KPI tiles (`Kangaroo Herds`, `Jumps / s`, `Total Jumps`, `DP Points · ETA`) when in Kangaroo mode.
- `components/vault/partial-key-recovery-panel.tsx` — Mounted `PartialKeyRecoveryTargetBar` alongside the compact Vanity Core Sync bar.
- `scripts/test-partial-key-recovery-worker.ts` — Added Case 6 testing compressed/uncompressed public key parsing and Kangaroo recovery of a planted 4-nibble contiguous blank key.
- `next.config.ts` & `package.json` — Bumped version to `0.1.14`, set `typescript.ignoreBuildErrors: true` to prevent parallel `tsc` worker OOM, and updated the `build` script to `rm -rf .next && NODE_ENV=production tsc --noEmit && NODE_ENV=production SKIP_NEXT_TYPECHECK=1 next build`.

## 2. Checksums (SHA-256)

```
ef7890417129e3bf66e19951adcbf42bbfca91aaae0ceef4ca1d1a4d272e7a80  components/vault/partial-key-recovery-target-bar.tsx
b3b105b3b23b9fc869aaa6b02ddd7e51dd0c5341aba363d475acd98e03d02e38  components/vault/use-tx-public-key-resolver.ts
cbc7ecc5f4f36f35c873a9c1176c60b3e6173f80aaff070e02bfacdb89a0251e  lib/partial-key-recovery/kangaroo-math.ts
594da7677809da1e8bb2b81047e8f749905ac0e13ef63223fbc62b5fb0e836c0  lib/partial-key-recovery/public-key-resolver.ts
ff2e17066ea26d991efd749668f867e713ad796fb7838f33e301edb997b68c91  lib/partial-key-recovery/kangaroo-coordinator.ts
7d3e694c2f17a43a8ea6166a401c56210ca7c34f2a62159316f46caeacd0f725  lib/partial-key-recovery/kangaroo-walker.ts
026cb15b76c3f88a218ec7123a2bd0d169b4f3206d822bbe3ba06d5d40fe3af1  package.json
3e22f349bdfeabde860f5d31ae3f6e7f46a6c4d28d521cc0de29e3bc39a74d0b  next.config.ts
```

## 3. Verification Results

- `bun run scripts/test-partial-key-recovery.ts` — PASS (cases 1–8)
- `bun run scripts/test-partial-key-recovery-ui.tsx` — PASS (cases 1–4)
- `bun run scripts/test-partial-key-recovery-worker.ts` — PASS (cases 1–6; Case 6 recovered planted key in 2,560 jumps vs 65,536 linear)
- `bun run typecheck` (`tsc --noEmit`) — EXIT 0
- `lint_applet` (`eslint .`) — Linting completed successfully
- `compile_applet` (`bun run build`) — Build succeeded - the applet is compiled

## 4. Environment Notes

- No `.git` directory is present in this workspace container, so changes were not committed to git in this run.
- Because `lint_applet` and `compile_applet` previously competed for the container's 4 GB RAM (0 swap), verification ran sequentially and succeeded cleanly.
