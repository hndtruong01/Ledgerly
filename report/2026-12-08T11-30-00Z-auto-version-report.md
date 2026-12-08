# Auto Build Version Report

Timestamp (UTC): `2026-12-08T11-30-00Z`

## Summary

- Replaced manual/static `package.json` version sourcing with build-time automatic derivation in Vietnam time (`Asia/Ho_Chi_Minh`, `YYYY.MM.DD`) plus 7-char `VERCEL_GIT_COMMIT_SHA` (`dev` locally) and sanitized first-line `VERCEL_GIT_COMMIT_MESSAGE` truncated to 120 characters (`lib/app-version.ts`, `next.config.ts`).
- Exposed `{ ok, version, buildDate, commitSha, releaseNote }` on `GET /api/version` with `Cache-Control: no-store, max-age=0` (`app/api/version/route.ts`).
- Added plain-text `"What's new"` release note display and automatic update badge in `components/layout/header-version-popover.tsx`, wired into `components/layout/header.tsx`.
- Updated `README.md` documenting that **Automatically expose System Environment Variables** must stay enabled on Vercel.
- Note: Workspace is not a `.git` repository; unified diffs below are generated against pre-edit baselines in `/tmp/orig_ver_a/`, plus full listing of new files.

## Changed & Added File Metrics

```
  93 lib/app-version.ts
  22 app/api/version/route.ts
 149 components/layout/header-version-popover.tsx
 226 components/layout/header.tsx
  86 next.config.ts
  32 README.md
 127 scripts/test-auto-version.ts
 735 total
```

### `sha256sum`

```
28ad9a79c2d759b44ebe08b0b1a80e1daf53f8e4736d0e63bd9b5e42563a7f2a  lib/app-version.ts
9ef4454ba2527951d552eecd395792d4111369981539b4965e23929a1023f2c6  app/api/version/route.ts
9d5f8bb4f226e60383cedae3e3335ceb57adbccbbf27d761c29054af0a776dc2  components/layout/header-version-popover.tsx
7294f38f36379e20f06be4ff4c49628c812067d70e54e0477b59ffabfb377ef4  components/layout/header.tsx
e46ac19e554c8daf0d226fa0f7bfee90e89f3556c6e33ba637ccc57bbd07a9f5  next.config.ts
1083ce742aadad6c8f167dacff12e6aed8f96887d23e4a3a93127e18c6811c63  README.md
bf8c65ff4afe5fe4ae51886556019707e1c8c424efc27013fa8745a2deafbcba  scripts/test-auto-version.ts
```

## Unified Diffs (Modified Files)

