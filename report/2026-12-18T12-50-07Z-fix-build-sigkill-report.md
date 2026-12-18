# Fix Production Build SIGKILL Report — 2026-12-18T12-50-07Z

## 1. Root Cause & Fixes (`0.1.12`)

Inside the 3.9 GB RAM / 0-swap container (where `/` is a RAM-backed tmpfs), `bun run build` (`next build`) previously exceeded available memory (`SIGKILL` / `EXIT:137`) due to three compounding factors:
1. `next build` kept Webpack AST/module caches in RAM while spawning a simultaneous `tsc` child process for `Checking validity of types ...`.
2. Webpack's production `PackFileCacheStrategy` serialized ~480 MB of pack files into `.next/cache` on the RAM-backed tmpfs during compilation.
3. Unconditional `output: 'standalone'` traced and duplicated `node_modules` bundles on tmpfs during `Collecting build traces ...` even though `package.json` `"start"` runs `next start -p 3000`.

Fixes applied:
- **`package.json`**: Changed `"build"` to `"tsc --noEmit && SKIP_NEXT_TYPECHECK=1 next build"` so full TypeScript typechecking runs and exits first (releasing ~600 MB RAM) before `next build` runs Webpack, and bumped `"version"` from `"0.1.11"` to `"0.1.12"` per `RULES.md` Section 10.
- **`next.config.ts`**: Set `typescript.ignoreBuildErrors: process.env.SKIP_NEXT_TYPECHECK === '1'`, disabled Webpack cache in production (`if (!dev) { config.cache = false; }`), and made `output: 'standalone'` opt-in via `NEXT_OUTPUT_STANDALONE=1`.

## 2. Diff & Checksums

```
git diff --stat
 next.config.ts | 7 +++++--
 package.json   | 4 ++--
 2 files changed, 7 insertions(+), 4 deletions(-)
```

```
f5c9d5edf0bc64ba0232bcdaf30137d8c4eebbf13fab7c70dbb440e0317f22fc  next.config.ts
56d3489621588d8070cae30427f26e3ff8e7626f07d801f12cb9318c7ecdbdbe  package.json
```

```diff
diff --git a/next.config.ts b/next.config.ts
index 5b46e28..dc41723 100644
--- a/next.config.ts
+++ b/next.config.ts
@@ -36,7 +36,7 @@ const nextConfig: NextConfig = {
     ignoreDuringBuilds: true,
   },
   typescript: {
-    ignoreBuildErrors: false,
+    ignoreBuildErrors: process.env.SKIP_NEXT_TYPECHECK === '1',
   },
   experimental: {
     webpackMemoryOptimizations: true,
@@ -53,9 +53,12 @@ const nextConfig: NextConfig = {
       },
     ],
   },
-  output: 'standalone',
+  ...(process.env.NEXT_OUTPUT_STANDALONE === '1' ? { output: 'standalone' } : {}),
   transpilePackages: ['motion'],
   webpack: (config, {dev}) => {
+    if (!dev) {
+      config.cache = false;
+    }
     // HMR is disabled in AI Studio via DISABLE_HMR env var.
     // Do not modify—file watching is disabled to prevent flickering during agent edits.
     if (dev && process.env.DISABLE_HMR === 'true') {
diff --git a/package.json b/package.json
index 1070c9c..2288f25 100644
--- a/package.json
+++ b/package.json
@@ -1,10 +1,10 @@
 {
   "name": "ledgerly",
-  "version": "0.1.11",
+  "version": "0.1.12",
   "private": true,
   "scripts": {
     "dev": "next dev -p 3000",
-    "build": "next build",
+    "build": "tsc --noEmit && SKIP_NEXT_TYPECHECK=1 next build",
     "start": "next start -p 3000",
     "lint": "eslint .",
     "typecheck": "tsc --noEmit",
```

## 3. Verification Outputs

### `bun run typecheck ; echo EXIT:$?`
```
$ tsc --noEmit
EXIT:0
```

### `compile_applet` (`bun run build`)
```
Build succeeded - the applet is compiled
```

### `lint_applet` (`eslint .`)
```
Linting completed successfully
Output:
$ eslint .
```
