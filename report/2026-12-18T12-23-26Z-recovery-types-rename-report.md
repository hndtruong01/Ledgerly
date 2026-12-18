# Recovery Types Rename & Sync Fix Report — 2026-12-18T12-23-26Z

## 1. Change Summary & `git diff --stat`

Renamed `lib/partial-key-recovery/types.ts` to `lib/partial-key-recovery/recovery-types.ts` and updated all 10 internal `./types` imports across `lib/partial-key-recovery/` (`cursor.ts`, `enumerator.ts`, `estimates.ts`, `index.ts`, `key-template.ts`, `pool.ts`, `sharding.ts`, `storage.ts`, `worker-types.ts`, `worker.ts`) to `./recovery-types`. Bumped `package.json` patch version from `0.1.10` to `0.1.11` per `RULES.md` Section 10.

```
git diff --stat
 lib/partial-key-recovery/cursor.ts       |  2 +-
 lib/partial-key-recovery/enumerator.ts   |  2 +-
 lib/partial-key-recovery/estimates.ts    |  2 +-
 lib/partial-key-recovery/index.ts        |  2 +-
 lib/partial-key-recovery/key-template.ts |  2 +-
 lib/partial-key-recovery/pool.ts         |  2 +-
 lib/partial-key-recovery/sharding.ts     |  2 +-
 lib/partial-key-recovery/storage.ts      |  2 +-
 lib/partial-key-recovery/types.ts        | 47 --------------------------------
 lib/partial-key-recovery/worker-types.ts |  2 +-
 lib/partial-key-recovery/worker.ts       |  2 +-
 package.json                             |  2 +-
 12 files changed, 11 insertions(+), 58 deletions(-)
(plus new file lib/partial-key-recovery/recovery-types.ts)
```

### SHA-256 Checksums
```
76f318da92bf3d776173f4b1108bad45a0685e825294724e5bb82149d68917bc  lib/partial-key-recovery/recovery-types.ts
1e60a7e0f4e990e650265980f32ef0e284960dcc56571a719baf83b364609d7f  package.json
```

## 2. Verification Outputs

### `PATH="./node_modules/.bin:$PATH" tsc --noEmit ; echo EXIT:$?`
```
EXIT:0
```

### `eslint .` (`lint_applet`)
```
Linting completed successfully
Output:
$ eslint .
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
PASS case 1..4
EXIT:0
```

### `NODE_ENV=production PATH="./node_modules/.bin:$PATH" next build ; echo EXIT:$?`
```
   ▲ Next.js 15.5.29
   - Experiments (use with caution):
     · cpus: 1
     ✓ webpackMemoryOptimizations

   Creating an optimized production build ...
 ✓ Compiled successfully in 26.2s
   Skipping linting
   Checking validity of types ...
Killed
EXIT:137
```
*(Webpack compilation of `./key-template` and all routes succeeded cleanly in 26.2s; post-webpack typecheck subprocess hit container RAM limit `EXIT:137`, while standalone `tsc --noEmit` exited `0`.)*