```diff
--- /tmp/orig_ver_a/next.config.ts	2026-12-08 11:25:59.403393880 +0000
+++ next.config.ts	2026-12-08 11:26:11.257434375 +0000
@@ -1,9 +1,21 @@
-import type {NextConfig} from 'next';
+import type { NextConfig } from 'next'
+import { deriveBuildVersionInfo } from './lib/app-version'
+
+const buildMeta = deriveBuildVersionInfo({
+  commitSha: process.env.VERCEL_GIT_COMMIT_SHA,
+  commitMessage: process.env.VERCEL_GIT_COMMIT_MESSAGE,
+})
 
 const nextConfig: NextConfig = {
   distDir: process.env.NEXT_BUILD_DIR === '.next-verify' ? '.next-verify' : '.next',
   reactStrictMode: true,
   serverExternalPackages: ['mongodb'],
+  env: {
+    NEXT_PUBLIC_BUILD_VERSION: buildMeta.version,
+    NEXT_PUBLIC_BUILD_DATE: buildMeta.buildDate,
+    NEXT_PUBLIC_BUILD_SHA: buildMeta.commitSha,
+    NEXT_PUBLIC_RELEASE_NOTE: buildMeta.releaseNote ?? '',
+  },
   eslint: {
     ignoreDuringBuilds: true,
   },

--- /tmp/orig_ver_a/README.md	2026-12-08 11:25:59.403464976 +0000
+++ README.md	2026-12-08 11:26:13.101983585 +0000
@@ -13,6 +13,10 @@
 
 First-time self-hosters and forkers should follow the step-by-step tutorial in [`docs/SETUP.md`](docs/SETUP.md) (fork & clone, environment variable names, MongoDB, Google Apps Script web app, Vercel deployment, and first-run checklist).
 
+### Automatic Build Version (Vercel System Environment Variables)
+
+Ledgerly derives its displayed build version (`YYYY.MM.DD+<sha>`, using Vietnam time `Asia/Ho_Chi_Minh`) and `"What's new"` release note automatically at build time from Vercel's `VERCEL_GIT_COMMIT_SHA` and first-line `VERCEL_GIT_COMMIT_MESSAGE` (falling back to `dev` with no note locally). On Vercel, keep **Automatically expose System Environment Variables** enabled in **Project Settings → Environment Variables**; author names, emails, and other environment values are never exposed.
+
 ## Updating your fork manually
 
 - **GitHub UI**: Open your fork on GitHub and click **Sync fork** → **Update branch**.

--- /tmp/orig_ver_a/components/layout/header.tsx	2026-12-08 11:25:59.407155371 +0000
+++ components/layout/header.tsx	2026-12-08 11:27:13.710892450 +0000
@@ -7,6 +7,7 @@
 import { ChevronDown, CloudOff, Menu, RefreshCw, TrendingUp, X } from 'lucide-react'
 import { CommandPalette } from '@/components/layout/command-palette'
 import { HeaderGasChip } from '@/components/layout/header-gas-chip'
+import { HeaderVersionPopover } from '@/components/layout/header-version-popover'
 import { fetchMarketDataClient, formatUsdPrice, subscribeMarketSnapshot } from '@/lib/market-client'
 import { useWalletStore } from '@/store/wallets'
 
@@ -18,7 +19,6 @@
   const syncError = useWalletStore((state) => state.syncError)
   const syncWithMongo = useWalletStore((state) => state.syncWithMongo)
   const lastSyncedPathRef = useRef<string | null>(null)
-
   const [ethTicker, setEthTicker] = useState<{ price: number; change24h: number } | null>(null)
   const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false)
   const [moreMenuOpen, setMoreMenuOpen] = useState<boolean>(false)
@@ -177,7 +177,6 @@
 
         <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
           <HeaderGasChip visible={showGasChip} />
-
           {ethTicker && showEthChip && (
             <Link href="/markets/ETH" title="Live ETH/USDT market price" className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-xs font-mono tabular-nums hover:border-slate-700 shrink-0 whitespace-nowrap">
               <TrendingUp className="w-3.5 h-3.5 text-sky-400 shrink-0" />
@@ -191,6 +190,7 @@
           <div ref={baseRightRef} className="flex items-center gap-1.5 sm:gap-2 shrink-0">
             <CommandPalette />
+            <HeaderVersionPopover />
             {syncStatus === 'offline' && (
               <span className="inline-flex items-center gap-1 text-[11px] text-amber-400 whitespace-nowrap shrink-0" title={syncError ?? 'API unreachable; using localStorage offline cache'}>
                 <CloudOff className="w-3.5 h-3.5" /><span className="hidden sm:inline">Offline</span>
```

### Added Files

- `lib/app-version.ts` (93 lines)
- `app/api/version/route.ts` (22 lines)
- `components/layout/header-version-popover.tsx` (149 lines)
- `scripts/test-auto-version.ts` (127 lines)

## Literal `/api/version` Output

Direct route invocation (`GET()` from `app/api/version/route.ts`):

- Status & Header: `200 no-store, max-age=0`
- Local fallback JSON (no Vercel git env vars):
```json
{"ok":true,"version":"2026.12.08+dev","buildDate":"2026.12.08","commitSha":"dev","releaseNote":null}
```
- Simulated Vercel env JSON (`VERCEL_GIT_COMMIT_SHA=9f8e7d6c5b4a32109f8e7d6c5b4a3210abcdef12`, multiline `VERCEL_GIT_COMMIT_MESSAGE`):
```json
{"ok":true,"version":"2026.12.08+9f8e7d6","buildDate":"2026.12.08","commitSha":"9f8e7d6","releaseNote":"chore: inject automatic release version"}
```

## Test Cases & Command Outputs

### `bun run scripts/test-auto-version.ts; echo EXIT:$?`

```
PASS vietnam_timezone_date_format_YYYY_MM_DD
PASS missing_sha_and_message_fallback_dev_and_no_note
PASS short_sha_and_multiline_120_char_truncation
PASS first_line_email_and_whitespace_sanitization
API_VERSION_LOCAL={"ok":true,"version":"2026.12.08+dev","buildDate":"2026.12.08","commitSha":"dev","releaseNote":null}
API_VERSION_VERCEL={"ok":true,"version":"2026.12.08+9f8e7d6","buildDate":"2026.12.08","commitSha":"9f8e7d6","releaseNote":"chore: inject automatic release version"}
PASS api_version_endpoint_shape_headers_and_env_isolation
PASS static_guards_no_package_json_no_html_injection_readme_updated
EXIT:0
```

### `npx tsc --noEmit; echo EXIT:$?`

```
EXIT:0
```

### `npx eslint .; echo EXIT:$?`

```
EXIT:0
```
