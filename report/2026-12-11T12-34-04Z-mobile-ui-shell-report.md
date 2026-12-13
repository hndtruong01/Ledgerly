# Mobile UI Audit & Fix Report — Shared Shell, Wallets, Dialogs, Toasts & Non-Vanity Pages (360 / 390 / 430 px)

Timestamp (UTC): `2026-12-11T12:34:04Z`

## Environment & Playwright Availability

Playwright / Chromium is **not installed** in this sandbox (`which playwright chromium google-chrome 2>&1; echo PW_EXIT:$?` exited `1` with empty binary paths). Therefore, **no browser screenshots or live DOM bounding-box measurements were executed**, and **no visual pass is claimed**. All findings below come from a static audit of viewport widths (`360px`, `390px`, `430px`), fixed/min widths, `whitespace-nowrap` overflow vectors, tap target heights (`>= 44px`), safe-area bottom-nav clearance, dialog scroll containment (`90dvh`), and `>= 16px` mobile input typography.

---

## Static Audit Before vs After (360 / 390 / 430 px)

### 1. Top Header, Command Palette, Version Popover & Mobile Bottom Navigation
| Area | Before (360 / 390 / 430 px risk) | After |
|---|---|---|
| `app/layout.tsx` | `<main>` used fixed `pb-24 md:pb-10`, risking bottom overlap on iPhone home-indicator viewports above `MobileBottomNav` (`h-16`). Added `overflow-x-clip` safeguard missing. | `<main>` has `pb-[calc(6rem+env(safe-area-inset-bottom,0px))] md:pb-10 overflow-x-clip`. |
| `components/layout/header.tsx` (226 lines) | Row gap `gap-2` tightened at 360px; tablet drawer toggle `p-2` (~36px), Sync button `< 44px`, tablet drawer links `py-2` (`< 44px`) without `max-h` scroll, More menu lacked viewport clamp & 44px items. | Tightened row gap `gap-1.5 sm:gap-3`; drawer trigger `w-11 h-11`; Sync button `min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 justify-center`; More menu `max-w-[calc(100vw-1.5rem)]` + `min-h-[44px]` items; tablet drawer `max-h-[calc(100dvh-4rem)] overflow-y-auto` + `min-h-[44px]` links. |
| `components/layout/header-version-popover.tsx` | Version tag button `< 44px` tall and unconstrained width at 360px; `w-76` (`304px`) popover anchored left near title could extend past right viewport edge at 360px; action buttons `< 44px`. | Trigger `min-h-[44px] sm:min-h-0 max-w-[76px] sm:max-w-none truncate`; popover `max-sm:fixed max-sm:inset-x-3 max-sm:top-16 max-sm:w-auto sm:absolute sm:left-0 sm:mt-1.5 sm:w-76 max-w-[calc(100vw-1.5rem)] max-h-[80dvh] overflow-y-auto`; buttons `min-h-[44px] sm:min-h-0`; `break-all` on `vnBuildTime`. |
| `components/layout/command-palette.tsx` | Trigger button `< 44px`, `<kbd>` shortcut chip consumed header width on 360px; modal `pt-20 p-4` left less room above virtual keyboard and `<input>` had `text-sm` (14px -> iOS zoom). | Trigger `min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 justify-center`; `<kbd>` `hidden sm:inline-block`; overlay `pt-4 sm:pt-20 p-3 sm:p-4`; card `max-h-[calc(100dvh-2rem)] flex flex-col`; input `text-base sm:text-sm`; close & result items `min-h-[44px]`. |
| `components/layout/mobile-bottom-nav.tsx` | More sheet lacked `max-h` scroll & safe-area bottom inset clearance; close & More links `< 44px`. | Sheet `max-h-[82dvh] overflow-y-auto pb-[calc(5rem+env(safe-area-inset-bottom,0px))]`; close button `min-h-[44px] min-w-[44px]`; More links `min-h-[44px]`. |
| `components/ui/portal-address-menu.tsx` | Default 3-dot trigger button `< 44px` (`p-1`); portal menu & submenu buttons `< 44px`. (Containment bounds checked via `scripts/test-portal-menu.ts`). | Trigger `min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center`; menu & submenu buttons `min-h-[44px] sm:min-h-0`. |

### 2. Wallets Page (Table, Lists Dropdown, Detail Drawer, Batch/Selection Bars & Popovers)
| Component | Before (360 / 390 / 430 px risk) | After |
|---|---|---|
| `components/vault/wallets-storage-popover.tsx` | `w-96` (`384px`) popover overflowed 360px viewport (`384 > 360`); Ping/Sync/Migrate buttons `< 44px`. | Clamped `max-sm:fixed max-sm:inset-x-3 max-sm:top-16 max-sm:w-auto sm:w-96 max-w-[calc(100vw-1.5rem)] max-h-[80dvh] overflow-y-auto`; buttons `min-h-[44px] sm:min-h-0`. |
| `components/vault/named-lists-selector.tsx` | `w-64` / `w-60` popovers risked right/bottom edge clipping near viewport borders; triggers, color swatches (`w-3.5 h-3.5`), Save/Close buttons `< 44px`; inputs `< 16px`. | Trigger/buttons `min-h-[44px] sm:min-h-0`; swatches `w-6 h-6 sm:w-3.5 sm:h-3.5`; inputs `text-base sm:text-xs`; viewport-clamped popovers (`max-sm:fixed max-sm:inset-x-3`, `BulkListActionDropdown` above `MobileBottomNav`). |
| `components/vault/vault-list-actions-menu.tsx` & `vault-list-add-menu.tsx` | Popovers could clip horizontally/vertically near edges; menu items & triggers `< 44px`. | Triggers & items `min-h-[44px] sm:min-h-0`; popovers `max-sm:fixed max-sm:inset-x-3 max-sm:top-16 max-sm:w-auto max-h-[78dvh]/[75dvh] overflow-y-auto`. |
| `components/vault/vault-list-filters-popover.tsx` | `max-h-[82vh]` risked clipping under fixed bottom nav; selects/inputs `< 16px` & buttons `< 44px`. | `max-h-[calc(100dvh-5.5rem-env(safe-area-inset-bottom,0px))] sm:max-h-[82vh] max-w-[calc(100vw-1.5rem)]`; inputs `text-base sm:text-xs`; buttons/controls `min-h-[44px] sm:min-h-0`. |
| `components/vault/vault-list-toolbar.tsx` & `vault-list-selection-bar.tsx` | Search input `< 16px` & Filters button `< 44px`; selection bar actions `< 44px` and tight `px-4` on 360px. | Toolbar search `text-base sm:text-xs min-h-[44px] sm:min-h-0`, Filters `min-h-[44px] sm:min-h-0`, `min-w-0 break-words`; selection bar `px-3 sm:px-4`, action buttons `min-h-[44px] sm:min-h-0`. |
| `components/vault/wallets-ownership-tabs-bar.tsx` | Tabs, selects (`< 16px`), history link, Add-to-list button `< 44px`; tight horizontal packing `<lg`. | Full-width wrap on `<lg`, `min-h-[44px] sm:min-h-0` on tabs/controls, `text-base sm:text-xs max-w-[200px]` on selects. |
| `components/vault/wallet-detail-drawer.tsx` | Fixed right drawer (`max-w-lg`) lacked safe-area bottom clearance above `MobileBottomNav`, header could overflow on long address/label, buttons `< 44px`. | `p-3.5 sm:p-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] sm:pb-5`; header `min-w-0 break-words break-all`; Close/Copy/Quick Use/Track buttons `min-h-[44px] sm:min-h-0`. |
| `components/vault/wallet-table-row.tsx` & `wallet-table-row-menu.tsx` | Checkbox, inline label input (`< 16px`), Save/Edit/Copy secret/Check/Copy address controls `< 44px` on touch screens. | Wrapped checkbox / action buttons with `min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0` and `text-base sm:text-xs` on inline edit input. |

### 3. Fixed Toasts, Banners, Dialogs & Modals
| Component | Before (360 / 390 / 430 px risk) | After |
|---|---|---|
| `wallets-tabs-shell.tsx` toasts, `BulkDeleteUndoToast`, `SheetErrorToastHost`, `AutostartCountdownBanner`, `BatchGeneratorResults` toast, `WordlistDirectorySection` toast | `fixed bottom-4 right-4` overlapped the fixed `h-16` (`64px`) `MobileBottomNav` on `<md` screens and lacked horizontal clamping (`left-3 right-3`). | Lifted all fixed bottom toasts/banners to `bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4`, clamped `left-3 right-3 sm:left-auto sm:right-4 max-w-[calc(100vw-1.5rem)]`, `flex-wrap`, and `min-h-[44px] sm:min-h-0` action/dismiss buttons. |
| All Modals (`bulk-delete-dialog.tsx`, `exposure-ledger-modal.tsx`, `qr-code-dialog.tsx`, `storage-limit-banner.tsx` modals, `add-watch-address-dialog.tsx`, `import-private-key-dialog.tsx`, `upload-secrets-dialog.tsx`, `sheet-migration-dialog.tsx`, `copy-address-backup-modal.tsx`, `quick-use-vanity-dialog.tsx`, `ai-explain-modal.tsx`, `prefunding-check-modal.tsx`, `activity-watchlist-dialog.tsx`, `batches-cleanup-bar.tsx` cleanup modal, `check-all-chains-popover.tsx`) | Dialogs lacked `max-h-[90dvh] overflow-y-auto` (or used `vh` / `overflow-hidden` without flex body scroll), had `< 44px` mobile buttons/close icons, `grid-cols-3` / `grid-cols-2` tight on 360px, and `< 16px` mobile inputs causing iOS zoom or keyboard occlusion. | Updated all modals to `p-3 sm:p-4`, `max-h-[90dvh] overflow-y-auto` (or `flex flex-col` + scrollable body), `min-h-[44px] sm:min-h-0` on buttons/close/checkboxes, `text-base sm:text-xs` inputs/selects, `grid-cols-1 sm:grid-cols-*`, and `flex-wrap` headers/footers. |

### 4. Non-Vanity Pages (Balances, Activity, Wordlist, Batches, Address Book, Markets, Login)
| Component | Before (360 / 390 / 430 px risk) | After |
|---|---|---|
| `components/vault/wordlist-controls-card.tsx` & `wordlist-directory-section.tsx` | Fixed `min-w-[260px]`/`285px`/`180px`/`115px`/`165px` controls risked overflow at 360px; sticky Start/Stop obscured bottom nav; 5-col chips & small controls. | Responsive `w-full sm:w-auto sm:min-w-[...]` widths, 3-col Chain grid `<sm`, truncated `formatChip`, sticky bar at `bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:static`, 44px targets & `text-base sm:text-xs` inputs. |
| `components/vault/activity-panel.tsx`, `activity-feed-controls.tsx`, `activity-counterparties-panel.tsx` | Counterparties table wrapper had `overflow-y-auto` instead of `overflow-auto`; tab strip & block depth chips `< 44px` and un-wrapped on 360px. | Tab strip wraps cleanly with `min-h-[44px] sm:min-h-0`; counterparties wrapper uses `overflow-auto` + `min-w-[640px] md:min-w-0`; selects `text-base sm:text-*`; buttons `min-h-[44px]`. |
| `components/vault/balances-table.tsx`, `address-book-table.tsx`, `batches-cleanup-bar.tsx` | `address-book-table` and `batches-cleanup-bar` lacked explicit `min-w-[600px] md:min-w-0` table floors inside `overflow-x-auto` and had `< 44px` mobile buttons; `balances-table` header buttons/selects `< 44px`. | Added `min-w-[600px] md:min-w-0` inside `overflow-x-auto`, upgraded controls & pagination buttons to `min-h-[44px] sm:min-h-0`, selects `text-base sm:text-xs`. |
| `components/markets/market-candlestick-chart.tsx` | Chart pan/zoom/reset buttons were `min-w-[34px] min-h-[34px]` (`< 44px`). (Verified all 6 Markets `<table>` elements already wrap in `overflow-x-auto`). | Chart pan/zoom/reset controls upgraded to `min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0`. |
| `components/vault/site-login-form.tsx` | `#site-passcode` used `text-sm` (`14px`) risking iOS Safari zoom. | Upgraded input to `text-base sm:text-sm` with `min-h-[44px]`. |

---

## Verification Command Outputs

```text
$ which playwright chromium google-chrome 2>&1; echo PW_EXIT:$?
PW_EXIT:1

$ ./node_modules/.bin/tsc --noEmit; echo EXIT:$?
EXIT:0

$ bun run lint; echo EXIT:$?
$ eslint .
EXIT:0

$ bun run scripts/test-portal-menu.ts; echo EXIT:$?
=============================================================================================
PROMPT 169: PORTAL ADDRESS ACTION MENU VIEWPORT CONTAINMENT TEST (375px, 768px, 1280px)
=============================================================================================
[PASS] Last Row at 375x667 (Mobile narrow viewport, anchor near bottom-right)
  Viewport:        375x667 px
  Anchor Rect:     top=618, bottom=646, left=326, right=362
  Menu Placement:  TOP (flipped=true)
  Menu Bounds:     left=150..362 px, top=364..612 px (maxHeight=248 px)
  Viewport Check:  Horizontal [150 >= 8 && 362 <= 367] = true | Vertical [364 >= 8 && 612 <= 659] = true
[PASS] Last Row at 768x1024 (Tablet viewport, anchor at bottom edge)
  Viewport:        768x1024 px
  Anchor Rect:     top=980, bottom=1008, left=718, right=754
  Menu Placement:  TOP (flipped=true)
  Menu Bounds:     left=542..754 px, top=726..974 px (maxHeight=248 px)
  Viewport Check:  Horizontal [542 >= 8 && 754 <= 760] = true | Vertical [726 >= 8 && 974 <= 1016] = true
[PASS] Last Row at 1280x800 (Desktop viewport, anchor at bottom edge)
  Viewport:        1280x800 px
  Anchor Rect:     top=752, bottom=780, left=1224, right=1260
  Menu Placement:  TOP (flipped=true)
  Menu Bounds:     left=1048..1260 px, top=498..746 px (maxHeight=248 px)
  Viewport Check:  Horizontal [1048 >= 8 && 1260 <= 1272] = true | Vertical [498 >= 8 && 746 <= 792] = true
[PASS] Top Row at 1280x800 (Default below placement when space is available)
  Viewport:        1280x800 px
  Anchor Rect:     top=140, bottom=168, left=1224, right=1260
  Menu Placement:  BOTTOM (flipped=false)
  Menu Bounds:     left=1048..1260 px, top=174..422 px (maxHeight=248 px)
  Viewport Check:  Horizontal [1048 >= 8 && 1260 <= 1272] = true | Vertical [174 >= 8 && 422 <= 792] = true
[PASS] Short Viewport 375x220 (Inner scroll cap when viewport height < menu height)
  Viewport:        375x220 px
  Anchor Rect:     top=170, bottom=198, left=330, right=366
  Menu Placement:  TOP (flipped=true)
  Menu Bounds:     left=154..366 px, top=8..164 px (maxHeight=156 px)
  Viewport Check:  Horizontal [154 >= 8 && 366 <= 367] = true | Vertical [8 >= 8 && 164 <= 212] = true
[PASS] Anchor scrolled out of view detection: isAnchorOutOfView=true
=============================================================================================
OVERALL RESULT: ALL VIEWPORT CONTAINMENT TESTS PASSED
=============================================================================================
EXIT:0
```

---

## Literal Diff (45 modified files vs `/tmp/snap_t1`)

