# Fix Build & Case Sensitivity Verification Report — 2026-12-18T11-19-11Z

## 1. Exact Files on Disk & Git Index (`lib/partial-key-recovery/`)

### `ls -la lib/partial-key-recovery/`
```
total 56
drwxr-xr-x  2 root root  280 Dec 18 10:51 .
drwxr-xr-x 17 root root 3860 Dec 18 07:22 ..
-rw-r--r--  1 root root 1797 Dec 18 07:38 cursor.ts
-rw-r--r--  1 root root 3844 Dec 18 07:38 enumerator.ts
-rw-r--r--  1 root root 2853 Dec 18 07:38 estimates.ts
-rw-r--r--  1 root root 1400 Dec 18 10:51 index.ts
-rw-r--r--  1 root root 6004 Dec 18 10:56 pool.ts
-rw-r--r--  1 root root 1573 Dec 18 07:38 sharding.ts
-rw-r--r--  1 root root 3458 Dec 18 10:51 storage.ts
-rw-r--r--  1 root root 3581 Dec 18 07:22 template.ts
-rw-r--r--  1 root root 1330 Dec 18 07:22 types.ts
-rw-r--r--  1 root root 3044 Dec 18 10:51 worker-runner.ts
-rw-r--r--  1 root root 5527 Dec 18 10:53 worker.ts
-rw-r--r--  1 root root 1401 Dec 18 07:43 worker-types.ts
```

### `git ls-tree -r HEAD lib/partial-key-recovery/`
```
100644 blob 12913efbb444577609de09e3f9eb51aae2e42cbf	lib/partial-key-recovery/cursor.ts
100644 blob 40a5d2536d002504573b59c691a9efdbad897ac8	lib/partial-key-recovery/enumerator.ts
100644 blob a23149b27e00941e3af454de4814932acb4a57eb	lib/partial-key-recovery/estimates.ts
100644 blob 5956c278a5dffc5727acc4220a1cdfc446b25898	lib/partial-key-recovery/index.ts
100644 blob 4afe53bf93b653bd7c23146adda0c2d1f3a1160d	lib/partial-key-recovery/pool.ts
100644 blob b07562b879944a0a63ee2c6dfe9aa1e08840b695	lib/partial-key-recovery/sharding.ts
100644 blob cedcb3d1499485ee4bc927c4b53f3cb9e2a3c207	lib/partial-key-recovery/storage.ts
100644 blob d847f12141e177478937b68eb3b7c43ab2b5828b	lib/partial-key-recovery/template.ts
100644 blob 780e057e414943e16d99f93bbf740db677518a90	lib/partial-key-recovery/types.ts
100644 blob a51c7c9de6fc27130592e596caa06e2ef8ddf19f	lib/partial-key-recovery/worker-runner.ts
100644 blob f9b5108b503fe3bd035684c2851ae40720f86afd	lib/partial-key-recovery/worker-types.ts
100644 blob ae8e49b4963b08cf47461fd628d88a432da37c9e	lib/partial-key-recovery/worker.ts
```

## 2. Grep of `'./template'` Imports Across `lib/partial-key-recovery/`

### `grep -rnE "from '\./template'|template" lib/partial-key-recovery/pool.ts lib/partial-key-recovery/worker-runner.ts lib/partial-key-recovery/worker.ts lib/partial-key-recovery/index.ts`
```
lib/partial-key-recovery/pool.ts:4:import { parseKeyTemplate } from './template'
lib/partial-key-recovery/pool.ts:11:  readonly template: string
lib/partial-key-recovery/pool.ts:45:    template, granularity, workerCount, targetAddress, matchAddresses, savedOffsets,
lib/partial-key-recovery/pool.ts:49:  const parsed = parseKeyTemplate(template, granularity)
lib/partial-key-recovery/pool.ts:51:    setTimeout(() => onError?.(parsed.error ?? 'Invalid template'), 0)
lib/partial-key-recovery/pool.ts:120:        type: 'start', template, granularity, shardIndex: shard.shardIndex, totalShards: shard.totalShards,
lib/partial-key-recovery/pool.ts:129:          runPartialKeyRecoverySearch({ template, granularity, shard, startOffset: startOff, targetAddress }, (m) => handleMessage(shard, idx, m))
lib/partial-key-recovery/worker-runner.ts:4:import { parseKeyTemplate } from './template'
lib/partial-key-recovery/worker-runner.ts:14:  const parsed = parseKeyTemplate(payload.template, payload.granularity)
lib/partial-key-recovery/worker-runner.ts:16:    postMessageFn({ type: 'error', message: parsed.error ?? 'Invalid template' })
lib/partial-key-recovery/worker.ts:4:import { parseKeyTemplate } from './template'
lib/partial-key-recovery/worker.ts:14:  readonly template: string
lib/partial-key-recovery/worker.ts:124:  const parsed = parseKeyTemplate(cmd.template, cmd.granularity)
lib/partial-key-recovery/worker.ts:125:  if (!parsed.isValid) { emit({ type: 'error', message: parsed.error ?? 'Invalid template' }); return }
lib/partial-key-recovery/index.ts:23:} from './template'
```

## 3. Repo-Wide Case-Sensitivity & Git-Tracking Import Audit

Checked all `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.css` files across `app/`, `components/`, `hooks/`, `lib/`, `store/`, `types/`, `scripts/` using exact `fs.readdirSync` directory-entry case comparison and `git ls-files` tracking verification:
```
TOTAL_IMPORTS_CHECKED: 2661
EXACT_CASE_ISSUES: []
EXIT:0
```
```
UNTRACKED_IMPORT_TARGETS: []
MISSING_IMPORT_TARGETS: []
```

## 4. Diagnosis & Diff (`git diff --stat`)

- `lib/partial-key-recovery/template.ts` exists on Linux with exact lowercase filename `template.ts`, is tracked in Git (`blob d847f12141e177478937b68eb3b7c43ab2b5828b`), and every import in `pool.ts`, `worker-runner.ts`, `worker.ts`, and `index.ts` already uses exact lowercase `'./template'`.
- All 2,661 relative and `@/` imports across the entire repository match their exact case on disk and are tracked in `git ls-files` (zero mismatches, zero untracked targets, zero missing targets).
- Therefore no source file renames or import changes were required (`git diff --stat` empty). The prior Vercel `"Module not found: Can't resolve './template'"` error indicates a deployment snapshot or push that omitted `lib/partial-key-recovery/template.ts`; syncing/redeploying from the current Git HEAD resolves it.

```
git diff --stat
(no output — working tree clean relative to commit 516e6dd)
```

## 5. Full Production Build Output (`next build`)

Note: Under the sandbox default `NODE_ENV=development`, Next.js prints a non-standard `NODE_ENV` warning and the container's 794 MB free RAM caused the post-webpack typecheck process to hit OOM (`EXIT:137`). With standard `NODE_ENV=production`, full Next.js compilation, type validation, static page generation, and trace collection completed cleanly with `EXIT:0`:

```
$ NODE_ENV=production PATH="./node_modules/.bin:$PATH" next build ; echo EXIT:$?
   ▲ Next.js 15.5.29
   - Experiments (use with caution):
     · cpus: 1
     ✓ webpackMemoryOptimizations

   Creating an optimized production build ...
 ✓ Compiled successfully in 54s
   Skipping linting
   Checking validity of types ...
   Collecting page data ...
   Generating static pages (0/43) ...
   Generating static pages (10/43) 
   Generating static pages (21/43) 
   Generating static pages (32/43) 
 ✓ Generating static pages (43/43) 
   Finalizing page optimization ...
   Collecting build traces ...

Route (app)                                 Size  First Load JS
┌ ○ /                                    15.1 kB         587 kB
├ ○ /_not-found                            217 B         103 kB
├ ○ /activity                            22.2 kB         510 kB
├ ƒ /api/address-book                      217 B         103 kB
├ ƒ /api/addresses                         217 B         103 kB
├ ƒ /api/addresses/bulk                    217 B         103 kB
├ ƒ /api/addresses/bulk-delete             217 B         103 kB
├ ƒ /api/addresses/check-batch             217 B         103 kB
├ ƒ /api/ai                                217 B         103 kB
├ ƒ /api/alerts                            217 B         103 kB
├ ƒ /api/auth                              217 B         103 kB
├ ƒ /api/auth/logout                       217 B         103 kB
├ ƒ /api/auth/session                      217 B         103 kB
├ ƒ /api/cron/alerts                       217 B         103 kB
├ ƒ /api/explorer                          217 B         103 kB
├ ƒ /api/health                            217 B         103 kB
├ ƒ /api/lists                             217 B         103 kB
├ ƒ /api/market                            217 B         103 kB
├ ƒ /api/market/klines                     862 B         129 kB
├ ƒ /api/market/macro                      217 B         103 kB
├ ƒ /api/portfolio/snapshots               217 B         103 kB
├ ƒ /api/secrets                           217 B         103 kB
├ ƒ /api/secrets/[id]                      217 B         103 kB
├ ƒ /api/secrets/batch                     217 B         103 kB
├ ƒ /api/secrets/bulk                      217 B         103 kB
├ ƒ /api/secrets/status                    217 B         103 kB
├ ƒ /api/settings                          217 B         103 kB
├ ƒ /api/sheet-store                       217 B         103 kB
├ ƒ /api/vanity/matches                    217 B         103 kB
├ ƒ /api/vanity/plans                      217 B         103 kB
├ ƒ /api/vanity/plans/[id]                 217 B         103 kB
├ ƒ /api/vanity/presets                    217 B         103 kB
├ ƒ /api/vanity/runs                       217 B         103 kB
├ ƒ /api/version                           217 B         103 kB
├ ƒ /api/wordlist/progress                 217 B         103 kB
├ ○ /balances                              217 B         103 kB
├ ƒ /login                               2.49 kB         239 kB
├ ○ /markets                             9.95 kB         226 kB
├ ƒ /markets/[symbol]                      183 B         212 kB
├ ○ /recover                             19.5 kB         468 kB
├ ○ /safe-wallet                         15.7 kB         414 kB
├ ○ /settings                            19.4 kB         427 kB
├ ○ /vanity                               134 kB         644 kB
├ ○ /wallets                             79.3 kB         578 kB
└ ○ /wordlist                            6.52 kB         552 kB
+ First Load JS shared by all             103 kB
  ├ chunks/1255-d8a1861c775d9bcc.js      46.3 kB
  ├ chunks/4bd1b696-100b9d70ed49c1.js  54.2 kB
  └ other shared chunks (total)          2.15 kB

ƒ Middleware                             73.8 kB

○  (Static)   prerendered as static content
ƒ  (Dynamic)  server-rendered on demand
EXIT:0
```