```diff
diff -rU 0 /tmp/snap_t1/app/layout.tsx app/layout.tsx
--- /tmp/snap_t1/app/layout.tsx	2026-12-11 12:00:47.596989459 +0000
+++ app/layout.tsx	2026-12-11 12:25:00.825869783 +0000
@@ -26 +26 @@
-        <main className="mx-auto max-w-7xl px-3 sm:px-6 py-4 pb-24 md:pb-10">
+        <main className="mx-auto max-w-7xl px-3 sm:px-6 py-4 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] md:pb-10 overflow-x-clip">
diff -rU 0 /tmp/snap_t1/components/layout/command-palette.tsx components/layout/command-palette.tsx
--- /tmp/snap_t1/components/layout/command-palette.tsx	2026-12-11 12:00:47.794666249 +0000
+++ components/layout/command-palette.tsx	2026-12-11 12:25:19.725953556 +0000
@@ -128 +128 @@
-        className="inline-flex items-center gap-2 px-2.5 py-1.5 text-xs text-slate-300 bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-md cursor-pointer"
+        className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-2.5 py-1.5 text-xs text-slate-300 bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-md cursor-pointer"
@@ -133 +133 @@
-        <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-950 border border-slate-800 rounded text-slate-400">Ctrl+K</kbd>
+        <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono bg-slate-950 border border-slate-800 rounded text-slate-400">Ctrl+K</kbd>
@@ -137,3 +137,3 @@
-        <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/80 backdrop-blur-xs pt-20 p-4" onClick={() => setOpen(false)}>
-          <div className="w-full max-w-xl rounded-lg border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
-            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-800">
+        <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/80 backdrop-blur-xs pt-4 sm:pt-20 p-3 sm:p-4" onClick={() => setOpen(false)}>
+          <div className="w-full max-w-xl max-h-[calc(100dvh-2rem)] flex flex-col rounded-lg border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
+            <div className="flex items-center gap-2.5 px-3 sm:px-4 py-2.5 sm:py-3 border-b border-slate-800 shrink-0">
@@ -147 +147 @@
-                className="w-full bg-transparent text-sm text-slate-100 placeholder-slate-500 focus:outline-none font-mono"
+                className="w-full bg-transparent text-base sm:text-sm text-slate-100 placeholder-slate-500 focus:outline-none font-mono"
@@ -149 +149 @@
-              <button type="button" onClick={() => setOpen(false)} className="text-slate-400 hover:text-slate-200 cursor-pointer">
+              <button type="button" onClick={() => setOpen(false)} aria-label="Close search" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center text-slate-400 hover:text-slate-200 cursor-pointer shrink-0">
@@ -155 +155 @@
-              <div className="px-4 py-2 bg-sky-950/50 border-b border-sky-500/30 text-xs font-mono text-sky-300 flex items-center gap-2">
+              <div className="px-4 py-2 bg-sky-950/50 border-b border-sky-500/30 text-xs font-mono text-sky-300 flex items-center gap-2 shrink-0">
@@ -170 +170 @@
-                    className="w-full px-4 py-2.5 text-left hover:bg-slate-800/70 flex items-center justify-between gap-3 cursor-pointer"
+                    className="w-full min-h-[44px] px-4 py-2.5 text-left hover:bg-slate-800/70 flex items-center justify-between gap-3 cursor-pointer"
diff -rU 0 /tmp/snap_t1/components/layout/header.tsx components/layout/header.tsx
--- /tmp/snap_t1/components/layout/header.tsx	2026-12-11 12:00:46.922601878 +0000
+++ components/layout/header.tsx	2026-12-11 12:25:09.664925894 +0000
@@ -126 +126 @@
-      <div ref={rowRef} className="max-w-7xl mx-auto px-3 sm:px-6 py-2 sm:py-3 flex items-center justify-between gap-2 sm:gap-3">
+      <div ref={rowRef} className="max-w-7xl mx-auto px-3 sm:px-6 py-2 sm:py-3 flex items-center justify-between gap-1.5 sm:gap-3">
@@ -134 +134 @@
-            className="hidden md:inline-flex lg:hidden items-center justify-center w-9 h-9 rounded-lg border border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800 cursor-pointer shrink-0"
+            className="hidden md:inline-flex lg:hidden items-center justify-center w-11 h-11 rounded-lg border border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800 cursor-pointer shrink-0"
@@ -167 +167 @@
-                <div role="menu" className="wallets-popover-enter absolute right-0 mt-1.5 w-44 rounded-lg border border-slate-700 bg-slate-900 py-1.5 shadow-xl z-40">
+                <div role="menu" className="wallets-popover-enter absolute right-0 mt-1.5 w-44 max-w-[calc(100vw-1.5rem)] rounded-lg border border-slate-700 bg-slate-900 py-1.5 shadow-xl z-40">
@@ -169 +169 @@
-                    <Link key={item.href} href={item.href} role="menuitem" onClick={() => setMoreMenuOpen(false)} className={`block px-3.5 py-2 text-xs font-medium transition-colors ${item.active ? 'bg-sky-500/15 text-sky-300 font-semibold' : 'text-slate-200 hover:bg-slate-800'}`}>
+                    <Link key={item.href} href={item.href} role="menuitem" onClick={() => setMoreMenuOpen(false)} className={`flex items-center min-h-[44px] lg:min-h-0 px-3.5 py-2 text-xs font-medium transition-colors ${item.active ? 'bg-sky-500/15 text-sky-300 font-semibold' : 'text-slate-200 hover:bg-slate-800'}`}>
@@ -203 +203 @@
-              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
+              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
@@ -214 +214 @@
-        <div className="hidden md:block lg:hidden border-t border-slate-800 bg-slate-950 px-3 py-3 space-y-2">
+        <div className="hidden md:block lg:hidden border-t border-slate-800 bg-slate-950 px-3 py-3 space-y-2 max-h-[calc(100dvh-4rem)] overflow-y-auto">
@@ -217 +217 @@
-              <Link key={item.href} href={item.href} onClick={() => setMobileMenuOpen(false)} className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-semibold border transition-colors ${item.active ? 'bg-sky-400/15 border-sky-400 text-sky-300' : 'bg-slate-900/70 border-slate-800 text-slate-200 hover:bg-slate-800'}`}>
+              <Link key={item.href} href={item.href} onClick={() => setMobileMenuOpen(false)} className={`flex items-center justify-between min-h-[44px] px-3 py-2.5 rounded-lg text-xs font-semibold border transition-colors ${item.active ? 'bg-sky-400/15 border-sky-400 text-sky-300' : 'bg-slate-900/70 border-slate-800 text-slate-200 hover:bg-slate-800'}`}>
diff -rU 0 /tmp/snap_t1/components/layout/header-version-popover.tsx components/layout/header-version-popover.tsx
--- /tmp/snap_t1/components/layout/header-version-popover.tsx	2026-12-11 12:00:47.105984188 +0000
+++ components/layout/header-version-popover.tsx	2026-12-11 12:25:16.904472929 +0000
@@ -60 +60 @@
-        className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-mono rounded-md border transition-colors max-w-[78px] sm:max-w-none truncate whitespace-nowrap cursor-pointer ${
+        className={`inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2 py-0.5 text-[10px] sm:text-[11px] font-mono rounded-md border transition-colors max-w-[76px] sm:max-w-none truncate whitespace-nowrap cursor-pointer ${
@@ -74 +74 @@
-          className="wallets-popover-enter absolute left-0 mt-1.5 w-76 max-w-[calc(100vw-1.5rem)] rounded-lg border border-slate-700 bg-slate-900 p-3.5 shadow-2xl z-50 space-y-3 text-xs"
+          className="wallets-popover-enter max-sm:fixed max-sm:inset-x-3 max-sm:top-16 max-sm:w-auto sm:absolute sm:left-0 sm:mt-1.5 sm:w-76 max-w-[calc(100vw-1.5rem)] max-h-[80dvh] overflow-y-auto rounded-lg border border-slate-700 bg-slate-900 p-3.5 shadow-2xl z-50 space-y-3 text-xs"
@@ -77 +77 @@
-            <div>
+            <div className="min-w-0">
@@ -79 +79 @@
-              <div className="font-mono text-[11px] text-sky-300">v{localInfo.version}</div>
+              <div className="font-mono text-[11px] text-sky-300 truncate">v{localInfo.version}</div>
@@ -81 +81 @@
-            <button type="button" onClick={() => void handleCopy()} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 bg-slate-950 text-[11px] font-mono text-slate-200 hover:bg-slate-800 cursor-pointer shrink-0">
+            <button type="button" onClick={() => void handleCopy()} className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2 py-1 rounded border border-slate-700 bg-slate-950 text-[11px] font-mono text-slate-200 hover:bg-slate-800 cursor-pointer shrink-0">
@@ -97 +97 @@
-                    <button type="button" onClick={() => setConfirmingReload(false)} className="flex-1 py-1 rounded border border-slate-700 bg-slate-950 text-[11px] text-slate-200 hover:bg-slate-800 cursor-pointer">
+                    <button type="button" onClick={() => setConfirmingReload(false)} className="flex-1 min-h-[44px] sm:min-h-0 py-1 rounded border border-slate-700 bg-slate-950 text-[11px] text-slate-200 hover:bg-slate-800 cursor-pointer">
@@ -100 +100 @@
-                    <button type="button" onClick={() => window.location.reload()} className="flex-1 py-1 rounded bg-rose-500 text-slate-950 font-semibold text-[11px] hover:bg-rose-400 cursor-pointer">
+                    <button type="button" onClick={() => window.location.reload()} className="flex-1 min-h-[44px] sm:min-h-0 py-1 rounded bg-rose-500 text-slate-950 font-semibold text-[11px] hover:bg-rose-400 cursor-pointer">
@@ -106 +106 @@
-                <button type="button" onClick={handleReloadClick} className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded bg-amber-400 text-slate-950 font-semibold text-xs hover:bg-amber-300 cursor-pointer">
+                <button type="button" onClick={handleReloadClick} className="w-full min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 py-1.5 rounded bg-amber-400 text-slate-950 font-semibold text-xs hover:bg-amber-300 cursor-pointer">
@@ -117 +117 @@
-            <div className="flex items-center justify-between gap-2"><dt className="text-slate-400">Build time (VN)</dt><dd className="font-mono text-slate-200 text-right">{vnBuildTime}</dd></div>
+            <div className="flex items-center justify-between gap-2"><dt className="text-slate-400">Build time (VN)</dt><dd className="font-mono text-slate-200 text-right break-all">{vnBuildTime}</dd></div>
@@ -121 +121 @@
-            <button type="button" disabled={checking} onClick={() => void checkNow()} className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded border border-slate-700 bg-slate-950 text-[11px] font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 cursor-pointer">
+            <button type="button" disabled={checking} onClick={() => void checkNow()} className="w-full min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded border border-slate-700 bg-slate-950 text-[11px] font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 cursor-pointer">
diff -rU 0 /tmp/snap_t1/components/layout/mobile-bottom-nav.tsx components/layout/mobile-bottom-nav.tsx
--- /tmp/snap_t1/components/layout/mobile-bottom-nav.tsx	2026-12-11 12:00:47.002172354 +0000
+++ components/layout/mobile-bottom-nav.tsx	2026-12-11 12:25:21.850021843 +0000
@@ -54 +54 @@
-            className="w-full rounded-t-2xl border-t border-slate-700 bg-slate-900 p-4 pb-[calc(5rem+env(safe-area-inset-bottom))] shadow-2xl space-y-3"
+            className="w-full max-h-[82dvh] overflow-y-auto rounded-t-2xl border-t border-slate-700 bg-slate-900 p-4 pb-[calc(5rem+env(safe-area-inset-bottom,0px))] shadow-2xl space-y-3"
@@ -72 +72 @@
-                className="p-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-400 hover:text-white cursor-pointer"
+                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-400 hover:text-white cursor-pointer"
@@ -121 +121 @@
-                  className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs font-semibold transition-colors ${
+                  className={`flex items-center gap-2.5 min-h-[44px] p-3 rounded-xl border text-xs font-semibold transition-colors ${
@@ -134 +134 @@
-                  className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs font-semibold transition-colors ${
+                  className={`flex items-center gap-2.5 min-h-[44px] p-3 rounded-xl border text-xs font-semibold transition-colors ${
@@ -147 +147 @@
-                  className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs font-semibold transition-colors ${
+                  className={`flex items-center gap-2.5 min-h-[44px] p-3 rounded-xl border text-xs font-semibold transition-colors ${
@@ -160 +160 @@
-                  className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs font-semibold transition-colors ${
+                  className={`flex items-center gap-2.5 min-h-[44px] p-3 rounded-xl border text-xs font-semibold transition-colors ${
diff -rU 0 /tmp/snap_t1/components/markets/market-candlestick-chart.tsx components/markets/market-candlestick-chart.tsx
--- /tmp/snap_t1/components/markets/market-candlestick-chart.tsx	2026-12-11 12:00:47.771856460 +0000
+++ components/markets/market-candlestick-chart.tsx	2026-12-11 12:25:26.463543058 +0000
@@ -108,6 +108,6 @@
-          <div className="flex items-center gap-1">
-            <button type="button" onClick={() => shiftLogicalRange(-12, 1)} title="Pan Left" className="min-w-[34px] min-h-[34px] sm:min-w-0 sm:min-h-0 p-1.5 flex items-center justify-center rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><ChevronLeft className="w-3.5 h-3.5" /></button>
-            <button type="button" onClick={() => shiftLogicalRange(12, 1)} title="Pan Right" className="min-w-[34px] min-h-[34px] sm:min-w-0 sm:min-h-0 p-1.5 flex items-center justify-center rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><ChevronRight className="w-3.5 h-3.5" /></button>
-            <button type="button" onClick={() => shiftLogicalRange(0, 0.75)} title="Zoom In" className="min-w-[34px] min-h-[34px] sm:min-w-0 sm:min-h-0 p-1.5 flex items-center justify-center rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><ZoomIn className="w-3.5 h-3.5" /></button>
-            <button type="button" onClick={() => shiftLogicalRange(0, 1.35)} title="Zoom Out" className="min-w-[34px] min-h-[34px] sm:min-w-0 sm:min-h-0 p-1.5 flex items-center justify-center rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><ZoomOut className="w-3.5 h-3.5" /></button>
-            <button type="button" onClick={() => mainChartRef.current?.timeScale().fitContent()} title="Reset View" className="min-w-[34px] min-h-[34px] sm:min-w-0 sm:min-h-0 p-1.5 flex items-center justify-center rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><RotateCcw className="w-3.5 h-3.5" /></button>
+          <div className="flex flex-wrap items-center gap-1">
+            <button type="button" onClick={() => shiftLogicalRange(-12, 1)} title="Pan Left" className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 flex items-center justify-center rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><ChevronLeft className="w-3.5 h-3.5" /></button>
+            <button type="button" onClick={() => shiftLogicalRange(12, 1)} title="Pan Right" className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 flex items-center justify-center rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><ChevronRight className="w-3.5 h-3.5" /></button>
+            <button type="button" onClick={() => shiftLogicalRange(0, 0.75)} title="Zoom In" className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 flex items-center justify-center rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><ZoomIn className="w-3.5 h-3.5" /></button>
+            <button type="button" onClick={() => shiftLogicalRange(0, 1.35)} title="Zoom Out" className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 flex items-center justify-center rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><ZoomOut className="w-3.5 h-3.5" /></button>
+            <button type="button" onClick={() => mainChartRef.current?.timeScale().fitContent()} title="Reset View" className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 flex items-center justify-center rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><RotateCcw className="w-3.5 h-3.5" /></button>
diff -rU 0 /tmp/snap_t1/components/ui/portal-address-menu.tsx components/ui/portal-address-menu.tsx
--- /tmp/snap_t1/components/ui/portal-address-menu.tsx	2026-12-11 12:00:47.607133229 +0000
+++ components/ui/portal-address-menu.tsx	2026-12-11 12:25:26.052721923 +0000
@@ -177 +177 @@
-          'p-1 text-slate-300 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer'
+          'min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-300 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer'
@@ -204 +204 @@
-              const baseClass = `w-full px-3 py-1.5 flex items-center gap-2 text-left transition-colors focus:bg-slate-800 focus:outline-none ${toneClass} ${
+              const baseClass = `w-full min-h-[44px] sm:min-h-0 px-3 py-1.5 flex items-center gap-2 text-left transition-colors focus:bg-slate-800 focus:outline-none ${toneClass} ${
@@ -292 +292 @@
-                            className={`w-full px-2.5 py-1.5 flex items-center gap-2 text-left text-[11px] transition-colors focus:bg-slate-800 focus:outline-none ${childTone} ${
+                            className={`w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 flex items-center gap-2 text-left text-[11px] transition-colors focus:bg-slate-800 focus:outline-none ${childTone} ${
diff -rU 0 /tmp/snap_t1/components/vault/activity-counterparties-panel.tsx components/vault/activity-counterparties-panel.tsx
--- /tmp/snap_t1/components/vault/activity-counterparties-panel.tsx	2026-12-11 12:00:47.751798965 +0000
+++ components/vault/activity-counterparties-panel.tsx	2026-12-11 12:28:08.488312794 +0000
@@ -80 +80 @@
-            <button type="button" onClick={toggleSelectAll} className="px-2 py-1 rounded text-[11px] font-mono bg-slate-950 border border-slate-800 text-slate-200 hover:bg-slate-800 cursor-pointer">
+            <button type="button" onClick={toggleSelectAll} className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded text-[11px] font-mono bg-slate-950 border border-slate-800 text-slate-200 hover:bg-slate-800 cursor-pointer">
@@ -85 +85 @@
-            <button type="button" onClick={handleWatchSelected} className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30 cursor-pointer">
+            <button type="button" onClick={handleWatchSelected} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 sm:px-2 py-1 rounded text-[11px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30 cursor-pointer">
@@ -90 +90 @@
-            <button type="button" onClick={() => onSelectCounterparty(null)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-mono bg-sky-500/20 text-sky-300 border border-sky-500/40 hover:bg-sky-500/30 cursor-pointer">
+            <button type="button" onClick={() => onSelectCounterparty(null)} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-mono bg-sky-500/20 text-sky-300 border border-sky-500/40 hover:bg-sky-500/30 cursor-pointer">
@@ -100,2 +100,2 @@
-        <div className="max-h-72 overflow-y-auto">
-          <table className="w-full text-left text-xs font-mono border-collapse">
+        <div className="max-h-72 overflow-auto">
+          <table className="w-full min-w-[640px] md:min-w-0 text-left text-xs font-mono border-collapse">
@@ -136 +136 @@
-                        <button type="button" onClick={() => onCopyAddress(cp.address)} title="Copy address" className="p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer">
+                        <button type="button" onClick={() => onCopyAddress(cp.address)} title="Copy address" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer">
@@ -149 +149 @@
-                      <button type="button" disabled={isTracked} onClick={() => onAddToWatchlist(cp.address)} className="inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-sans font-semibold bg-slate-900 border border-slate-700 text-slate-200 hover:bg-slate-800 disabled:opacity-45 cursor-pointer">
+                      <button type="button" disabled={isTracked} onClick={() => onAddToWatchlist(cp.address)} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 sm:px-2 py-1 rounded text-[10px] font-sans font-semibold bg-slate-900 border border-slate-700 text-slate-200 hover:bg-slate-800 disabled:opacity-45 cursor-pointer whitespace-nowrap">
diff -rU 0 /tmp/snap_t1/components/vault/activity-feed-controls.tsx components/vault/activity-feed-controls.tsx
--- /tmp/snap_t1/components/vault/activity-feed-controls.tsx	2026-12-11 12:00:47.270851970 +0000
+++ components/vault/activity-feed-controls.tsx	2026-12-11 12:32:06.178829143 +0000
@@ -47 +47 @@
-            className="flex-1 sm:flex-none bg-slate-950 border border-slate-700 text-slate-200 text-xs rounded-md px-2.5 py-2 sm:py-1.5 focus:outline-none focus:ring-1 focus:ring-sky-500"
+            className="flex-1 sm:flex-none min-h-[44px] sm:min-h-0 bg-slate-950 border border-slate-700 text-slate-200 text-base sm:text-xs rounded-md px-2.5 py-2 sm:py-1.5 focus:outline-none focus:ring-1 focus:ring-sky-500"
@@ -60 +60 @@
-            className={`flex-1 sm:flex-none justify-center inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
+            className={`flex-1 sm:flex-none min-h-[44px] sm:min-h-0 justify-center inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
@@ -75 +75 @@
-            className="flex-1 sm:flex-none justify-center inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer disabled:opacity-50"
+            className="flex-1 sm:flex-none min-h-[44px] sm:min-h-0 justify-center inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer disabled:opacity-50"
@@ -84 +84 @@
-        <div className="flex items-center gap-1.5">
+        <div className="flex flex-wrap items-center gap-1.5">
@@ -91 +91 @@
-              className={`px-2.5 py-1 sm:px-2 sm:py-0.5 rounded text-[11px] font-mono cursor-pointer ${
+              className={`min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-2.5 py-1 sm:px-2 sm:py-0.5 rounded text-[11px] font-mono cursor-pointer ${
@@ -106 +106 @@
-            className="bg-slate-950 border border-slate-700 text-slate-200 text-[11px] rounded px-2 py-1.5 sm:py-1"
+            className="min-h-[44px] sm:min-h-0 bg-slate-950 border border-slate-700 text-slate-200 text-base sm:text-[11px] rounded px-2 py-1.5 sm:py-1"
@@ -122 +122 @@
-            className="bg-slate-950 border border-slate-700 text-slate-200 text-[11px] rounded px-2 py-1.5 sm:py-1"
+            className="min-h-[44px] sm:min-h-0 bg-slate-950 border border-slate-700 text-slate-200 text-base sm:text-[11px] rounded px-2 py-1.5 sm:py-1"
@@ -130 +130 @@
-        <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer py-0.5">
+        <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-slate-300 cursor-pointer py-0.5">
@@ -135 +135 @@
-        <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer py-0.5">
+        <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-slate-300 cursor-pointer py-0.5">
diff -rU 0 /tmp/snap_t1/components/vault/activity-panel.tsx components/vault/activity-panel.tsx
--- /tmp/snap_t1/components/vault/activity-panel.tsx	2026-12-11 12:00:47.666912835 +0000
+++ components/vault/activity-panel.tsx	2026-12-11 12:32:42.788700100 +0000
@@ -59 +59 @@
-        <div className="flex flex-wrap items-center gap-2.5">
+        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
@@ -61 +61 @@
-          <div className="inline-flex p-1 rounded-lg bg-slate-900 border border-slate-800">
+          <div className="inline-flex flex-wrap p-1 rounded-lg bg-slate-900 border border-slate-800 max-w-full">
@@ -65 +65 @@
-              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
+              className={`min-h-[44px] sm:min-h-0 inline-flex items-center gap-2 px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
@@ -75 +75 @@
-              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
+              className={`min-h-[44px] sm:min-h-0 inline-flex items-center gap-2 px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
@@ -85 +85 @@
-              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
+              className={`min-h-[44px] sm:min-h-0 inline-flex items-center gap-2 px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
diff -rU 0 /tmp/snap_t1/components/vault/activity-watchlist-dialog.tsx components/vault/activity-watchlist-dialog.tsx
--- /tmp/snap_t1/components/vault/activity-watchlist-dialog.tsx	2026-12-11 12:00:47.823476543 +0000
+++ components/vault/activity-watchlist-dialog.tsx	2026-12-11 12:31:50.375178977 +0000
@@ -97,3 +97,3 @@
-    <div role="dialog" aria-modal="true" aria-label="Add selected addresses to Watchlist" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4">
-      <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-4 shadow-2xl space-y-3 text-xs">
-        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
+    <div role="dialog" aria-modal="true" aria-label="Add selected addresses to Watchlist" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4">
+      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-4 shadow-2xl space-y-3 text-xs">
+        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
@@ -101 +101 @@
-          <button type="button" disabled={isSaving} onClick={onClose} className="p-1 text-slate-400 hover:text-white cursor-pointer disabled:opacity-50"><X className="w-4 h-4" /></button>
+          <button type="button" disabled={isSaving} onClick={onClose} aria-label="Close watchlist dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-white cursor-pointer disabled:opacity-50 shrink-0"><X className="w-4 h-4" /></button>
@@ -118 +118 @@
-            <select value={selectedListId} onChange={(e) => setSelectedListId(e.target.value)} className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100">
+            <select value={selectedListId} onChange={(e) => setSelectedListId(e.target.value)} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-base sm:text-xs text-slate-100">
@@ -122,2 +122,2 @@
-          <label className="space-y-1"><span className="text-slate-300">Label Prefix</span><input type="text" value={labelPrefix} onChange={(e) => setLabelPrefix(e.target.value)} className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100 font-mono" /></label>
-          <label className="space-y-1"><span className="text-slate-300">Group / Batch Tag</span><input type="text" value={batchTag} onChange={(e) => setBatchTag(e.target.value)} className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100 font-mono" /></label>
+          <label className="space-y-1"><span className="text-slate-300">Label Prefix</span><input type="text" value={labelPrefix} onChange={(e) => setLabelPrefix(e.target.value)} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-base sm:text-xs text-slate-100 font-mono" /></label>
+          <label className="space-y-1"><span className="text-slate-300">Group / Batch Tag</span><input type="text" value={batchTag} onChange={(e) => setBatchTag(e.target.value)} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-base sm:text-xs text-slate-100 font-mono" /></label>
@@ -125 +125 @@
-        <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
+        <label className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 text-xs text-slate-300 cursor-pointer">
@@ -129 +129 @@
-        <label className="block space-y-1"><span className="text-slate-300">Optional Note</span><input type="text" value={noteInput} onChange={(e) => setNoteInput(e.target.value)} placeholder="e.g. Counterparties from block scan" className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100" /></label>
+        <label className="block space-y-1"><span className="text-slate-300">Optional Note</span><input type="text" value={noteInput} onChange={(e) => setNoteInput(e.target.value)} placeholder="e.g. Counterparties from block scan" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-base sm:text-xs text-slate-100" /></label>
@@ -136,3 +136,3 @@
-        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
-          <button type="button" disabled={isSaving} onClick={onClose} className="px-3 py-1.5 rounded border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer disabled:opacity-50">Cancel</button>
-          <button type="button" disabled={isSaving || validAddresses.length === 0} onClick={() => void handleConfirmAddWatchlist()} className="px-3.5 py-1.5 rounded bg-amber-400 text-slate-950 font-semibold hover:bg-amber-300 disabled:opacity-50 cursor-pointer">
+        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
+          <button type="button" disabled={isSaving} onClick={onClose} className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer disabled:opacity-50">Cancel</button>
+          <button type="button" disabled={isSaving || validAddresses.length === 0} onClick={() => void handleConfirmAddWatchlist()} className="min-h-[44px] sm:min-h-0 px-3.5 py-1.5 rounded bg-amber-400 text-slate-950 font-semibold hover:bg-amber-300 disabled:opacity-50 cursor-pointer">
diff -rU 0 /tmp/snap_t1/components/vault/address-book-table.tsx components/vault/address-book-table.tsx
--- /tmp/snap_t1/components/vault/address-book-table.tsx	2026-12-11 12:00:47.876444705 +0000
+++ components/vault/address-book-table.tsx	2026-12-11 12:32:38.331157642 +0000
@@ -58 +58 @@
-      <table className="w-full text-left border-collapse text-xs">
+      <table className="w-full min-w-[600px] md:min-w-0 text-left border-collapse text-xs">
@@ -108,2 +108,2 @@
-                    <button type="button" onClick={() => onShowQr({ address: e.address, label: e.label })} className="p-1.5 text-slate-300 hover:text-sky-300 hover:bg-slate-800 rounded cursor-pointer" title="Show QR Code"><QrCode className="w-3.5 h-3.5" /></button>
-                    <button type="button" onClick={() => onDeleteEntry(e.id)} className="p-1.5 text-rose-400 hover:bg-rose-950/50 rounded cursor-pointer" title="Delete entry"><Trash2 className="w-3.5 h-3.5" /></button>
+                    <button type="button" onClick={() => onShowQr({ address: e.address, label: e.label })} className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1.5 text-slate-300 hover:text-sky-300 hover:bg-slate-800 rounded cursor-pointer" title="Show QR Code"><QrCode className="w-3.5 h-3.5" /></button>
+                    <button type="button" onClick={() => onDeleteEntry(e.id)} className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1.5 text-rose-400 hover:bg-rose-950/50 rounded cursor-pointer" title="Delete entry"><Trash2 className="w-3.5 h-3.5" /></button>
@@ -120,2 +120,2 @@
-          <button type="button" disabled={safePage <= 1} onClick={onPrevPage} className="inline-flex items-center gap-1 px-2 py-1 bg-slate-900 border border-slate-800 rounded text-slate-200 disabled:opacity-40 cursor-pointer"><ChevronLeft className="w-3.5 h-3.5" /><span>Prev</span></button>
-          <button type="button" disabled={safePage >= totalPages} onClick={onNextPage} className="inline-flex items-center gap-1 px-2 py-1 bg-slate-900 border border-slate-800 rounded text-slate-200 disabled:opacity-40 cursor-pointer"><span>Next</span><ChevronRight className="w-3.5 h-3.5" /></button>
+          <button type="button" disabled={safePage <= 1} onClick={onPrevPage} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 border border-slate-800 rounded text-slate-200 disabled:opacity-40 cursor-pointer"><ChevronLeft className="w-3.5 h-3.5" /><span>Prev</span></button>
+          <button type="button" disabled={safePage >= totalPages} onClick={onNextPage} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 border border-slate-800 rounded text-slate-200 disabled:opacity-40 cursor-pointer"><span>Next</span><ChevronRight className="w-3.5 h-3.5" /></button>
diff -rU 0 /tmp/snap_t1/components/vault/add-watch-address-dialog.tsx components/vault/add-watch-address-dialog.tsx
--- /tmp/snap_t1/components/vault/add-watch-address-dialog.tsx	2026-12-11 12:00:47.641597962 +0000
+++ components/vault/add-watch-address-dialog.tsx	2026-12-11 12:30:11.379730849 +0000
@@ -167,5 +167,5 @@
-    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4" role="dialog" aria-modal="true" aria-labelledby="add-watch-dialog-title">
-      <div className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-lg shadow-2xl overflow-hidden">
-        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-950/60">
-          <div className="flex items-center gap-2">
-            <ShieldCheck className="w-4 h-4 text-sky-400" />
+    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="add-watch-dialog-title">
+      <div className="w-full max-w-2xl max-h-[90dvh] flex flex-col bg-slate-900 border border-slate-700 rounded-lg shadow-2xl overflow-hidden">
+        <div className="flex items-center justify-between px-4 sm:px-5 py-3 sm:py-4 border-b border-slate-800 bg-slate-950/60 shrink-0">
+          <div className="flex flex-wrap items-center gap-2 min-w-0">
+            <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
@@ -175 +175 @@
-          <button type="button" onClick={onClose} aria-label="Close dialog" className="wallets-btn-press p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer"><X className="w-4 h-4" /></button>
+          <button type="button" onClick={onClose} aria-label="Close dialog" className="wallets-btn-press min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
@@ -178 +178 @@
-        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
+        <div className="p-4 sm:p-5 space-y-4 flex-1 overflow-y-auto">
@@ -180,3 +180,3 @@
-            <div className="inline-flex p-1 bg-slate-950 border border-slate-800 rounded-md">
-              <button type="button" onClick={() => setTab('single')} className={`wallets-btn-press px-3 py-1 text-xs font-medium rounded cursor-pointer ${tab === 'single' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}>Single Address</button>
-              <button type="button" onClick={() => setTab('bulk')} className={`wallets-btn-press px-3 py-1 text-xs font-medium rounded cursor-pointer ${tab === 'bulk' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}>Bulk Paste / CSV (max {MAX_BULK_WATCH_LINES})</button>
+            <div className="inline-flex flex-wrap p-1 bg-slate-950 border border-slate-800 rounded-md w-full sm:w-auto">
+              <button type="button" onClick={() => setTab('single')} className={`wallets-btn-press flex-1 sm:flex-none min-h-[44px] sm:min-h-0 px-3 py-1 text-xs font-medium rounded cursor-pointer ${tab === 'single' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}>Single Address</button>
+              <button type="button" onClick={() => setTab('bulk')} className={`wallets-btn-press flex-1 sm:flex-none min-h-[44px] sm:min-h-0 px-3 py-1 text-xs font-medium rounded cursor-pointer ${tab === 'bulk' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}>Bulk Paste / CSV (max {MAX_BULK_WATCH_LINES})</button>
@@ -185 +185 @@
-              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
+              <label className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 text-xs text-slate-300 cursor-pointer">
@@ -189 +189 @@
-              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
+              <label className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 text-xs text-slate-300 cursor-pointer">
@@ -199 +199 @@
-              <select value={chain} onChange={(e) => setChain(e.target.value)} className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100">
+              <select value={chain} onChange={(e) => setChain(e.target.value)} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100">
@@ -211 +211 @@
-                className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100"
+                className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100"
@@ -218 +218 @@
-              <input type="text" value={sourcePrefix} onChange={(e) => setSourcePrefix(writeSourcePrefix('add', e.target.value))} placeholder="A- (clear to omit)" className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100" />
+              <input type="text" value={sourcePrefix} onChange={(e) => setSourcePrefix(writeSourcePrefix('add', e.target.value))} placeholder="A- (clear to omit)" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100" />
@@ -222 +222 @@
-              <input type="text" value={tag} onChange={(e) => setTag(e.target.value)} placeholder="e.g. Watch, Treasury" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
+              <input type="text" value={tag} onChange={(e) => setTag(e.target.value)} placeholder="e.g. Watch, Treasury" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
@@ -226 +226 @@
-              <input type="text" value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} placeholder="e.g. cold, multisig" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
+              <input type="text" value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} placeholder="e.g. cold, multisig" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
@@ -231 +231 @@
-            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded border border-sky-500/30 bg-sky-950/30 text-xs font-mono text-sky-200">
+            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded border border-sky-500/30 bg-sky-950/30 text-xs font-mono text-sky-200">
@@ -244 +244 @@
-                <div className="flex items-center justify-between mb-1">
+                <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
@@ -248 +248 @@
-                <input type="text" value={singleAddress} onChange={(e) => setSingleAddress(e.target.value)} placeholder={isBitcoin ? 'bc1q... / bc1p... / 3... / 1...' : '0x...'} spellCheck={false} className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100 focus:outline-none focus:border-sky-500" />
+                <input type="text" value={singleAddress} onChange={(e) => setSingleAddress(e.target.value)} placeholder={isBitcoin ? 'bc1q... / bc1p... / 3... / 1...' : '0x...'} spellCheck={false} className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100 focus:outline-none focus:border-sky-500" />
@@ -253 +253 @@
-                <input type="text" value={singleLabel} onChange={(e) => setSingleLabel(e.target.value)} placeholder="e.g. Hardware Cold Vault" className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100 focus:outline-none focus:border-sky-500" />
+                <input type="text" value={singleLabel} onChange={(e) => setSingleLabel(e.target.value)} placeholder="e.g. Hardware Cold Vault" className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100 focus:outline-none focus:border-sky-500" />
@@ -255 +255 @@
-              <div className="flex items-center justify-between pt-2">
+              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
@@ -257 +257 @@
-                <button type="submit" disabled={singleValidation.status !== 'valid' || isSaving} className="wallets-btn-press inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded cursor-pointer">
+                <button type="submit" disabled={singleValidation.status !== 'valid' || isSaving} className="wallets-btn-press min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded cursor-pointer">
@@ -267 +267 @@
-                  <input type="text" value={bulkLabelPrefix} onChange={(e) => setBulkLabelPrefix(e.target.value)} className="w-32 px-2 py-1 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
+                  <input type="text" value={bulkLabelPrefix} onChange={(e) => setBulkLabelPrefix(e.target.value)} className="w-32 min-h-[44px] sm:min-h-0 px-2 py-1 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
@@ -269 +269 @@
-                <label className="wallets-btn-press inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer">
+                <label className="wallets-btn-press min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer">
@@ -274 +274 @@
-              <textarea rows={4} value={bulkText} onChange={(e) => setBulkText(e.target.value)} placeholder={`Paste up to ${MAX_BULK_WATCH_LINES} lines (0x... or bc1q.../bc1p.../3.../1..., or CSV: address,label,tag,chain)...`} spellCheck={false} className="w-full p-2.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100 focus:outline-none focus:border-sky-500" />
+              <textarea rows={4} value={bulkText} onChange={(e) => setBulkText(e.target.value)} placeholder={`Paste up to ${MAX_BULK_WATCH_LINES} lines (0x... or bc1q.../bc1p.../3.../1..., or CSV: address,label,tag,chain)...`} spellCheck={false} className="w-full p-2.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100 focus:outline-none focus:border-sky-500" />
@@ -280 +280 @@
-              <div className="flex items-center justify-between pt-1">
+              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
@@ -282 +282 @@
-                <button type="button" disabled={bulkSummary.validCount === 0 || isSaving} onClick={() => void handleSaveBulk()} className="wallets-btn-press inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded cursor-pointer">
+                <button type="button" disabled={bulkSummary.validCount === 0 || isSaving} onClick={() => void handleSaveBulk()} className="wallets-btn-press min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded cursor-pointer">
diff -rU 0 /tmp/snap_t1/components/vault/ai-explain-modal.tsx components/vault/ai-explain-modal.tsx
--- /tmp/snap_t1/components/vault/ai-explain-modal.tsx	2026-12-11 12:00:46.992767635 +0000
+++ components/vault/ai-explain-modal.tsx	2026-12-11 12:31:30.913773076 +0000
@@ -105,5 +105,5 @@
-    <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
-      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-6 shadow-2xl text-slate-100 space-y-4">
-        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
-          <div className="flex items-center gap-2">
-            <Bot className="w-5 h-5 text-sky-400" />
+    <div className="fixed inset-0 z-[10000] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm">
+      <div className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-4 sm:p-6 shadow-2xl text-slate-100 space-y-4">
+        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
+          <div className="flex items-center gap-2 min-w-0">
+            <Bot className="w-5 h-5 text-sky-400 shrink-0" />
@@ -112 +112 @@
-          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer">
+          <button type="button" onClick={onClose} aria-label="Đóng hộp thoại AI" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0">
@@ -121 +121 @@
-                <Eye className="w-4 h-4" />
+                <Eye className="w-4 h-4 shrink-0" />
@@ -133,2 +133,2 @@
-            <div className="flex items-center justify-between pt-2">
-              <button type="button" onClick={onClose} className="px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200">
+            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
+              <button type="button" onClick={onClose} className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200 cursor-pointer">
@@ -140 +140 @@
-                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md transition-colors cursor-pointer"
+                className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md transition-colors cursor-pointer"
@@ -149 +149 @@
-            <div className="flex items-center justify-between">
+            <div className="flex flex-wrap items-center justify-between gap-2">
@@ -174 +174 @@
-                    <ShieldAlert className="w-4 h-4 text-amber-400" />
+                    <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
@@ -207 +207 @@
-                className="px-4 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-md cursor-pointer"
+                className="min-h-[44px] sm:min-h-0 px-4 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-md cursor-pointer"
diff -rU 0 /tmp/snap_t1/components/vault/autostart-countdown-banner.tsx components/vault/autostart-countdown-banner.tsx
--- /tmp/snap_t1/components/vault/autostart-countdown-banner.tsx	2026-12-11 12:00:47.312322851 +0000
+++ components/vault/autostart-countdown-banner.tsx	2026-12-11 12:27:33.906988286 +0000
@@ -100 +100 @@
-        className="fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-md z-50 rounded-xl border border-slate-700 bg-slate-950/95 backdrop-blur-md p-3.5 sm:p-4 text-slate-200 flex items-center justify-between gap-3 shadow-2xl"
+        className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4 right-3 left-3 sm:right-4 sm:left-auto sm:max-w-md z-50 rounded-xl border border-slate-700 bg-slate-950/95 backdrop-blur-md p-3.5 sm:p-4 text-slate-200 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 shadow-2xl"
@@ -150 +150 @@
-      className="fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-md z-50 rounded-xl border border-indigo-500/50 bg-slate-950/95 backdrop-blur-md p-3.5 sm:p-4 text-indigo-100 flex items-center justify-between gap-3 shadow-2xl"
+      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4 right-3 left-3 sm:right-4 sm:left-auto sm:max-w-md z-50 rounded-xl border border-indigo-500/50 bg-slate-950/95 backdrop-blur-md p-3.5 sm:p-4 text-indigo-100 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 shadow-2xl"
diff -rU 0 /tmp/snap_t1/components/vault/balances-table.tsx components/vault/balances-table.tsx
--- /tmp/snap_t1/components/vault/balances-table.tsx	2026-12-11 12:00:47.043554189 +0000
+++ components/vault/balances-table.tsx	2026-12-11 12:32:15.552457567 +0000
@@ -142 +142 @@
-      <div className="flex flex-wrap items-center justify-between gap-4 p-5 border-b border-slate-800">
+      <div className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5 border-b border-slate-800">
@@ -149 +149 @@
-            <button type="button" onClick={() => setSelectedKeys(allVisibleSelected ? new Set() : new Set(sortedRows.map((r) => r.rowKey)))} className="px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded-md cursor-pointer">
+            <button type="button" onClick={() => setSelectedKeys(allVisibleSelected ? new Set() : new Set(sortedRows.map((r) => r.rowKey)))} className="min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded-md cursor-pointer">
@@ -153 +153 @@
-          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
+          <label className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 text-xs text-slate-300 cursor-pointer select-none">
@@ -157 +157 @@
-          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
+          <label className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 text-xs text-slate-300 cursor-pointer select-none">
@@ -162 +162 @@
-          <select value={selectedChain} onChange={(e) => { setSelectedChain(e.target.value); setPage(1) }} className="px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
+          <select value={selectedChain} onChange={(e) => { setSelectedChain(e.target.value); setPage(1) }} className="min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
@@ -166 +166 @@
-          <button type="button" disabled={sortedRows.length === 0} onClick={handleExportCsv} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-200 bg-emerald-950/70 hover:bg-emerald-900 border border-emerald-500/40 disabled:opacity-40 rounded-md cursor-pointer">
+          <button type="button" disabled={sortedRows.length === 0} onClick={handleExportCsv} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-200 bg-emerald-950/70 hover:bg-emerald-900 border border-emerald-500/40 disabled:opacity-40 rounded-md cursor-pointer">
@@ -170 +170 @@
-          <button type="button" disabled={targets.length === 0 || isRefreshingAll} onClick={() => void refreshAll()} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md cursor-pointer">
+          <button type="button" disabled={targets.length === 0 || isRefreshingAll} onClick={() => void refreshAll()} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md cursor-pointer">
@@ -179 +179 @@
-          <div className="flex justify-center gap-3"><Link href="/wallets" className="px-4 py-2 text-xs font-medium text-slate-950 bg-sky-400 rounded-md">Add Wallet</Link></div>
+          <div className="flex justify-center gap-3"><Link href="/wallets" className="min-h-[44px] sm:min-h-0 inline-flex items-center px-4 py-2 text-xs font-medium text-slate-950 bg-sky-400 rounded-md">Add Wallet</Link></div>
@@ -226,2 +226,2 @@
-              <button type="button" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 border border-slate-800 rounded text-slate-200 disabled:opacity-40 cursor-pointer"><ChevronLeft className="w-3.5 h-3.5" /><span>Prev</span></button>
-              <button type="button" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 border border-slate-800 rounded text-slate-200 disabled:opacity-40 cursor-pointer"><span>Next</span><ChevronRight className="w-3.5 h-3.5" /></button>
+              <button type="button" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 border border-slate-800 rounded text-slate-200 disabled:opacity-40 cursor-pointer"><ChevronLeft className="w-3.5 h-3.5" /><span>Prev</span></button>
+              <button type="button" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 border border-slate-800 rounded text-slate-200 disabled:opacity-40 cursor-pointer"><span>Next</span><ChevronRight className="w-3.5 h-3.5" /></button>
diff -rU 0 /tmp/snap_t1/components/vault/batches-cleanup-bar.tsx components/vault/batches-cleanup-bar.tsx
--- /tmp/snap_t1/components/vault/batches-cleanup-bar.tsx	2026-12-11 12:00:47.145815463 +0000
+++ components/vault/batches-cleanup-bar.tsx	2026-12-11 12:32:41.666750576 +0000
@@ -134 +134 @@
-            <button type="button" onClick={() => setSelectedBatchIds(allSelected ? new Set() : new Set(sortedRows.map((b) => b.id)))} className="px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded-md cursor-pointer">
+            <button type="button" onClick={() => setSelectedBatchIds(allSelected ? new Set() : new Set(sortedRows.map((b) => b.id)))} className="min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded-md cursor-pointer">
@@ -139 +139 @@
-            <button type="button" onClick={() => { for (const id of selectedBatchIds) onExportBackup(id) }} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md cursor-pointer">
+            <button type="button" onClick={() => { for (const id of selectedBatchIds) onExportBackup(id) }} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md cursor-pointer">
@@ -146 +146 @@
-            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-200 bg-amber-950/70 hover:bg-amber-900/70 border border-amber-500/50 rounded-md cursor-pointer"
+            className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-200 bg-amber-950/70 hover:bg-amber-900/70 border border-amber-500/50 rounded-md cursor-pointer"
@@ -160 +160 @@
-          <table className="w-full text-left border-collapse text-xs font-mono">
+          <table className="w-full min-w-[600px] md:min-w-0 text-left border-collapse text-xs font-mono">
@@ -221 +221 @@
-                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-sans font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded cursor-pointer"
+                        className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-sans font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded cursor-pointer"
@@ -236,5 +236,5 @@
-        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4" role="dialog" aria-modal="true" aria-labelledby="batch-cleanup-title">
-          <div className="w-full max-w-xl rounded-lg border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
-            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-950">
-              <div className="flex items-center gap-2">
-                <AlertTriangle className="w-4 h-4 text-amber-400" />
+        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="batch-cleanup-title">
+          <div className="w-full max-w-xl max-h-[90dvh] flex flex-col rounded-lg border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
+            <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 sm:py-4 border-b border-slate-800 bg-slate-950 shrink-0">
+              <div className="flex items-center gap-2 min-w-0">
+                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
@@ -245 +245 @@
-              <button type="button" onClick={() => setCleanupOpen(false)} aria-label="Close cleanup dialog" className="p-1 text-slate-400 hover:text-slate-200 cursor-pointer"><X className="w-4 h-4" /></button>
+              <button type="button" onClick={() => setCleanupOpen(false)} aria-label="Close cleanup dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
@@ -248 +248 @@
-            <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto text-xs">
+            <div className="p-4 sm:p-5 space-y-4 flex-1 overflow-y-auto text-xs">
@@ -281 +281 @@
-                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-200 bg-sky-950/80 hover:bg-sky-900/80 border border-sky-500/50 rounded cursor-pointer"
+                      className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-200 bg-sky-950/80 hover:bg-sky-900/80 border border-sky-500/50 rounded cursor-pointer"
@@ -298 +298 @@
-                      className="w-full px-3 py-2 font-mono text-xs bg-slate-950 border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-rose-500"
+                      className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 font-mono text-base sm:text-xs bg-slate-950 border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-rose-500"
@@ -304,2 +304,2 @@
-              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
-                <button type="button" onClick={() => setCleanupOpen(false)} className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded cursor-pointer">
+              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-800">
+                <button type="button" onClick={() => setCleanupOpen(false)} className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded cursor-pointer">
@@ -312 +312 @@
-                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-slate-950 bg-rose-400 hover:bg-rose-300 disabled:opacity-40 rounded cursor-pointer"
+                  className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-slate-950 bg-rose-400 hover:bg-rose-300 disabled:opacity-40 rounded cursor-pointer"
diff -rU 0 /tmp/snap_t1/components/vault/batch-generator-results.tsx components/vault/batch-generator-results.tsx
--- /tmp/snap_t1/components/vault/batch-generator-results.tsx	2026-12-11 12:00:47.574827352 +0000
+++ components/vault/batch-generator-results.tsx	2026-12-11 12:27:41.926421574 +0000
@@ -218,2 +218,2 @@
-        <div role="status" aria-live="polite" className={`fixed bottom-4 right-4 z-50 inline-flex items-center gap-2 rounded-md border bg-slate-950 px-3.5 py-2 text-xs font-medium shadow-lg ${toastState.isError ? 'border-rose-500/60 text-rose-300' : 'border-emerald-500/40 text-emerald-300'}`}>
-          {toastState.isError ? <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" /> : <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}<span>{toastState.text}</span>
+        <div role="status" aria-live="polite" className={`fixed left-3 right-3 sm:left-auto sm:right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4 z-50 inline-flex items-center gap-2 rounded-md border bg-slate-950 px-3.5 py-2.5 text-xs font-medium shadow-lg max-w-[calc(100vw-1.5rem)] ${toastState.isError ? 'border-rose-500/60 text-rose-300' : 'border-emerald-500/40 text-emerald-300'}`}>
+          {toastState.isError ? <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" /> : <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}<span className="break-words">{toastState.text}</span>
diff -rU 0 /tmp/snap_t1/components/vault/bulk-delete-dialog.tsx components/vault/bulk-delete-dialog.tsx
--- /tmp/snap_t1/components/vault/bulk-delete-dialog.tsx	2026-12-11 12:00:47.075466836 +0000
+++ components/vault/bulk-delete-dialog.tsx	2026-12-11 12:27:30.564010215 +0000
@@ -52 +52 @@
-      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4"
+      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4"
@@ -54 +54 @@
-      <div className="w-full max-w-md rounded-lg border border-rose-500/40 bg-slate-950 p-5 shadow-2xl space-y-4">
+      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-lg border border-rose-500/40 bg-slate-950 p-4 sm:p-5 shadow-2xl space-y-4">
@@ -56,2 +56,2 @@
-          <div className="flex items-center gap-2.5">
-            <div className="p-2 rounded-md bg-rose-950/60 border border-rose-500/40 text-rose-400">
+          <div className="flex items-center gap-2.5 min-w-0">
+            <div className="p-2 rounded-md bg-rose-950/60 border border-rose-500/40 text-rose-400 shrink-0">
@@ -60 +60 @@
-            <div>
+            <div className="min-w-0">
@@ -74 +74 @@
-            className="p-1 text-slate-400 hover:text-slate-200 disabled:opacity-40 rounded cursor-pointer"
+            className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 disabled:opacity-40 rounded cursor-pointer shrink-0"
@@ -147 +147 @@
-              className="w-full h-9 px-3 text-xs font-mono bg-slate-900 border border-rose-500/50 rounded-md text-slate-100 focus:outline-none focus:border-rose-400"
+              className="w-full min-h-[44px] sm:h-9 px-3 text-base sm:text-xs font-mono bg-slate-900 border border-rose-500/50 rounded-md text-slate-100 focus:outline-none focus:border-rose-400"
@@ -156 +156 @@
-        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
+        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
@@ -161 +161 @@
-            className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded-md hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
+            className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded-md hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
@@ -169 +169 @@
-              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-md cursor-pointer"
+              className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-md cursor-pointer"
@@ -179 +179 @@
-              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed rounded-md cursor-pointer"
+              className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed rounded-md cursor-pointer"
@@ -205 +205 @@
-    className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-lg border border-amber-500/50 bg-slate-950 px-4 py-3 text-xs text-slate-100 shadow-2xl"
+    className="fixed left-3 right-3 sm:left-auto sm:right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4 z-50 flex flex-wrap items-center justify-between gap-2 sm:gap-3 rounded-lg border border-amber-500/50 bg-slate-950 px-3.5 sm:px-4 py-2.5 sm:py-3 text-xs text-slate-100 shadow-2xl"
@@ -210,16 +210,18 @@
-    <button
-      type="button"
-      onClick={onUndo}
-      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded cursor-pointer"
-    >
-      <RotateCcw className="w-3.5 h-3.5" />
-      <span>Undo</span>
-    </button>
-    <button
-      type="button"
-      onClick={onDismiss}
-      aria-label="Dismiss undo notification"
-      className="p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
-    >
-      <X className="w-3.5 h-3.5" />
-    </button>
+    <div className="flex items-center gap-1.5 shrink-0">
+      <button
+        type="button"
+        onClick={onUndo}
+        className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-3 sm:px-2.5 py-1 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded cursor-pointer"
+      >
+        <RotateCcw className="w-3.5 h-3.5" />
+        <span>Undo</span>
+      </button>
+      <button
+        type="button"
+        onClick={onDismiss}
+        aria-label="Dismiss undo notification"
+        className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
+      >
+        <X className="w-3.5 h-3.5" />
+      </button>
+    </div>
diff -rU 0 /tmp/snap_t1/components/vault/check-all-chains-popover.tsx components/vault/check-all-chains-popover.tsx
--- /tmp/snap_t1/components/vault/check-all-chains-popover.tsx	2026-12-11 12:00:46.982156584 +0000
+++ components/vault/check-all-chains-popover.tsx	2026-12-11 12:28:08.812097714 +0000
@@ -83,4 +83,4 @@
-    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs">
-      <div className="w-full max-w-xl rounded-xl border border-slate-700 bg-slate-950 p-4 shadow-2xl">
-        <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
-          <div className="flex items-center gap-2 min-w-0">
+    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-4 backdrop-blur-xs">
+      <div className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-950 p-3.5 sm:p-4 shadow-2xl">
+        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
+          <div className="flex items-center gap-2 min-w-0 flex-1">
@@ -94 +94 @@
-            <button type="button" disabled={loading} onClick={() => void runAllChainsCheck()} className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer">
+            <button type="button" disabled={loading} onClick={() => void runAllChainsCheck()} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 sm:px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer">
@@ -98 +98 @@
-            <button type="button" onClick={onClose} aria-label="Close all-chains popover" className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer">
+            <button type="button" onClick={onClose} aria-label="Close all-chains popover" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer">
@@ -110,2 +110,2 @@
-          <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-800">
-            <table className="w-full text-left text-xs">
+          <div className="max-h-80 overflow-auto rounded-lg border border-slate-800">
+            <table className="w-full min-w-[420px] sm:min-w-0 text-left text-xs">
diff -rU 0 /tmp/snap_t1/components/vault/copy-address-backup-modal.tsx components/vault/copy-address-backup-modal.tsx
--- /tmp/snap_t1/components/vault/copy-address-backup-modal.tsx	2026-12-11 12:00:47.428989622 +0000
+++ components/vault/copy-address-backup-modal.tsx	2026-12-11 12:30:53.278847790 +0000
@@ -30 +30 @@
-      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4"
+      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4"
@@ -43,3 +43,3 @@
-      <div className="w-full max-w-md rounded-lg border border-amber-500/60 bg-slate-900 shadow-2xl overflow-hidden">
-        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-slate-950">
-          <div className="flex items-center gap-2">
+      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-lg border border-amber-500/60 bg-slate-900 shadow-2xl">
+        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-800 bg-slate-950">
+          <div className="flex items-center gap-2 min-w-0">
@@ -55 +55 @@
-            className="p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
+            className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"
@@ -61 +61 @@
-        <div className="p-5 space-y-4 text-xs">
+        <div className="p-4 sm:p-5 space-y-4 text-xs">
@@ -70 +70 @@
-              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-sky-300 hover:bg-slate-800 cursor-pointer shrink-0 font-sans"
+              className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 sm:px-2 py-1 rounded bg-slate-900 border border-slate-700 text-sky-300 hover:bg-slate-800 cursor-pointer shrink-0 font-sans"
@@ -88 +88 @@
-            <div className="flex items-center justify-between gap-2">
+            <div className="flex flex-wrap items-center justify-between gap-2">
@@ -90 +90 @@
-              <span className="font-mono font-semibold text-slate-100">{row.label}</span>
+              <span className="font-mono font-semibold text-slate-100 break-all">{row.label}</span>
@@ -92 +92 @@
-            <div className="flex items-center justify-between gap-2">
+            <div className="flex flex-wrap items-center justify-between gap-2">
@@ -96 +96 @@
-            <div className="flex items-center justify-between gap-2">
+            <div className="flex flex-wrap items-center justify-between gap-2">
@@ -115 +115 @@
-          <div className="flex items-center justify-between gap-3 p-3 rounded-md bg-amber-950/25 border border-amber-500/40">
+          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-md bg-amber-950/25 border border-amber-500/40">
@@ -120 +120 @@
-              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded cursor-pointer shrink-0"
+              className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded cursor-pointer shrink-0"
@@ -128 +128 @@
-            <label className="flex items-center gap-2.5 p-3 rounded-md bg-slate-950 border border-slate-800 cursor-pointer select-none">
+            <label className="flex items-center gap-2.5 min-h-[44px] sm:min-h-0 p-3 rounded-md bg-slate-950 border border-slate-800 cursor-pointer select-none">
@@ -151 +151 @@
-              className="px-4 py-1.5 text-xs font-semibold text-slate-100 bg-slate-800 hover:bg-slate-700 rounded cursor-pointer"
+              className="min-h-[44px] sm:min-h-0 px-4 py-1.5 text-xs font-semibold text-slate-100 bg-slate-800 hover:bg-slate-700 rounded cursor-pointer"
diff -rU 0 /tmp/snap_t1/components/vault/exposure-ledger-modal.tsx components/vault/exposure-ledger-modal.tsx
--- /tmp/snap_t1/components/vault/exposure-ledger-modal.tsx	2026-12-11 12:00:47.390568164 +0000
+++ components/vault/exposure-ledger-modal.tsx	2026-12-11 12:29:21.638479036 +0000
@@ -54,2 +54,2 @@
-    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
-      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-2xl relative">
+    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
+      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg max-h-[90dvh] overflow-y-auto p-4 sm:p-6 space-y-4 shadow-2xl relative">
@@ -59 +59,2 @@
-          className="absolute top-4 right-4 text-slate-400 hover:text-slate-100 p-1 rounded-md"
+          aria-label="Close ledger modal"
+          className="absolute top-3 right-3 sm:top-4 sm:right-4 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center text-slate-400 hover:text-slate-100 p-1 rounded-md cursor-pointer"
@@ -64,2 +65,2 @@
-        <div className="flex items-center gap-2.5">
-          <History className="w-5 h-5 text-sky-400" />
+        <div className="flex items-center gap-2.5 pr-10">
+          <History className="w-5 h-5 text-sky-400 shrink-0" />
@@ -72 +73 @@
-          <div className="text-slate-400">Wallet: <span className="text-slate-200 font-semibold">{label}</span></div>
+          <div className="text-slate-400">Wallet: <span className="text-slate-200 font-semibold break-words">{label}</span></div>
@@ -97 +98 @@
-            <Trash2 className="w-3.5 h-3.5 text-rose-400" />
+            <Trash2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />
@@ -116 +117 @@
-                className="w-full bg-slate-950 border border-slate-700 text-slate-200 text-xs rounded-lg px-3 py-2 font-mono uppercase focus:outline-none focus:border-rose-500"
+                className="w-full min-h-[44px] sm:min-h-0 bg-slate-950 border border-slate-700 text-slate-200 text-base sm:text-xs rounded-lg px-3 py-2 font-mono uppercase focus:outline-none focus:border-rose-500"
@@ -122 +123 @@
-                className="w-full py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white text-xs font-semibold rounded-lg cursor-pointer transition-colors"
+                className="w-full min-h-[44px] sm:min-h-0 py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white text-xs font-semibold rounded-lg cursor-pointer transition-colors"
@@ -134 +135 @@
-            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
+            className="min-h-[44px] sm:min-h-0 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
diff -rU 0 /tmp/snap_t1/components/vault/import-private-key-dialog.tsx components/vault/import-private-key-dialog.tsx
--- /tmp/snap_t1/components/vault/import-private-key-dialog.tsx	2026-12-11 12:00:46.927869503 +0000
+++ components/vault/import-private-key-dialog.tsx	2026-12-11 12:30:22.856843817 +0000
@@ -146,6 +146,6 @@
-    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4">
-      <div role="dialog" aria-modal="true" aria-labelledby="import-pk-title" className="w-full max-w-lg rounded-lg border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
-        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-950">
-          <div className="flex items-center gap-2">
-            <KeyRound className="w-4 h-4 text-violet-400" />
-            <h3 id="import-pk-title" className="text-sm font-semibold text-slate-100">
+    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4">
+      <div role="dialog" aria-modal="true" aria-labelledby="import-pk-title" className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-lg border border-slate-700 bg-slate-900 shadow-2xl">
+        <div className="flex items-center justify-between px-4 sm:px-5 py-3 sm:py-4 border-b border-slate-800 bg-slate-950">
+          <div className="flex items-center gap-2 min-w-0">
+            <KeyRound className="w-4 h-4 text-violet-400 shrink-0" />
+            <h3 id="import-pk-title" className="text-sm font-semibold text-slate-100 truncate">
@@ -155 +155 @@
-          <button type="button" onClick={handleClose} aria-label="Close dialog" className="p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer"><X className="w-4 h-4" /></button>
+          <button type="button" onClick={handleClose} aria-label="Close dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
@@ -158 +158 @@
-        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
+        <form onSubmit={(e) => void handleSubmit(e)} className="p-4 sm:p-5 space-y-4">
@@ -160 +160 @@
-          <div className="grid grid-cols-2 h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
+          <div className="grid grid-cols-2 min-h-[44px] sm:min-h-0 sm:h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
@@ -164 +164 @@
-              className={`text-xs font-medium rounded cursor-pointer ${mode === 'evm' ? 'bg-violet-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
+              className={`min-h-[36px] sm:min-h-0 text-xs font-medium rounded cursor-pointer ${mode === 'evm' ? 'bg-violet-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
@@ -171 +171 @@
-              className={`text-xs font-medium rounded cursor-pointer ${mode === 'wif' ? 'bg-amber-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
+              className={`min-h-[36px] sm:min-h-0 text-xs font-medium rounded cursor-pointer ${mode === 'wif' ? 'bg-amber-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
@@ -178 +178 @@
-            <div className="flex items-center justify-between mb-1.5">
+            <div className="flex flex-wrap items-center justify-between gap-1 mb-1.5">
@@ -191 +191 @@
-                className="w-full pr-9 px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-violet-500"
+                className="w-full min-h-[44px] sm:min-h-0 pr-11 sm:pr-9 px-3 py-2 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-violet-500"
@@ -193 +193 @@
-              <button type="button" onClick={() => setShowKey((p) => !p)} aria-label={showKey ? 'Mask key' : 'Show key'} className="absolute right-2.5 text-slate-400 hover:text-slate-200 cursor-pointer">
+              <button type="button" onClick={() => setShowKey((p) => !p)} aria-label={showKey ? 'Mask key' : 'Show key'} className="absolute right-1 sm:right-2.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center text-slate-400 hover:text-slate-200 cursor-pointer">
@@ -202 +202 @@
-              <input id="pk-source-prefix" type="text" value={sourcePrefix} onChange={(e) => setSourcePrefix(writeSourcePrefix('import', e.target.value))} placeholder="I- (clear to omit)" className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100" />
+              <input id="pk-source-prefix" type="text" value={sourcePrefix} onChange={(e) => setSourcePrefix(writeSourcePrefix('import', e.target.value))} placeholder="I- (clear to omit)" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100" />
@@ -206 +206 @@
-              <input id="pk-label" type="text" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={mode === 'wif' ? 'e.g. BTC-Cold' : 'e.g. Deployer'} className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
+              <input id="pk-label" type="text" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={mode === 'wif' ? 'e.g. BTC-Cold' : 'e.g. Deployer'} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
@@ -215 +215 @@
-                  <select id="pk-btc-type" value={btcAddressType} onChange={(e) => { const found = BTC_ADDRESS_TYPES.find((t) => t === e.target.value); if (found) setBtcAddressType(found) }} className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100">
+                  <select id="pk-btc-type" value={btcAddressType} onChange={(e) => { const found = BTC_ADDRESS_TYPES.find((t) => t === e.target.value); if (found) setBtcAddressType(found) }} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100">
@@ -222 +222 @@
-                  <select id="pk-chain" value={chain} onChange={(e) => setChain(e.target.value)} className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100">
+                  <select id="pk-chain" value={chain} onChange={(e) => setChain(e.target.value)} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100">
@@ -230 +230 @@
-              <input id="pk-batch" type="text" value={batchTag} onChange={(e) => setBatchTag(e.target.value)} placeholder={mode === 'wif' ? 'Import-WIF' : 'Import-Key'} className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100" />
+              <input id="pk-batch" type="text" value={batchTag} onChange={(e) => setBatchTag(e.target.value)} placeholder={mode === 'wif' ? 'Import-WIF' : 'Import-Key'} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100" />
@@ -234 +234 @@
-              <input id="pk-tags" type="text" value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} placeholder="e.g. hot, hardware" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
+              <input id="pk-tags" type="text" value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} placeholder="e.g. hot, hardware" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
@@ -264 +264 @@
-          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800">
+          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
@@ -269,3 +269,3 @@
-            <div className="flex items-center gap-2">
-              <button type="button" onClick={handleClose} className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded cursor-pointer">Close</button>
-              <button type="submit" disabled={!validation.valid || isSaving} className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-slate-950 bg-violet-400 hover:bg-violet-300 disabled:opacity-40 rounded cursor-pointer">
+            <div className="flex flex-wrap items-center gap-2">
+              <button type="button" onClick={handleClose} className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded cursor-pointer">Close</button>
+              <button type="submit" disabled={!validation.valid || isSaving} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-slate-950 bg-violet-400 hover:bg-violet-300 disabled:opacity-40 rounded cursor-pointer">
diff -rU 0 /tmp/snap_t1/components/vault/named-lists-selector.tsx components/vault/named-lists-selector.tsx
--- /tmp/snap_t1/components/vault/named-lists-selector.tsx	2026-12-11 12:00:47.471462231 +0000
+++ components/vault/named-lists-selector.tsx	2026-12-11 12:26:12.279883466 +0000
@@ -54 +54 @@
-        className={`wallets-btn-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border cursor-pointer ${
+        className={`wallets-btn-press inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold rounded-md border cursor-pointer max-w-full ${
@@ -59,2 +59,2 @@
-        <span>List: {activeLabel}</span>
-        <ChevronDown className="w-3 h-3 text-slate-400" />
+        <span className="truncate">List: {activeLabel}</span>
+        <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
@@ -64 +64 @@
-        <div className="wallets-popover-enter absolute left-0 mt-1.5 w-64 z-50 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-2 space-y-1.5 text-xs">
+        <div className="wallets-popover-enter max-sm:fixed max-sm:inset-x-3 max-sm:top-16 max-sm:w-auto sm:absolute sm:left-0 sm:mt-1.5 sm:w-64 max-w-[calc(100vw-1.5rem)] max-h-[78dvh] overflow-y-auto z-50 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-2 space-y-1.5 text-xs">
@@ -67 +67 @@
-            className={`w-full px-2.5 py-1.5 rounded text-left flex items-center justify-between cursor-pointer ${
+            className={`w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded text-left flex items-center justify-between cursor-pointer ${
@@ -81 +81 @@
-                  className={`flex-1 px-2.5 py-1.5 rounded text-left flex items-center justify-between cursor-pointer ${
+                  className={`flex-1 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded text-left flex items-center justify-between cursor-pointer min-w-0 ${
@@ -95 +95 @@
-                    className="p-1.5 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 cursor-pointer"
+                    className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1.5 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 cursor-pointer shrink-0"
@@ -108 +108 @@
-                className="w-full inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium rounded border border-dashed border-slate-700 bg-slate-950 text-slate-300 hover:border-sky-500/50 hover:text-sky-300 cursor-pointer"
+                className="w-full min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium rounded border border-dashed border-slate-700 bg-slate-950 text-slate-300 hover:border-sky-500/50 hover:text-sky-300 cursor-pointer"
@@ -114 +114 @@
-              <form onSubmit={handleCreate} className="space-y-1.5 p-1 rounded border border-slate-700 bg-slate-950">
+              <form onSubmit={handleCreate} className="space-y-2 p-1.5 rounded border border-slate-700 bg-slate-950">
@@ -117,2 +117,2 @@
-                  placeholder="List name…" maxLength={32} autoFocus
-                  className="w-full px-2 py-1 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100"
+                  placeholder="List name…" maxLength={32}
+                  className="w-full min-h-[44px] sm:min-h-0 px-2 py-1 text-base sm:text-xs bg-slate-900 border border-slate-800 rounded text-slate-100"
@@ -120,2 +120,2 @@
-                <div className="flex items-center justify-between">
-                  <div className="flex items-center gap-1">
+                <div className="flex flex-wrap items-center justify-between gap-1.5">
+                  <div className="flex items-center gap-1.5">
@@ -125 +125 @@
-                        className={`w-3.5 h-3.5 rounded-full border cursor-pointer ${getNamedListColorClasses(c, true)} ${newColor === c ? 'ring-2 ring-white' : 'opacity-60'}`}
+                        className={`w-6 h-6 sm:w-3.5 sm:h-3.5 rounded-full border cursor-pointer ${getNamedListColorClasses(c, true)} ${newColor === c ? 'ring-2 ring-white' : 'opacity-60'}`}
@@ -130,2 +130,2 @@
-                    <button type="submit" disabled={!newName.trim()} className="px-2 py-0.5 text-[11px] font-semibold rounded bg-sky-400 text-slate-950 disabled:opacity-40 cursor-pointer">Save</button>
-                    <button type="button" onClick={() => { setCreating(false); setNewName('') }} className="p-0.5 text-slate-400 hover:text-slate-200 cursor-pointer"><X className="w-3 h-3" /></button>
+                    <button type="submit" disabled={!newName.trim()} className="min-h-[44px] sm:min-h-0 px-3 sm:px-2 py-1 sm:py-0.5 text-[11px] font-semibold rounded bg-sky-400 text-slate-950 disabled:opacity-40 cursor-pointer">Save</button>
+                    <button type="button" onClick={() => { setCreating(false); setNewName('') }} className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 sm:p-0.5 text-slate-400 hover:text-slate-200 cursor-pointer"><X className="w-3.5 h-3.5 sm:w-3 sm:h-3" /></button>
@@ -159 +159 @@
-      <button type="button" disabled={disabled} onClick={() => setOpen((o) => !o)} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border disabled:opacity-40 font-medium text-xs cursor-pointer ${mode === 'move' ? 'bg-amber-950/80 border-amber-500/40 text-amber-200 hover:bg-amber-900/70' : 'bg-violet-950/80 border-violet-500/40 text-violet-200 hover:bg-violet-900/70'}`}>
+      <button type="button" disabled={disabled} onClick={() => setOpen((o) => !o)} className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded border disabled:opacity-40 font-medium text-xs cursor-pointer ${mode === 'move' ? 'bg-amber-950/80 border-amber-500/40 text-amber-200 hover:bg-amber-900/70' : 'bg-violet-950/80 border-violet-500/40 text-violet-200 hover:bg-violet-900/70'}`}>
@@ -164 +164 @@
-        <div className="wallets-popover-enter absolute right-0 mt-1.5 w-56 z-50 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-2 space-y-1.5 text-xs">
+        <div className="wallets-popover-enter max-sm:fixed max-sm:inset-x-3 max-sm:bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] max-sm:w-auto sm:absolute sm:right-0 sm:mt-1.5 sm:w-56 max-w-[calc(100vw-1.5rem)] max-h-[68dvh] overflow-y-auto z-50 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-2 space-y-1.5 text-xs">
@@ -167 +167 @@
-            <button key={l.id} type="button" onClick={() => { setOpen(false); onSelectList(l.id) }} className="w-full px-2.5 py-1.5 rounded text-left flex items-center justify-between text-slate-200 hover:bg-slate-800 cursor-pointer">
+            <button key={l.id} type="button" onClick={() => { setOpen(false); onSelectList(l.id) }} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded text-left flex items-center justify-between text-slate-200 hover:bg-slate-800 cursor-pointer">
@@ -173,2 +173,2 @@
-            <input type="text" value={quickName} onChange={(e) => setQuickName(e.target.value)} placeholder="+ New list name…" maxLength={32} className="flex-1 min-w-0 px-2 py-1 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
-            <button type="submit" disabled={!quickName.trim()} className="px-2 py-1 rounded bg-sky-400 text-slate-950 font-semibold disabled:opacity-40 cursor-pointer"><FolderPlus className="w-3.5 h-3.5" /></button>
+            <input type="text" value={quickName} onChange={(e) => setQuickName(e.target.value)} placeholder="+ New list name…" maxLength={32} className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 px-2 py-1 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
+            <button type="submit" disabled={!quickName.trim()} className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center px-2 py-1 rounded bg-sky-400 text-slate-950 font-semibold disabled:opacity-40 cursor-pointer"><FolderPlus className="w-3.5 h-3.5" /></button>
diff -rU 0 /tmp/snap_t1/components/vault/prefunding-check-modal.tsx components/vault/prefunding-check-modal.tsx
--- /tmp/snap_t1/components/vault/prefunding-check-modal.tsx	2026-12-11 12:00:47.144221716 +0000
+++ components/vault/prefunding-check-modal.tsx	2026-12-11 12:31:39.967894766 +0000
@@ -84,2 +84,2 @@
-    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
-      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-2xl relative">
+    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
+      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg max-h-[90dvh] overflow-y-auto p-4 sm:p-6 space-y-4 shadow-2xl relative">
@@ -89 +89,2 @@
-          className="absolute top-4 right-4 text-slate-400 hover:text-slate-100 p-1 rounded-md"
+          aria-label="Close pre-funding modal"
+          className="absolute top-3 right-3 sm:top-4 sm:right-4 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center text-slate-400 hover:text-slate-100 p-1 rounded-md cursor-pointer"
@@ -94,2 +95,2 @@
-        <div className="flex items-center gap-2.5">
-          <ShieldCheck className="w-5 h-5 text-sky-400" />
+        <div className="flex items-center gap-2.5 pr-10">
+          <ShieldCheck className="w-5 h-5 text-sky-400 shrink-0" />
@@ -102 +103 @@
-          <div className="text-slate-400">Wallet: <span className="text-slate-200 font-semibold">{label}</span></div>
+          <div className="text-slate-400">Wallet: <span className="text-slate-200 font-semibold break-words">{label}</span></div>
@@ -114 +115 @@
-            <div className={`p-4 rounded-xl border flex items-center justify-between gap-3 ${gradeInfo.bg} ${gradeInfo.border}`}>
+            <div className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${gradeInfo.bg} ${gradeInfo.border}`}>
@@ -127 +128 @@
-            <div className="grid grid-cols-2 gap-2 text-xs font-mono">
+            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
@@ -165 +166 @@
-            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
+            className="min-h-[44px] sm:min-h-0 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
diff -rU 0 /tmp/snap_t1/components/vault/qr-code-dialog.tsx components/vault/qr-code-dialog.tsx
--- /tmp/snap_t1/components/vault/qr-code-dialog.tsx	2026-12-11 12:00:47.356449817 +0000
+++ components/vault/qr-code-dialog.tsx	2026-12-11 12:29:31.240662568 +0000
@@ -46,2 +46,2 @@
-    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4">
-      <div role="dialog" aria-modal="true" aria-label="Address QR Code" className="w-full max-w-sm rounded-xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
+    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4">
+      <div role="dialog" aria-modal="true" aria-label="Address QR Code" className="w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
@@ -49,3 +49,3 @@
-          <div className="flex items-center gap-2">
-            <QrCode className="w-4 h-4 text-sky-400" />
-            <h3 className="text-sm font-semibold text-slate-100">{label || 'Wallet Address QR'}</h3>
+          <div className="flex items-center gap-2 min-w-0">
+            <QrCode className="w-4 h-4 text-sky-400 shrink-0" />
+            <h3 className="text-sm font-semibold text-slate-100 truncate">{label || 'Wallet Address QR'}</h3>
@@ -53 +53 @@
-          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer">
+          <button type="button" onClick={onClose} aria-label="Close QR dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer shrink-0">
@@ -57 +57 @@
-        <div className="p-5 flex flex-col items-center space-y-4">
+        <div className="p-4 sm:p-5 flex flex-col items-center space-y-4">
@@ -66 +66 @@
-              <img src={dataUrl} alt={`QR code for ${address}`} width={220} height={220} className="rounded" />
+              <img src={dataUrl} alt={`QR code for ${address}`} width={220} height={220} className="rounded max-w-full h-auto" />
@@ -77 +77 @@
-          <div className="flex items-center justify-end gap-2 w-full pt-1">
+          <div className="flex flex-wrap items-center justify-end gap-2 w-full pt-1">
@@ -81 +81 @@
-              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg cursor-pointer"
+              className="flex-1 min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg cursor-pointer"
@@ -89 +89 @@
-              className="px-4 py-2 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer"
+              className="min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer"
diff -rU 0 /tmp/snap_t1/components/vault/quick-use-vanity-dialog.tsx components/vault/quick-use-vanity-dialog.tsx
--- /tmp/snap_t1/components/vault/quick-use-vanity-dialog.tsx	2026-12-11 12:00:47.484536484 +0000
+++ components/vault/quick-use-vanity-dialog.tsx	2026-12-11 12:31:20.918201378 +0000
@@ -70,2 +70,2 @@
-    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4" onClick={onClose}>
-      <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-950 p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Quick Use in Vanity">
+    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-4" onClick={onClose}>
+      <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-950 p-4 sm:p-5 shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Quick Use in Vanity">
@@ -73,4 +73,4 @@
-          <div className="flex items-center gap-2.5">
-            <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-sky-400"><Sparkles className="w-4 h-4" /></div>
-            <div>
-              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
+          <div className="flex items-center gap-2.5 min-w-0">
+            <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-sky-400 shrink-0"><Sparkles className="w-4 h-4" /></div>
+            <div className="min-w-0">
+              <h3 className="text-sm font-semibold text-slate-100 flex flex-wrap items-center gap-2">
@@ -80 +80 @@
-              <p className="text-[11px] font-mono text-slate-400">{displayLabel ? `${displayLabel} · ` : ''}{address.slice(0, 10)}…{address.slice(-6)}</p>
+              <p className="text-[11px] font-mono text-slate-400 truncate">{displayLabel ? `${displayLabel} · ` : ''}{address.slice(0, 10)}…{address.slice(-6)}</p>
@@ -83 +83 @@
-          <button type="button" onClick={onClose} aria-label="Close Quick Use Vanity modal" className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-900 cursor-pointer"><X className="w-4 h-4" /></button>
+          <button type="button" onClick={onClose} aria-label="Close Quick Use Vanity modal" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-900 cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
@@ -94,3 +94,3 @@
-                <button type="button" onClick={() => setShowPositions((v) => !v)} aria-expanded={showPositions} className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-medium text-slate-200 hover:bg-slate-900/70 cursor-pointer">
-                  <span className="flex items-center gap-1.5">{showPositions ? <ChevronDown className="w-3.5 h-3.5 text-sky-400" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}<span>Pick Exact Positions (Own Wallet Slots)</span></span>
-                  <span className="text-[11px] text-slate-400">{showPositions ? 'Hide' : 'Expand'}</span>
+                <button type="button" onClick={() => setShowPositions((v) => !v)} aria-expanded={showPositions} className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-medium text-slate-200 hover:bg-slate-900/70 cursor-pointer text-left">
+                  <span className="flex items-center gap-1.5 min-w-0">{showPositions ? <ChevronDown className="w-3.5 h-3.5 text-sky-400 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />}<span>Pick Exact Positions (Own Wallet Slots)</span></span>
+                  <span className="text-[11px] text-slate-400 shrink-0">{showPositions ? 'Hide' : 'Expand'}</span>
@@ -102,3 +102,3 @@
-            <button type="button" onClick={() => setShowCharPicker((v) => !v)} aria-expanded={showCharPicker} className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-medium text-slate-200 hover:bg-slate-900/70 cursor-pointer">
-              <span className="flex items-center gap-1.5">{showCharPicker ? <ChevronDown className="w-3.5 h-3.5 text-sky-400" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}<span>Custom Character Distribution (Char Count)</span></span>
-              <span className="text-[11px] text-slate-400">{showCharPicker ? 'Hide' : 'Customize'}</span>
+            <button type="button" onClick={() => setShowCharPicker((v) => !v)} aria-expanded={showCharPicker} className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-medium text-slate-200 hover:bg-slate-900/70 cursor-pointer text-left">
+              <span className="flex items-center gap-1.5 min-w-0">{showCharPicker ? <ChevronDown className="w-3.5 h-3.5 text-sky-400 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />}<span>Custom Character Distribution (Char Count)</span></span>
+              <span className="text-[11px] text-slate-400 shrink-0">{showCharPicker ? 'Hide' : 'Customize'}</span>
@@ -112,3 +112,3 @@
-                      <div key={entry.char} className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-mono ${isSel ? 'border-sky-500/60 bg-sky-950/40 text-sky-200' : 'border-slate-800 bg-slate-950 text-slate-400'}`}>
-                        <button type="button" onClick={() => toggleChar(entry)} className="cursor-pointer font-semibold">&apos;{entry.char}&apos; ({entry.count})</button>
-                        {isSel && <input type="number" min={1} max={40} value={selectedChars[entry.char]} onChange={(e) => updateCharCount(entry.char, Number(e.target.value))} className="w-11 px-1 py-0.5 text-[11px] bg-slate-900 border border-slate-700 rounded text-center text-slate-100" />}
+                      <div key={entry.char} className={`inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 rounded-md border px-2 py-1 text-xs font-mono ${isSel ? 'border-sky-500/60 bg-sky-950/40 text-sky-200' : 'border-slate-800 bg-slate-950 text-slate-400'}`}>
+                        <button type="button" onClick={() => toggleChar(entry)} className="min-h-[36px] sm:min-h-0 cursor-pointer font-semibold">&apos;{entry.char}&apos; ({entry.count})</button>
+                        {isSel && <input type="number" min={1} max={40} value={selectedChars[entry.char]} onChange={(e) => updateCharCount(entry.char, Number(e.target.value))} className="w-12 sm:w-11 px-1 py-0.5 text-base sm:text-[11px] bg-slate-900 border border-slate-700 rounded text-center text-slate-100" />}
@@ -119 +119 @@
-                <div className="flex items-center justify-between gap-2 pt-1">
+                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
@@ -122 +122 @@
-                    <select value={comparator} onChange={(e) => setComparator(e.target.value === 'exact' ? 'exact' : 'at-least')} className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-200 text-[11px] font-mono">
+                    <select value={comparator} onChange={(e) => setComparator(e.target.value === 'exact' ? 'exact' : 'at-least')} className="min-h-[44px] sm:min-h-0 px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-200 text-base sm:text-[11px] font-mono">
@@ -126 +126 @@
-                  <span className="text-[11px] font-mono text-sky-300">{charDistPattern.label}</span>
+                  <span className="text-[11px] font-mono text-sky-300 break-words">{charDistPattern.label}</span>
@@ -129,2 +129,2 @@
-                  <button type="button" disabled={activeTargets.length === 0} onClick={() => openSameTab(charDistPattern)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-400 hover:bg-sky-300 disabled:opacity-40 text-slate-950 text-xs font-semibold cursor-pointer">Open in Vanity</button>
-                  <button type="button" disabled={activeTargets.length === 0} onClick={() => openNewTab(charDistPattern)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-slate-200 text-xs cursor-pointer"><ExternalLink className="w-3.5 h-3.5" />Open in New Tab</button>
+                  <button type="button" disabled={activeTargets.length === 0} onClick={() => openSameTab(charDistPattern)} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-400 hover:bg-sky-300 disabled:opacity-40 text-slate-950 text-xs font-semibold cursor-pointer">Open in Vanity</button>
+                  <button type="button" disabled={activeTargets.length === 0} onClick={() => openNewTab(charDistPattern)} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-slate-200 text-xs cursor-pointer"><ExternalLink className="w-3.5 h-3.5" />Open in New Tab</button>
@@ -137,3 +137,3 @@
-            <button type="button" onClick={() => setShowAllModes((v) => !v)} aria-expanded={showAllModes} className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-medium text-slate-200 hover:bg-slate-900/70 cursor-pointer">
-              <span className="flex items-center gap-1.5">{showAllModes ? <ChevronDown className="w-3.5 h-3.5 text-sky-400" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}<span>Browse All 12 Vanity Pattern Templates ({candidates.length})</span></span>
-              <span className="text-[11px] text-slate-400">{showAllModes ? 'Hide' : 'Expand'}</span>
+            <button type="button" onClick={() => setShowAllModes((v) => !v)} aria-expanded={showAllModes} className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-medium text-slate-200 hover:bg-slate-900/70 cursor-pointer text-left">
+              <span className="flex items-center gap-1.5 min-w-0">{showAllModes ? <ChevronDown className="w-3.5 h-3.5 text-sky-400 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />}<span>Browse All 12 Vanity Pattern Templates ({candidates.length})</span></span>
+              <span className="text-[11px] text-slate-400 shrink-0">{showAllModes ? 'Hide' : 'Expand'}</span>
diff -rU 0 /tmp/snap_t1/components/vault/sheet-activity-reconcile-panel.tsx components/vault/sheet-activity-reconcile-panel.tsx
--- /tmp/snap_t1/components/vault/sheet-activity-reconcile-panel.tsx	2026-12-11 12:00:47.213091115 +0000
+++ components/vault/sheet-activity-reconcile-panel.tsx	2026-12-11 12:27:32.369916543 +0000
@@ -29 +29 @@
-    <div role="region" aria-label="Sheet Error Notifications" className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-md w-full pointer-events-none px-3">
+    <div role="region" aria-label="Sheet Error Notifications" className="fixed left-0 right-0 sm:left-auto sm:right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4 z-50 flex flex-col gap-2 sm:max-w-md w-full pointer-events-none px-3">
@@ -38 +38 @@
-          <div className="flex items-start gap-2">
+          <div className="flex items-start gap-2 min-w-0">
@@ -40 +40 @@
-            <div>
+            <div className="min-w-0">
@@ -45 +45 @@
-          <button type="button" onClick={() => dismissSheetErrorToast(t.id)} aria-label="Dismiss toast" className="p-0.5 text-slate-300 hover:text-white cursor-pointer">
+          <button type="button" onClick={() => dismissSheetErrorToast(t.id)} aria-label="Dismiss toast" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-0.5 text-slate-300 hover:text-white cursor-pointer shrink-0">
@@ -81 +81 @@
-        <button type="button" disabled={isReconciling} onClick={() => void handleRunReconcile()} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-indigo-500/40 bg-indigo-950/40 text-indigo-200 hover:bg-indigo-900/50 cursor-pointer disabled:opacity-50 font-mono text-[11px]">
+        <button type="button" disabled={isReconciling} onClick={() => void handleRunReconcile()} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-indigo-500/40 bg-indigo-950/40 text-indigo-200 hover:bg-indigo-900/50 cursor-pointer disabled:opacity-50 font-mono text-[11px]">
diff -rU 0 /tmp/snap_t1/components/vault/sheet-migration-dialog.tsx components/vault/sheet-migration-dialog.tsx
--- /tmp/snap_t1/components/vault/sheet-migration-dialog.tsx	2026-12-11 12:00:47.222011142 +0000
+++ components/vault/sheet-migration-dialog.tsx	2026-12-11 12:30:52.577365397 +0000
@@ -89,6 +89,6 @@
-    <div role="dialog" aria-modal="true" aria-labelledby="migrate-to-sheet-title" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
-      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 shadow-2xl p-5 space-y-4">
-        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
-          <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm">
-            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
-            <h3 id="migrate-to-sheet-title">Migrate Wallets to Google Sheet</h3>
+    <div role="dialog" aria-modal="true" aria-labelledby="migrate-to-sheet-title" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm">
+      <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 shadow-2xl p-4 sm:p-5 space-y-4">
+        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
+          <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm min-w-0">
+            <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
+            <h3 id="migrate-to-sheet-title" className="truncate">Migrate Wallets to Google Sheet</h3>
@@ -96 +96 @@
-          <button type="button" disabled={isMigrating || isDeletingMongo} onClick={onClose} className="p-1 text-slate-400 hover:text-slate-200 rounded disabled:opacity-40 cursor-pointer"><X className="w-4 h-4" /></button>
+          <button type="button" disabled={isMigrating || isDeletingMongo} onClick={onClose} aria-label="Close migration dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 rounded disabled:opacity-40 cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
@@ -103 +103 @@
-              <select disabled={isMigrating} value={scope} onChange={(e) => setScope(e.target.value === 'all' ? 'all' : 'vanity-wordlist')} className="w-full px-2.5 py-1.5 rounded border border-slate-700 bg-slate-900 text-xs text-slate-100">
+              <select disabled={isMigrating} value={scope} onChange={(e) => setScope(e.target.value === 'all' ? 'all' : 'vanity-wordlist')} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded border border-slate-700 bg-slate-900 text-base sm:text-xs text-slate-100">
@@ -110 +110 @@
-              <input type="text" disabled={isMigrating} value={prefixFilter} onChange={(e) => setPrefixFilter(e.target.value)} placeholder="Optional prefix (e.g. V-, W-, Vanity)" className="w-full px-2.5 py-1.5 rounded border border-slate-700 bg-slate-900 text-xs font-mono text-slate-100" />
+              <input type="text" disabled={isMigrating} value={prefixFilter} onChange={(e) => setPrefixFilter(e.target.value)} placeholder="Optional prefix (e.g. V-, W-, Vanity)" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded border border-slate-700 bg-slate-900 text-base sm:text-xs font-mono text-slate-100" />
@@ -112 +112 @@
-            <div className="sm:col-span-2 flex items-center justify-between text-[11px] font-mono text-slate-400 pt-1">
+            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400 pt-1">
@@ -116 +116 @@
-                <button type="button" onClick={handleCheckSheetStatus} className="px-1.5 py-0.5 rounded border border-slate-700 bg-slate-900 text-[10px] text-sky-300 hover:bg-slate-800 cursor-pointer">Ping</button>
+                <button type="button" onClick={handleCheckSheetStatus} className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-1.5 py-0.5 rounded border border-slate-700 bg-slate-900 text-[10px] text-sky-300 hover:bg-slate-800 cursor-pointer">Ping</button>
@@ -156,2 +156,2 @@
-                  <input type="text" value={confirmDeleteText} onChange={(e) => setConfirmDeleteText(e.target.value)} placeholder="Type DELETE to confirm" className="flex-1 min-w-[140px] px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-xs font-mono text-slate-100" />
-                  <button type="button" disabled={confirmDeleteText !== 'DELETE' || isDeletingMongo} onClick={() => void handleDeleteFromMongo()} className="inline-flex items-center gap-1.5 px-3 py-1 rounded border border-rose-500/60 bg-rose-950/60 text-rose-200 hover:bg-rose-900/80 disabled:opacity-40 font-semibold cursor-pointer">
+                  <input type="text" value={confirmDeleteText} onChange={(e) => setConfirmDeleteText(e.target.value)} placeholder="Type DELETE to confirm" className="flex-1 min-w-[140px] min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-base sm:text-xs font-mono text-slate-100" />
+                  <button type="button" disabled={confirmDeleteText !== 'DELETE' || isDeletingMongo} onClick={() => void handleDeleteFromMongo()} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1 rounded border border-rose-500/60 bg-rose-950/60 text-rose-200 hover:bg-rose-900/80 disabled:opacity-40 font-semibold cursor-pointer">
@@ -183,2 +183,2 @@
-          <button type="button" disabled={isMigrating || isDeletingMongo} onClick={onClose} className="px-3 py-1.5 rounded border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer disabled:opacity-50">{progress?.status === 'completed' ? 'Close' : 'Cancel'}</button>
-          <button type="button" disabled={isMigrating || isDeletingMongo || candidateWallets.length === 0} onClick={() => void handleStartMigration(5)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-sky-500/50 bg-sky-950/60 text-sky-200 hover:bg-sky-900/70 font-medium cursor-pointer disabled:opacity-50">
+          <button type="button" disabled={isMigrating || isDeletingMongo} onClick={onClose} className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer disabled:opacity-50">{progress?.status === 'completed' ? 'Close' : 'Cancel'}</button>
+          <button type="button" disabled={isMigrating || isDeletingMongo || candidateWallets.length === 0} onClick={() => void handleStartMigration(5)} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-sky-500/50 bg-sky-950/60 text-sky-200 hover:bg-sky-900/70 font-medium cursor-pointer disabled:opacity-50">
@@ -187 +187 @@
-          <button type="button" disabled={isMigrating || isDeletingMongo || candidateWallets.length === 0} onClick={() => void handleStartMigration()} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 cursor-pointer disabled:opacity-50">
+          <button type="button" disabled={isMigrating || isDeletingMongo || candidateWallets.length === 0} onClick={() => void handleStartMigration()} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-4 py-1.5 rounded font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 cursor-pointer disabled:opacity-50">
diff -rU 0 /tmp/snap_t1/components/vault/site-login-form.tsx components/vault/site-login-form.tsx
--- /tmp/snap_t1/components/vault/site-login-form.tsx	2026-12-11 12:00:47.690590207 +0000
+++ components/vault/site-login-form.tsx	2026-12-11 12:32:43.149860294 +0000
@@ -106 +106 @@
-                className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
+                className="w-full min-h-[44px] pl-9 pr-3 py-2 text-base sm:text-sm font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
diff -rU 0 /tmp/snap_t1/components/vault/storage-limit-banner.tsx components/vault/storage-limit-banner.tsx
--- /tmp/snap_t1/components/vault/storage-limit-banner.tsx	2026-12-11 12:00:47.502415417 +0000
+++ components/vault/storage-limit-banner.tsx	2026-12-11 12:29:52.577743753 +0000
@@ -61 +61 @@
-      <div className="flex items-center gap-2">
+      <div className="flex flex-wrap items-center gap-2">
@@ -64 +64 @@
-          className="inline-flex items-center gap-1 px-2.5 py-1 rounded font-semibold bg-slate-950 border border-slate-700 text-sky-300 hover:text-sky-200"
+          className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded font-semibold bg-slate-950 border border-slate-700 text-sky-300 hover:text-sky-200"
@@ -66 +66 @@
-          <Settings className="w-3 h-3" />
+          <Settings className="w-3 h-3 shrink-0" />
@@ -73 +73 @@
-          className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
+          className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
@@ -100,4 +100,4 @@
-    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4">
-      <div className="w-full max-w-md rounded-lg border border-amber-500/50 bg-slate-950 p-5 shadow-2xl space-y-4">
-        <div className="flex items-center gap-2.5">
-          <Database className="w-5 h-5 text-amber-400 shrink-0" />
+    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4">
+      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-lg border border-amber-500/50 bg-slate-950 p-4 sm:p-5 shadow-2xl space-y-4">
+        <div className="flex items-start gap-2.5">
+          <Database className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
@@ -113 +113 @@
-        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
+        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
@@ -117 +117 @@
-            className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer"
+            className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer"
@@ -124 +124 @@
-            className="px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-md cursor-pointer"
+            className="min-h-[44px] sm:min-h-0 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-md cursor-pointer"
@@ -151,2 +151,2 @@
-    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4">
-      <div className="w-full max-w-md rounded-lg border border-sky-500/50 bg-slate-950 p-5 shadow-2xl space-y-4">
+    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4">
+      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-lg border border-sky-500/50 bg-slate-950 p-4 sm:p-5 shadow-2xl space-y-4">
@@ -168 +168 @@
-        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
+        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
@@ -172 +172 @@
-            className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer"
+            className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer"
@@ -179 +179 @@
-            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md cursor-pointer"
+            className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md cursor-pointer"
diff -rU 0 /tmp/snap_t1/components/vault/upload-secrets-dialog.tsx components/vault/upload-secrets-dialog.tsx
--- /tmp/snap_t1/components/vault/upload-secrets-dialog.tsx	2026-12-11 12:00:47.290836484 +0000
+++ components/vault/upload-secrets-dialog.tsx	2026-12-11 12:30:41.440753120 +0000
@@ -94,2 +94,2 @@
-    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
-      <div className="relative w-full max-w-lg rounded-xl border border-slate-800 bg-slate-900 shadow-2xl p-6 space-y-5">
+    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
+      <div className="relative w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-xl border border-slate-800 bg-slate-900 shadow-2xl p-4 sm:p-6 space-y-5">
@@ -97,2 +97,2 @@
-          <div className="flex items-center gap-2.5">
-            <div className="p-2 rounded-lg bg-sky-500/10 border border-sky-500/20 text-sky-400">
+          <div className="flex items-center gap-2.5 min-w-0">
+            <div className="p-2 rounded-lg bg-sky-500/10 border border-sky-500/20 text-sky-400 shrink-0">
@@ -101 +101 @@
-            <div>
+            <div className="min-w-0">
@@ -106 +106 @@
-          <button type="button" disabled={isProcessing} onClick={onClose} className="text-slate-400 hover:text-slate-200 cursor-pointer disabled:opacity-40">
+          <button type="button" disabled={isProcessing} onClick={onClose} aria-label="Close upload secrets dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center text-slate-400 hover:text-slate-200 cursor-pointer disabled:opacity-40 shrink-0">
@@ -119 +119 @@
-        <label className="flex items-center gap-2.5 text-xs text-slate-300 select-none cursor-pointer">
+        <label className="flex items-center gap-2.5 min-h-[44px] sm:min-h-0 text-xs text-slate-300 select-none cursor-pointer">
@@ -144 +144 @@
-            <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
+            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-center text-xs">
@@ -174,2 +174,2 @@
-        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-800">
-          <button type="button" disabled={isProcessing} onClick={onClose} className="px-4 py-2 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer disabled:opacity-40">
+        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-800">
+          <button type="button" disabled={isProcessing} onClick={onClose} className="min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer disabled:opacity-40">
@@ -183 +183 @@
-              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md cursor-pointer disabled:opacity-40"
+              className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md cursor-pointer disabled:opacity-40"
diff -rU 0 /tmp/snap_t1/components/vault/vault-list-actions-menu.tsx components/vault/vault-list-actions-menu.tsx
--- /tmp/snap_t1/components/vault/vault-list-actions-menu.tsx	2026-12-11 12:00:47.028204113 +0000
+++ components/vault/vault-list-actions-menu.tsx	2026-12-11 12:26:17.932716490 +0000
@@ -55 +55 @@
-      className="wallets-btn-press inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 text-xs font-medium text-slate-200 bg-slate-950 hover:bg-slate-900 border border-slate-800 rounded-md cursor-pointer"
+      className="wallets-btn-press inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-2.5 py-2 sm:py-1.5 text-xs font-medium text-slate-200 bg-slate-950 hover:bg-slate-900 border border-slate-800 rounded-md cursor-pointer"
@@ -61 +61 @@
-      <div className="wallets-popover-enter absolute right-0 mt-2 w-64 z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl py-1.5 text-xs divide-y divide-slate-800">
+      <div className="wallets-popover-enter max-sm:fixed max-sm:inset-x-3 max-sm:top-16 max-sm:w-auto sm:absolute sm:right-0 sm:mt-2 sm:w-64 max-w-[calc(100vw-1.5rem)] max-h-[78dvh] overflow-y-auto z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl py-1.5 text-xs divide-y divide-slate-800">
@@ -64 +64 @@
-            <label className="px-3.5 py-2 flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer select-none">
+            <label className="min-h-[44px] sm:min-h-0 px-3.5 py-2 flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer select-none">
@@ -78 +78 @@
-            className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
+            className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
@@ -88 +88 @@
-              className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-sky-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
+              className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-sky-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
@@ -98 +98 @@
-            className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
+            className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
@@ -108 +108 @@
-              className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
+              className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
@@ -119 +119 @@
-              className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
+              className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
@@ -131 +131 @@
-              className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-emerald-300 hover:bg-slate-800 cursor-pointer"
+              className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-emerald-300 hover:bg-slate-800 cursor-pointer"
@@ -141 +141 @@
-            className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-rose-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
+            className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-rose-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
diff -rU 0 /tmp/snap_t1/components/vault/vault-list-add-menu.tsx components/vault/vault-list-add-menu.tsx
--- /tmp/snap_t1/components/vault/vault-list-add-menu.tsx	2026-12-11 12:00:47.412996108 +0000
+++ components/vault/vault-list-add-menu.tsx	2026-12-11 12:26:21.263244670 +0000
@@ -34 +34 @@
-      className="wallets-btn-press inline-flex items-center gap-1.5 px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md cursor-pointer"
+      className="wallets-btn-press inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md cursor-pointer"
@@ -41 +41 @@
-      <div className="wallets-popover-enter absolute right-0 mt-2 w-56 z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl py-1.5 text-xs">
+      <div className="wallets-popover-enter max-sm:fixed max-sm:inset-x-3 max-sm:top-16 max-sm:w-auto sm:absolute sm:right-0 sm:mt-2 sm:w-56 max-w-[calc(100vw-1.5rem)] max-h-[75dvh] overflow-y-auto z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl py-1.5 text-xs">
@@ -45 +45 @@
-          className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"
+          className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"
@@ -53 +53 @@
-          className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"
+          className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"
@@ -61 +61 @@
-          className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"
+          className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"
@@ -69 +69 @@
-          className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"
+          className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"
@@ -77 +77 @@
-          className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"
+          className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"
@@ -85 +85 @@
-          className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"
+          className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800 cursor-pointer"
diff -rU 0 /tmp/snap_t1/components/vault/vault-list-filters-popover.tsx components/vault/vault-list-filters-popover.tsx
--- /tmp/snap_t1/components/vault/vault-list-filters-popover.tsx	2026-12-11 12:00:47.187911149 +0000
+++ components/vault/vault-list-filters-popover.tsx	2026-12-11 12:26:25.316548041 +0000
@@ -76 +76 @@
-    <div className="wallets-popover-enter fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:left-0 sm:top-auto sm:mt-2 w-auto sm:w-[440px] max-w-[calc(100vw-2rem)] max-h-[82vh] overflow-y-auto z-50 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-4 space-y-3">
+    <div className="wallets-popover-enter fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:left-0 sm:top-auto sm:mt-2 w-auto sm:w-[440px] max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-5.5rem-env(safe-area-inset-bottom,0px))] sm:max-h-[82vh] overflow-y-auto z-50 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3.5 sm:p-4 space-y-3">
@@ -80 +80 @@
-          <button type="button" onClick={onResetFilters} className="wallets-btn-press inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer">
+          <button type="button" onClick={onResetFilters} className="wallets-btn-press inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2 sm:px-0 text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer">
@@ -89 +89 @@
-          <select value={activeListId} onChange={(e) => onSelectList?.(e.target.value)} aria-label="Filter by list" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
+          <select value={activeListId} onChange={(e) => onSelectList?.(e.target.value)} aria-label="Filter by list" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
@@ -97 +97 @@
-          <select value={extraFilters.sourceFilter} onChange={(e) => onExtraFiltersChange?.({ ...extraFilters, sourceFilter: parseWalletSourceFilter(e.target.value) })} aria-label="Filter by source" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
+          <select value={extraFilters.sourceFilter} onChange={(e) => onExtraFiltersChange?.({ ...extraFilters, sourceFilter: parseWalletSourceFilter(e.target.value) })} aria-label="Filter by source" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
@@ -108 +108 @@
-          <select value={batchFilter} onChange={(e) => onBatchFilterChange(e.target.value)} aria-label="Filter by group or batch" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
+          <select value={batchFilter} onChange={(e) => onBatchFilterChange(e.target.value)} aria-label="Filter by group or batch" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
@@ -117 +117 @@
-          <input type="text" value={runIdFilter} onChange={(e) => onRunIdFilterChange?.(e.target.value)} placeholder="e.g. wl-run-... or batch-..." aria-label="Filter by run or batch ID" className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-200" />
+          <input type="text" value={runIdFilter} onChange={(e) => onRunIdFilterChange?.(e.target.value)} placeholder="e.g. wl-run-... or batch-..." aria-label="Filter by run or batch ID" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-200" />
@@ -122 +122 @@
-          <select value={chainFilter} onChange={(e) => onChainFilterChange(e.target.value)} aria-label="Filter by chain" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
+          <select value={chainFilter} onChange={(e) => onChainFilterChange(e.target.value)} aria-label="Filter by chain" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
@@ -130 +130 @@
-          <select value={typeFilter} onChange={(e) => onTypeFilterChange(parseWalletTypeFilter(e.target.value))} aria-label="Filter by wallet or address type" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
+          <select value={typeFilter} onChange={(e) => onTypeFilterChange(parseWalletTypeFilter(e.target.value))} aria-label="Filter by wallet or address type" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
@@ -140 +140 @@
-          <select value={statusFilter} onChange={(e) => onStatusFilterChange(parseBalanceFilterStatus(e.target.value))} aria-label="Filter by balance or activity status" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
+          <select value={statusFilter} onChange={(e) => onStatusFilterChange(parseBalanceFilterStatus(e.target.value))} aria-label="Filter by balance or activity status" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
@@ -150 +150 @@
-          <select value={extraFilters.keyLocationFilter !== 'all' ? extraFilters.keyLocationFilter : secretStateFilter === 'watch-only' || secretStateFilter === 'missing' ? secretStateFilter : 'all'} onChange={(e) => { const v = e.target.value; onExtraFiltersChange?.({ ...extraFilters, keyLocationFilter: parseKeyLocationFilter(v) }); onSecretStateFilterChange(parseSecretStateFilter(v === 'watch-only' || v === 'missing' ? v : 'all')) }} aria-label="Filter by key location" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
+          <select value={extraFilters.keyLocationFilter !== 'all' ? extraFilters.keyLocationFilter : secretStateFilter === 'watch-only' || secretStateFilter === 'missing' ? secretStateFilter : 'all'} onChange={(e) => { const v = e.target.value; onExtraFiltersChange?.({ ...extraFilters, keyLocationFilter: parseKeyLocationFilter(v) }); onSecretStateFilterChange(parseSecretStateFilter(v === 'watch-only' || v === 'missing' ? v : 'all')) }} aria-label="Filter by key location" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
@@ -159 +159 @@
-          <input type="date" value={extraFilters.dateFrom} onChange={(e) => onExtraFiltersChange?.({ ...extraFilters, dateFrom: e.target.value })} aria-label="Created from date" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200" />
+          <input type="date" value={extraFilters.dateFrom} onChange={(e) => onExtraFiltersChange?.({ ...extraFilters, dateFrom: e.target.value })} aria-label="Created from date" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200" />
@@ -164 +164 @@
-          <input type="date" value={extraFilters.dateTo} onChange={(e) => onExtraFiltersChange?.({ ...extraFilters, dateTo: e.target.value })} aria-label="Created to date" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200" />
+          <input type="date" value={extraFilters.dateTo} onChange={(e) => onExtraFiltersChange?.({ ...extraFilters, dateTo: e.target.value })} aria-label="Created to date" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200" />
@@ -169 +169 @@
-          <select value={sortBy} onChange={(e) => onSortChange(parseBalanceSortField(e.target.value))} aria-label="Sort wallets" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
+          <select value={sortBy} onChange={(e) => onSortChange(parseBalanceSortField(e.target.value))} aria-label="Sort wallets" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
diff -rU 0 /tmp/snap_t1/components/vault/vault-list-selection-bar.tsx components/vault/vault-list-selection-bar.tsx
--- /tmp/snap_t1/components/vault/vault-list-selection-bar.tsx	2026-12-11 12:00:47.047426610 +0000
+++ components/vault/vault-list-selection-bar.tsx	2026-12-11 12:26:43.066556815 +0000
@@ -43,2 +43,2 @@
-    <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-sky-500/40 bg-slate-950/95 backdrop-blur-xs text-xs">
-      <div className="flex flex-wrap items-center gap-3">
+    <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2 border-b border-sky-500/40 bg-slate-950/95 backdrop-blur-xs text-xs">
+      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
@@ -49 +49 @@
-        <label className="inline-flex items-center gap-1.5 text-sky-400 hover:text-sky-300 font-medium cursor-pointer select-none">
+        <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-sky-400 hover:text-sky-300 font-medium cursor-pointer select-none">
@@ -60 +60 @@
-            className="underline underline-offset-2 cursor-pointer"
+            className="min-h-[44px] sm:min-h-0 inline-flex items-center underline underline-offset-2 cursor-pointer"
@@ -68 +68 @@
-          className="text-slate-400 hover:text-slate-200 underline underline-offset-2 cursor-pointer"
+          className="min-h-[44px] sm:min-h-0 inline-flex items-center text-slate-400 hover:text-slate-200 underline underline-offset-2 cursor-pointer"
@@ -86 +86 @@
-            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-sky-950/80 border border-sky-500/40 text-sky-200 hover:bg-sky-900/70 disabled:opacity-40 font-medium cursor-pointer"
+            className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-sky-950/80 border border-sky-500/40 text-sky-200 hover:bg-sky-900/70 disabled:opacity-40 font-medium cursor-pointer"
@@ -96 +96 @@
-            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-950/80 border border-rose-500/50 text-rose-200 hover:bg-rose-900/70 font-medium cursor-pointer"
+            className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-950/80 border border-rose-500/50 text-rose-200 hover:bg-rose-900/70 font-medium cursor-pointer"
@@ -106 +106 @@
-            className="px-2.5 py-1 rounded bg-emerald-950/80 border border-emerald-500/40 text-emerald-200 hover:bg-emerald-900/70 font-medium cursor-pointer"
+            className="min-h-[44px] sm:min-h-0 inline-flex items-center px-2.5 py-1 rounded bg-emerald-950/80 border border-emerald-500/40 text-emerald-200 hover:bg-emerald-900/70 font-medium cursor-pointer"
@@ -114 +114 @@
-          className="px-2.5 py-1 rounded bg-rose-950/80 border border-rose-500/40 text-rose-200 hover:bg-rose-900/70 font-medium cursor-pointer"
+          className="min-h-[44px] sm:min-h-0 inline-flex items-center px-2.5 py-1 rounded bg-rose-950/80 border border-rose-500/40 text-rose-200 hover:bg-rose-900/70 font-medium cursor-pointer"
diff -rU 0 /tmp/snap_t1/components/vault/vault-list-toolbar.tsx components/vault/vault-list-toolbar.tsx
--- /tmp/snap_t1/components/vault/vault-list-toolbar.tsx	2026-12-11 12:00:47.599233610 +0000
+++ components/vault/vault-list-toolbar.tsx	2026-12-11 12:26:32.924477292 +0000
@@ -96 +96 @@
-        <div>
+        <div className="min-w-0">
@@ -98 +98 @@
-          <p className="text-xs text-slate-400">
+          <p className="text-xs text-slate-400 break-words">
@@ -104 +104 @@
-        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
+        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0">
@@ -119 +119 @@
-            className="w-full sm:w-60 px-3 py-2 sm:py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200 focus:outline-none focus:border-sky-500"
+            className="w-full sm:w-60 min-h-[44px] sm:min-h-0 px-3 py-2 sm:py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200 focus:outline-none focus:border-sky-500"
@@ -125 +125 @@
-              className={`wallets-btn-press inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
+              className={`wallets-btn-press inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-2 sm:py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
diff -rU 0 /tmp/snap_t1/components/vault/wallet-detail-drawer.tsx components/vault/wallet-detail-drawer.tsx
--- /tmp/snap_t1/components/vault/wallet-detail-drawer.tsx	2026-12-11 12:00:47.446407996 +0000
+++ components/vault/wallet-detail-drawer.tsx	2026-12-11 12:26:53.284415534 +0000
@@ -80 +80 @@
-      <div className="w-full max-w-xl h-full overflow-y-auto border-l border-slate-800 bg-slate-950 p-5 shadow-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
+      <div className="w-full max-w-xl h-full overflow-y-auto border-l border-slate-800 bg-slate-950 p-3.5 sm:p-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] sm:pb-5 shadow-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
@@ -82,4 +82,4 @@
-          <div>
-            <div className="flex items-center gap-2">
-              <h3 className="text-sm font-semibold text-slate-100">{row.label}</h3>
-              <span className="px-2 py-0.5 text-[10px] font-mono uppercase rounded bg-slate-900 border border-slate-700 text-sky-300">
+          <div className="min-w-0 flex-1">
+            <div className="flex flex-wrap items-center gap-2 min-w-0">
+              <h3 className="text-sm font-semibold text-slate-100 break-words">{row.label}</h3>
+              <span className="px-2 py-0.5 text-[10px] font-mono uppercase rounded bg-slate-900 border border-slate-700 text-sky-300 shrink-0">
@@ -89 +89 @@
-            <p className="text-[11px] font-mono text-slate-400 mt-0.5">Batch: {row.batchTag}{row.runId ? ` · Run: ${row.runId}` : ''}</p>
+            <p className="text-[11px] font-mono text-slate-400 mt-0.5 break-all">Batch: {row.batchTag}{row.runId ? ` · Run: ${row.runId}` : ''}</p>
@@ -91 +91 @@
-          <button type="button" onClick={onClose} aria-label="Close detail drawer" className="p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-900 cursor-pointer">
+          <button type="button" onClick={onClose} aria-label="Close detail drawer" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-900 cursor-pointer shrink-0">
@@ -105 +105 @@
-            <button type="button" onClick={() => void handleCopy()} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-sky-400 text-slate-950 hover:bg-sky-300 cursor-pointer">
+            <button type="button" onClick={() => void handleCopy()} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-sky-400 text-slate-950 hover:bg-sky-300 cursor-pointer">
@@ -109 +109 @@
-            <button type="button" onClick={() => setQuickUseOpen(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-amber-400 text-slate-950 hover:bg-amber-300 cursor-pointer">
+            <button type="button" onClick={() => setQuickUseOpen(true)} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-amber-400 text-slate-950 hover:bg-amber-300 cursor-pointer">
@@ -113 +113 @@
-              <button type="button" onClick={() => onToggleTrack(row)} className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border cursor-pointer ${row.isTracked ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300' : 'bg-slate-950 border-slate-700 text-slate-200 hover:bg-slate-800'}`}>
+              <button type="button" onClick={() => onToggleTrack(row)} className={`min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border cursor-pointer ${row.isTracked ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300' : 'bg-slate-950 border-slate-700 text-slate-200 hover:bg-slate-800'}`}>
diff -rU 0 /tmp/snap_t1/components/vault/wallets-ownership-tabs-bar.tsx components/vault/wallets-ownership-tabs-bar.tsx
--- /tmp/snap_t1/components/vault/wallets-ownership-tabs-bar.tsx	2026-12-11 12:00:46.991272724 +0000
+++ components/vault/wallets-ownership-tabs-bar.tsx	2026-12-11 12:26:49.251182444 +0000
@@ -47 +47 @@
-    <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 border-b border-slate-800 bg-slate-950/80 text-xs">
+    <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 sm:px-4 py-2.5 border-b border-slate-800 bg-slate-950/80 text-xs">
@@ -54 +54 @@
-          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
+          className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
@@ -72 +72 @@
-          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
+          className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
@@ -90 +90 @@
-          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
+          className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
@@ -105 +105 @@
-        <div className="flex flex-wrap items-center gap-2 font-mono">
+        <div className="flex flex-wrap items-center gap-2 font-mono w-full lg:w-auto min-w-0">
@@ -107 +107 @@
-            <label className="inline-flex items-center gap-1.5 text-slate-300">
+            <label className="inline-flex items-center gap-1.5 text-slate-300 max-w-full">
@@ -114 +114 @@
-                className="px-2 py-1 bg-slate-900 border border-slate-700 rounded text-slate-100 text-xs disabled:opacity-50"
+                className="min-h-[44px] sm:min-h-0 max-w-full px-2 py-1 bg-slate-900 border border-slate-700 rounded text-slate-100 text-base sm:text-xs disabled:opacity-50"
@@ -122 +122 @@
-          <label className="inline-flex items-center gap-1.5 text-slate-300">
+          <label className="inline-flex items-center gap-1.5 text-slate-300 max-w-full min-w-0">
@@ -128 +128 @@
-              className="px-2 py-1 bg-slate-900 border border-slate-700 rounded text-slate-100 text-xs"
+              className="min-h-[44px] sm:min-h-0 max-w-[200px] sm:max-w-none px-2 py-1 bg-slate-900 border border-slate-700 rounded text-slate-100 text-base sm:text-xs"
@@ -141 +141 @@
-            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-sky-500/40 bg-sky-950/40 text-sky-300 hover:bg-sky-900/50 font-sans"
+            className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded border border-sky-500/40 bg-sky-950/40 text-sky-300 hover:bg-sky-900/50 font-sans max-w-full"
@@ -143 +143 @@
-            <span>{effectiveRunId ? `View run ${effectiveRunId} in Vanity history` : 'Open Vanity history'}</span>
+            <span className="truncate">{effectiveRunId ? `View run ${effectiveRunId} in Vanity history` : 'Open Vanity history'}</span>
@@ -147 +147 @@
-          <div className="inline-flex items-center gap-1.5 font-sans">
+          <div className="inline-flex flex-wrap items-center gap-1.5 font-sans max-w-full">
@@ -152 +152 @@
-              className="px-2 py-1 bg-slate-900 border border-slate-700 rounded text-slate-100 text-xs"
+              className="min-h-[44px] sm:min-h-0 max-w-full px-2 py-1 bg-slate-900 border border-slate-700 rounded text-slate-100 text-base sm:text-xs"
@@ -163 +163 @@
-              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-400 text-slate-950 font-semibold hover:bg-emerald-300 disabled:opacity-40 cursor-pointer"
+              className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-400 text-slate-950 font-semibold hover:bg-emerald-300 disabled:opacity-40 cursor-pointer"
diff -rU 0 /tmp/snap_t1/components/vault/wallets-storage-popover.tsx components/vault/wallets-storage-popover.tsx
--- /tmp/snap_t1/components/vault/wallets-storage-popover.tsx	2026-12-11 12:00:47.569998396 +0000
+++ components/vault/wallets-storage-popover.tsx	2026-12-11 12:26:03.138438161 +0000
@@ -96 +96 @@
-        className="wallets-btn-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-800 bg-slate-950 text-slate-200 hover:bg-slate-900 cursor-pointer"
+        className="wallets-btn-press inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-800 bg-slate-950 text-slate-200 hover:bg-slate-900 cursor-pointer"
@@ -111 +111 @@
-        <div className="wallets-popover-enter absolute right-0 mt-1.5 w-96 z-50 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3.5 space-y-3 text-xs">
+        <div className="wallets-popover-enter max-sm:fixed max-sm:inset-x-3 max-sm:top-16 max-sm:w-auto sm:absolute sm:right-0 sm:mt-1.5 sm:w-96 max-w-[calc(100vw-1.5rem)] max-h-[80dvh] overflow-y-auto z-50 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3.5 space-y-3 text-xs">
@@ -126 +126 @@
-                className="px-1.5 py-0.5 rounded border border-slate-700 bg-slate-950 text-[10px] text-sky-300 hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
+                className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-1.5 py-1 sm:py-0.5 rounded border border-slate-700 bg-slate-950 text-[10px] text-sky-300 hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
@@ -139 +139 @@
-            <button type="button" disabled={isSyncing} onClick={() => void handleSyncFromSheet()} className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded border border-sky-500/40 bg-sky-950/40 text-sky-200 hover:bg-sky-900/50 cursor-pointer disabled:opacity-50 font-mono text-[11px]">
+            <button type="button" disabled={isSyncing} onClick={() => void handleSyncFromSheet()} className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded border border-sky-500/40 bg-sky-950/40 text-sky-200 hover:bg-sky-900/50 cursor-pointer disabled:opacity-50 font-mono text-[11px]">
@@ -143 +143 @@
-            <button type="button" onClick={() => { setOpen(false); onOpenMigrate() }} className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded border border-emerald-500/40 bg-emerald-950/40 text-emerald-200 hover:bg-emerald-900/50 cursor-pointer font-mono text-[11px]">
+            <button type="button" onClick={() => { setOpen(false); onOpenMigrate() }} className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded border border-emerald-500/40 bg-emerald-950/40 text-emerald-200 hover:bg-emerald-900/50 cursor-pointer font-mono text-[11px]">
diff -rU 0 /tmp/snap_t1/components/vault/wallets-tabs-shell.tsx components/vault/wallets-tabs-shell.tsx
--- /tmp/snap_t1/components/vault/wallets-tabs-shell.tsx	2026-12-11 12:00:47.616533770 +0000
+++ components/vault/wallets-tabs-shell.tsx	2026-12-11 12:27:25.866000854 +0000
@@ -103 +103 @@
-              className={`wallets-btn-press inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
+              className={`wallets-btn-press inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
@@ -162 +162 @@
-          className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none"
+          className="fixed left-3 right-3 sm:left-auto sm:right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4 z-50 flex flex-col gap-2 sm:max-w-sm sm:w-full pointer-events-none"
@@ -189 +189 @@
-                className="wallets-btn-press p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0"
+                className="wallets-btn-press min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0"
diff -rU 0 /tmp/snap_t1/components/vault/wallet-table-row-menu.tsx components/vault/wallet-table-row-menu.tsx
--- /tmp/snap_t1/components/vault/wallet-table-row-menu.tsx	2026-12-11 12:00:47.818460884 +0000
+++ components/vault/wallet-table-row-menu.tsx	2026-12-11 12:26:56.752934303 +0000
@@ -160 +160 @@
-        className="wallets-btn-press inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 disabled:opacity-40 cursor-pointer shrink-0"
+        className="wallets-btn-press inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 disabled:opacity-40 cursor-pointer shrink-0"
@@ -170 +170 @@
-        className="wallets-btn-press inline-flex items-center justify-center p-1 text-[11px] font-semibold text-sky-200 bg-sky-950/70 border border-sky-500/40 rounded hover:bg-sky-900/80 cursor-pointer shrink-0"
+        className="wallets-btn-press inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-1 text-[11px] font-semibold text-sky-200 bg-sky-950/70 border border-sky-500/40 rounded hover:bg-sky-900/80 cursor-pointer shrink-0"
diff -rU 0 /tmp/snap_t1/components/vault/wallet-table-row.tsx components/vault/wallet-table-row.tsx
--- /tmp/snap_t1/components/vault/wallet-table-row.tsx	2026-12-11 12:00:47.385591388 +0000
+++ components/vault/wallet-table-row.tsx	2026-12-11 12:26:56.094386622 +0000
@@ -121,2 +121,4 @@
-      <td className="py-2.5 px-2 sm:px-2.5 w-8 sm:w-9 align-top">
-        <input type="checkbox" checked={selected} onChange={() => onToggleSelect(row.rowKey)} aria-label={`Select ${row.label}`} className="rounded border-slate-700 bg-slate-950 text-sky-400 focus:ring-0 cursor-pointer" />
+      <td className="py-2.5 px-2 sm:px-2.5 w-10 sm:w-9 align-top">
+        <label className="min-h-[44px] min-w-[36px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center cursor-pointer">
+          <input type="checkbox" checked={selected} onChange={() => onToggleSelect(row.rowKey)} aria-label={`Select ${row.label}`} className="rounded border-slate-700 bg-slate-950 text-sky-400 focus:ring-0 cursor-pointer" />
+        </label>
@@ -129,2 +131,2 @@
-              <input type="text" value={labelDraft} onChange={(e) => setLabelDraft(e.target.value)} className="w-24 px-1.5 py-0.5 text-xs bg-slate-950 border border-sky-500 rounded text-slate-100" />
-              <button type="button" onClick={() => void handleCommitLabel()} className="wallets-btn-press px-1.5 py-0.5 text-[11px] bg-sky-400 text-slate-950 font-semibold rounded cursor-pointer">Save</button>
+              <input type="text" value={labelDraft} onChange={(e) => setLabelDraft(e.target.value)} className="w-24 min-h-[44px] sm:min-h-0 px-1.5 py-0.5 text-base sm:text-xs bg-slate-950 border border-sky-500 rounded text-slate-100" />
+              <button type="button" onClick={() => void handleCommitLabel()} className="wallets-btn-press min-h-[44px] sm:min-h-0 px-2.5 sm:px-1.5 py-0.5 text-[11px] bg-sky-400 text-slate-950 font-semibold rounded cursor-pointer">Save</button>
@@ -143 +145 @@
-              {editableId && <button type="button" onClick={() => { setLabelDraft(row.label); setIsEditing(true) }} className="wallets-btn-press text-slate-500 hover:text-slate-300 cursor-pointer shrink-0" title="Edit label"><Edit3 className="w-3 h-3" /></button>}
+              {editableId && <button type="button" onClick={() => { setLabelDraft(row.label); setIsEditing(true) }} className="wallets-btn-press min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center text-slate-500 hover:text-slate-300 cursor-pointer shrink-0" title="Edit label"><Edit3 className="w-3 h-3" /></button>}
@@ -230 +232 @@
-                className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded cursor-pointer shrink-0"
+                className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 sm:px-1.5 py-0.5 text-[10px] font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded cursor-pointer shrink-0"
diff -rU 0 /tmp/snap_t1/components/vault/wordlist-controls-card.tsx components/vault/wordlist-controls-card.tsx
--- /tmp/snap_t1/components/vault/wordlist-controls-card.tsx	2026-12-11 12:00:47.007899785 +0000
+++ components/vault/wordlist-controls-card.tsx	2026-12-11 12:28:04.104989178 +0000
@@ -66 +66 @@
-        <div className="min-w-[260px]">
+        <div className="w-full sm:w-auto sm:min-w-[260px]">
@@ -68 +68 @@
-          <div className="grid grid-cols-6 h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
+          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 min-h-[44px] sm:min-h-0 sm:h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
@@ -70 +70 @@
-              <button key={item.id} type="button" disabled={isRunning} onClick={() => setChainTarget(item.id)} className={`text-xs font-medium rounded cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${chainTarget === item.id ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>{item.label}</button>
+              <button key={item.id} type="button" disabled={isRunning} onClick={() => setChainTarget(item.id)} className={`min-h-[38px] sm:min-h-0 text-xs font-medium rounded cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${chainTarget === item.id ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>{item.label}</button>
@@ -74 +74 @@
-        <div className="min-w-[285px]">
+        <div className="w-full sm:w-auto sm:min-w-[285px]">
@@ -76 +76 @@
-          <div className="flex items-center gap-1 h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
+          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1 min-h-[44px] sm:min-h-0 sm:h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
@@ -78 +78 @@
-              <button key={m.id} type="button" disabled={isRunning} onClick={() => setOrderingMode(m.id)} className={`px-2.5 h-full text-xs font-medium rounded cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${orderingMode === m.id ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>{m.label}</button>
+              <button key={m.id} type="button" disabled={isRunning} onClick={() => setOrderingMode(m.id)} className={`flex-1 sm:flex-none min-h-[38px] sm:min-h-0 px-2.5 sm:h-full text-xs font-medium rounded cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${orderingMode === m.id ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>{m.label}</button>
@@ -83 +83 @@
-          <div className="min-w-[180px]">
+          <div className="w-full sm:w-auto sm:min-w-[180px]">
@@ -85,3 +85,3 @@
-            <div className="grid grid-cols-2 h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
-              <button type="button" disabled={isRunning} onClick={() => setSecretType('seed')} className={`text-xs font-medium rounded cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${secretType === 'seed' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>Seed phrase</button>
-              <button type="button" disabled={isRunning} onClick={() => setSecretType('private-key')} className={`text-xs font-medium rounded cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${secretType === 'private-key' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>{rawKeyLabel}</button>
+            <div className="grid grid-cols-2 gap-1 min-h-[44px] sm:min-h-0 sm:h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
+              <button type="button" disabled={isRunning} onClick={() => setSecretType('seed')} className={`min-h-[38px] sm:min-h-0 text-xs font-medium rounded cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${secretType === 'seed' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>Seed phrase</button>
+              <button type="button" disabled={isRunning} onClick={() => setSecretType('private-key')} className={`min-h-[38px] sm:min-h-0 text-xs font-medium rounded cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${secretType === 'private-key' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>{rawKeyLabel}</button>
@@ -92 +92 @@
-          <div className="min-w-[115px]">
+          <div className="w-full sm:w-auto sm:min-w-[115px]">
@@ -94 +94 @@
-            <div className="grid grid-cols-2 h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
+            <div className="grid grid-cols-2 gap-1 min-h-[44px] sm:min-h-0 sm:h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
@@ -96 +96 @@
-                <button key={wc} type="button" disabled={isRunning} onClick={() => setWordCount(wc)} className={`text-xs font-medium rounded cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${wordCount === wc ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>{wc}w</button>
+                <button key={wc} type="button" disabled={isRunning} onClick={() => setWordCount(wc)} className={`min-h-[38px] sm:min-h-0 text-xs font-medium rounded cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${wordCount === wc ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>{wc}w</button>
@@ -102 +102 @@
-          <div className="min-w-[165px]">
+          <div className="w-full sm:w-auto sm:min-w-[165px]">
@@ -104 +104 @@
-            <select id="btc-address-type-select" disabled={isRunning} value={addressType} onChange={(e) => { const next = findBitcoinAddressType(e.target.value); if (next) setAddressType(next) }} className="w-full h-9 px-2.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500 disabled:opacity-50 cursor-pointer">
+            <select id="btc-address-type-select" disabled={isRunning} value={addressType} onChange={(e) => { const next = findBitcoinAddressType(e.target.value); if (next) setAddressType(next) }} className="w-full min-h-[44px] sm:min-h-0 sm:h-9 px-2.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500 disabled:opacity-50 cursor-pointer">
@@ -109 +109 @@
-        <div className="ml-auto inline-flex items-center px-2.5 h-9 rounded-md border border-slate-800 bg-slate-950/90 font-mono text-[11px] text-sky-300 whitespace-nowrap shrink-0">{formatChip}</div>
+        <div className="w-full sm:w-auto sm:ml-auto inline-flex items-center px-2.5 min-h-[36px] py-1 rounded-md border border-slate-800 bg-slate-950/90 font-mono text-[11px] text-sky-300 max-w-full overflow-hidden"><span className="truncate">{formatChip}</span></div>
@@ -115 +115 @@
-          <div className="grid grid-cols-3 h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
+          <div className="grid grid-cols-3 gap-1 min-h-[44px] sm:min-h-0 sm:h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
@@ -117 +117 @@
-              <button key={m.id} type="button" disabled={isRunning} onClick={() => setRunMode(m.id)} className={`text-[11px] sm:text-xs font-medium rounded truncate px-1 cursor-pointer disabled:cursor-not-allowed ${runMode === m.id ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>{m.label}</button>
+              <button key={m.id} type="button" disabled={isRunning} onClick={() => setRunMode(m.id)} className={`min-h-[38px] sm:min-h-0 text-[11px] sm:text-xs font-medium rounded truncate px-1 cursor-pointer disabled:cursor-not-allowed ${runMode === m.id ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>{m.label}</button>
@@ -125 +125 @@
-              : <div className="h-9 px-3 flex items-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-950/20 text-xs font-mono text-sky-300"><InfinityIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" /><span>Newest 1,000 in memory</span></div>}
+              : <div className="min-h-[44px] sm:h-9 px-3 flex items-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-950/20 text-xs font-mono text-sky-300"><InfinityIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" /><span>Newest 1,000 in memory</span></div>}
@@ -129 +129 @@
-          <div className="grid grid-cols-3 h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
+          <div className="grid grid-cols-3 gap-1 min-h-[44px] sm:min-h-0 sm:h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
@@ -131 +131 @@
-              <button key={t} type="button" disabled={isRunning} onClick={() => setThrottle(t)} className={`text-xs font-medium rounded cursor-pointer disabled:cursor-not-allowed ${throttle === t ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>{t}</button>
+              <button key={t} type="button" disabled={isRunning} onClick={() => setThrottle(t)} className={`min-h-[38px] sm:min-h-0 text-xs font-medium rounded cursor-pointer disabled:cursor-not-allowed ${throttle === t ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>{t}</button>
@@ -137 +137 @@
-          <input id="wl-prefix" type="text" disabled={isRunning} value={labelPrefix} onChange={(e) => setLabelPrefix(e.target.value)} placeholder="W-" className="w-full h-9 px-2.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500 disabled:opacity-50" />
+          <input id="wl-prefix" type="text" disabled={isRunning} value={labelPrefix} onChange={(e) => setLabelPrefix(e.target.value)} placeholder="W-" className="w-full min-h-[44px] sm:h-9 px-2.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500 disabled:opacity-50" />
@@ -139 +139 @@
-        <div className="sm:col-span-2 lg:col-span-2 sticky bottom-2 z-30 sm:static">
+        <div className="sm:col-span-2 lg:col-span-2 sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] z-30 md:static">
@@ -141 +141 @@
-          <button type="button" disabled={!isRunning && !canStart} onClick={isRunning ? onStop : onStart} className={`w-full h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold rounded-md shadow-lg sm:shadow-none transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0 ${isRunning ? 'bg-rose-600 hover:bg-rose-500 text-white' : 'bg-sky-400 hover:bg-sky-300 text-slate-950'}`}>
+          <button type="button" disabled={!isRunning && !canStart} onClick={isRunning ? onStop : onStart} className={`w-full min-h-[44px] sm:h-9 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold rounded-md shadow-lg md:shadow-none transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0 ${isRunning ? 'bg-rose-600 hover:bg-rose-500 text-white' : 'bg-sky-400 hover:bg-sky-300 text-slate-950'}`}>
diff -rU 0 /tmp/snap_t1/components/vault/wordlist-directory-section.tsx components/vault/wordlist-directory-section.tsx
--- /tmp/snap_t1/components/vault/wordlist-directory-section.tsx	2026-12-11 12:00:47.066600808 +0000
+++ components/vault/wordlist-directory-section.tsx	2026-12-11 12:27:57.568906378 +0000
@@ -89,2 +89,2 @@
-        <div role="status" aria-live="polite" className="fixed bottom-4 right-4 z-50 inline-flex items-center gap-2 rounded-md border border-emerald-500/40 bg-slate-950/95 px-3.5 py-2 text-xs font-medium text-emerald-300 shadow-lg">
-          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /><span>{toastWord}</span>
+        <div role="status" aria-live="polite" className="fixed left-3 right-3 sm:left-auto sm:right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4 z-50 inline-flex items-center gap-2 rounded-md border border-emerald-500/40 bg-slate-950/95 px-3.5 py-2.5 text-xs font-medium text-emerald-300 shadow-lg max-w-[calc(100vw-1.5rem)]">
+          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /><span className="break-words">{toastWord}</span>
@@ -109 +109 @@
-            className={`px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-100 ${FOCUS_RING}`}
+            className={`w-full sm:w-auto min-h-[44px] sm:min-h-0 px-3 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-100 ${FOCUS_RING}`}
@@ -115,2 +115,2 @@
-            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
-            <input type="search" value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); setScrollTop(0) }} placeholder="Search prefix, word, or index..." className={`w-full pl-8 pr-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-100 ${FOCUS_RING}`} />
+            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
+            <input type="search" value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); setScrollTop(0) }} placeholder="Search prefix, word, or index..." className={`w-full min-h-[44px] sm:min-h-0 pl-8 pr-3 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-100 ${FOCUS_RING}`} />
@@ -119 +119 @@
-          <button type="button" onClick={() => handleExport('txt')} className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0 ${FOCUS_RING}`}>
+          <button type="button" onClick={() => handleExport('txt')} className={`min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0 ${FOCUS_RING}`}>
@@ -122 +122 @@
-          <button type="button" onClick={() => handleExport('csv')} className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0 ${FOCUS_RING}`}>
+          <button type="button" onClick={() => handleExport('csv')} className={`min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0 ${FOCUS_RING}`}>
@@ -130 +130 @@
-          <button key={letter} type="button" onClick={() => { setLetterFilter(letter); setScrollTop(0) }} className={`px-2.5 py-1 rounded font-mono text-xs cursor-pointer whitespace-nowrap shrink-0 ${FOCUS_RING} ${letterFilter === letter ? 'bg-sky-400 text-slate-950 font-semibold' : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-slate-200'}`}>
+          <button key={letter} type="button" onClick={() => { setLetterFilter(letter); setScrollTop(0) }} className={`min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center px-2.5 py-1 rounded font-mono text-xs cursor-pointer whitespace-nowrap shrink-0 ${FOCUS_RING} ${letterFilter === letter ? 'bg-sky-400 text-slate-950 font-semibold' : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-slate-200'}`}>
@@ -140 +140 @@
-            <button key={entry.index} type="button" onClick={() => setSearchQuery(entry.word)} className={`px-2.5 py-1 font-mono text-xs bg-slate-950 border border-slate-800 rounded hover:border-sky-500 text-slate-200 cursor-pointer ${FOCUS_RING}`}>
+            <button key={entry.index} type="button" onClick={() => setSearchQuery(entry.word)} className={`min-h-[44px] sm:min-h-0 inline-flex items-center px-2.5 py-1 font-mono text-xs bg-slate-950 border border-slate-800 rounded hover:border-sky-500 text-slate-200 cursor-pointer ${FOCUS_RING}`}>

```
