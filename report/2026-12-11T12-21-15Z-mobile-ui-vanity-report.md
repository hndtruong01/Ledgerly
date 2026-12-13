# Vanity Page Mobile UI Audit & Fixes Report

**Timestamp (UTC):** 2026-12-11T12:21:15Z
**Target Widths Audited:** 360px, 390px, 430px
**Scope:** Vanity Generator page across all 4 tabs (`Search`, `Quick Start`, `Presets & History`, `Diagnostics`)

## Verification Environment & Playwright Availability

- `which playwright chromium google-chrome 2>&1; echo PW_EXIT:$?` exited with `PW_EXIT:1` (no Playwright or headless Chromium browser binary is available in this sandbox).
- Consequently, **no visual/browser DOM pass was executed** and no visual pass is claimed. All findings and remediations below are based on a static audit of CSS widths, `whitespace-nowrap` / flex-wrap / grid classes, overlay positioning, safe-area inset spacing, and touch target heights (`min-h-[44px]` / `min-w-[44px]`), followed by TypeScript typechecking and ESLint verification.

## Static Overflow & Mobile Audit (Before vs After at 360px, 390px, 430px)

### 1. Horizontal Overflow & Line Wrapping (`scrollWidth <= innerWidth`)

| Tab / Surface | Element / Class Before | Overflow Risk at 360 / 390 / 430 px | Fix Applied (After) |
|---|---|---|---|
| **Search & Page Root** | `vanity-panel.tsx`: container lacked horizontal clip; dismissible funnel notice lacked wrapping and mobile touch height; bottom padding did not account for stacked `VanityStickyDock` + `MobileBottomNav` + safe-area inset | Sticky overlays or long tokens risk horizontal page scroll; bottom rows covered by sticky dock & bottom nav | Added `overflow-x-clip`, wrapped notice row with `min-h-[44px] sm:min-h-0`, and expanded bottom padding (`pb-[calc(10rem+env(safe-area-inset-bottom,0px))] md:pb-16`) while keeping file at 279 lines (under 280 cap) |
| **Search — Mode Header & Popovers** | `vanity-search-header.tsx`: chain-mode pill row could push container wider; Storage & Gear popovers used desktop `w-80`/`w-72` right-aligned dropdowns | Fixed `w-80` (`320px`) / `w-72` (`288px`) anchored off right triggers could overflow off the left viewport edge at 360px | Wrapped header controls/chips and clamped popovers on phones to full viewport (`max-sm:fixed max-sm:inset-x-3 max-sm:top-auto max-sm:bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] max-sm:w-auto`) |
| **Search — Safeguards Bar** | `vanity-safeguards-bar.tsx`: Limits popover had desktop width without viewport clamping; header chips tight on 360px | Fixed-width popover risk at 360px and sub-44px mobile controls | Clamped Limits popover cleanly inside viewport on phones and enlarged tap targets to `min-h-[44px] sm:min-h-0` |
| **Search — Base58 Panel** | `vanity-base58-panel.tsx`: `{alphabetStr}` & `{spec.keyFormatNote}` lacked `break-all`; secret-mode segmented control lacked `flex-wrap`; pattern input had desktop fixed sizing; bottom clearance missing above `MobileBottomNav` | Unbroken alphabet string & nowrap toggle group pushed width past 360px; last elements clipped behind bottom nav | Added `break-all`, `flex-wrap max-w-full` on secret-mode toggle group, `w-full sm:w-56`, `mb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:mb-0`, and 44px mobile tap targets |
| **Search — Address Plan & PickFromWallets** | `pick-from-wallets.tsx`: fixed `w-[360px]` popover width; `vanity-address-plan-paste-input.tsx`: `w-56` fixed input; `vanity-address-plan-toolbar.tsx`: `min-w-[200px]` / `min-w-[180px]`; `pick-from-wallets-source-bar.tsx` nowrap tabs | `w-[360px]` popover overflows 360px viewport (left/right trigger offset) and crowds 390/430px; filter inputs overflow flex rows | Clamped portal to `max-w-[calc(100vw-16px)]`; replaced fixed `w-56` / `min-w-[200px]` / `min-w-[180px]` with `flex-1 min-w-0 w-full sm:...`; wrapped `PickFromWalletsSourceBar` tabs |
| **Search — Patterns List & Row** | `vanity-pattern-row.tsx`: `min-w-[240px]` and fixed `w-44`/`w-36`; `vanity-pattern-menu.tsx` fixed width; `vanity-fixed-positions-picker.tsx` 10-col grid crowded at 360px; `vanity-plan-readonly-row.tsx` `max-w-[200px]` | `min-w-[240px]` + action buttons could overflow 360px; 10-column hex position grid squeezed under 32px/slot on 360px | Changed to `min-w-0 w-full sm:w-auto`, responsive `w-full sm:w-44` / `sm:w-36`, viewport-clamped pattern menu, `grid-cols-8 sm:grid-cols-10` with `h-9 sm:h-7` slots, and `max-w-full sm:max-w-[200px]` |
| **Search — Multi-AND, Target Groups & Found Match Cards** | `vanity-multi-and-row.tsx` nowrap segmented toggle & `w-36`/`w-28`; `vanity-found-match-card.tsx` header lacked `flex-wrap`; `vanity-link-share-card.tsx` Quick Start pill lacked `flex-wrap` | Unwrapped pill/card headers risked exceeding 360px when combined with badges | Added `inline-flex flex-wrap max-w-full`, responsive `w-full sm:w-28` / `sm:w-36`, and `flex-wrap` on Found Match card and Quick Start link bar |
| **Quick Start Tab (`DesignWizard` + `WordToHex`)** | `vanity-design-wizard.tsx` fixed `w-40` / `w-56` inputs, unwrapped chips, unwrapped EIP-8117 address, 3-col odds; `vanity-word-to-hex.tsx` `w-64` input & 3-col layout; `vanity-secondary-panels.tsx` lacked bottom safe-area clearance | `w-64` (`256px`) + padding + buttons overflowed 360px; bottom cards hidden under `MobileBottomNav` | Made inputs `w-full sm:w-40` / `sm:w-56` / `sm:w-64`, odds `grid-cols-1 sm:grid-cols-3`, `break-all` on EIP-8117 address, wrapped chip groups, and added `pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-4` |
| **Presets & History Tab** | `vanity-my-presets.tsx` fixed `w-48` name input & unwrapped chips; `vanity-history-tab.tsx` `p-6` padding wasted mobile width; `vanity-history-filters.tsx` tight controls | Name input + save button cramped or overflowed at 360px; bottom history rows covered by `MobileBottomNav` | Updated input to `w-full sm:w-48`, wrapped preset chips, adjusted padding `p-3.5 sm:p-6`, wrapped history table inside `overflow-x-auto`, and added safe-area bottom clearance |
| **Diagnostics Tab** | `vanity-benchmark-panel.tsx` unwrapped stage rows and tight tap targets; `vanity-secondary-panels.tsx` lacked bottom safe-area clearance | Stage rows tight on 360px; bottom content covered by `MobileBottomNav` | Added `flex-wrap`, `break-words`, 44px mobile buttons, and `pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-4` |

### 2. Fixed Bottom Dock, Secondary Tabs & Tap Targets (`>= 44px`)

- **`VanityStickyDock`** (`components/vault/vanity-sticky-dock.tsx`): Positioned at `bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))]` above `MobileBottomNav`, with `min-h-[44px] sm:min-h-0` on Start, Stop, Apply Changes, Safeguards jump, Progress, and View switcher buttons.
- **`VanitySectionTabs`** (`components/vault/vanity-section-tabs.tsx`): Grid-2 layout on phones (`grid-cols-2 sm:flex sm:flex-wrap`), `min-h-[44px] sm:min-h-0`, truncated labels so tabs never overflow at 360px.
- **UI & Subcomponents**: Applied `min-h-[44px] sm:min-h-0` (and `min-w-[44px]` for icon-only stepper/close/action buttons) across all interactive controls in `number-stepper-input.tsx`, `vanity-found-results-section.tsx`, `vanity-found-match-card.tsx`, `vanity-plan-managed-section.tsx`, `vanity-plan-entry-card.tsx`, `vanity-plan-readonly-row.tsx`, `vanity-manual-patterns-section.tsx`, `vanity-invalid-patterns-section.tsx`, `vanity-pattern-bulk-paste.tsx`, `vanity-pattern-pagination.tsx`, `vanity-pattern-bulk-actions.tsx`, `vanity-target-groups-bar.tsx`, `vanity-results-toolbar.tsx`, `vanity-result-card.tsx`, `vanity-activity-log.tsx`, `vanity-history-tab.tsx`, `vanity-base58-dictionary-browser.tsx`, `pick-from-wallets-quick-select.tsx`, `pick-from-wallets-source-bar.tsx`, and `vanity-seed-controls.tsx`.
- **Line cap verification**: `wc -l components/vault/vanity-panel.tsx` = `279` lines (`<= 280` cap preserved).

## Command Outputs

```text
$ ./node_modules/.bin/tsc --noEmit; echo EXIT:$?
EXIT:0
```

```text
$ bun run lint; echo EXIT:$?
$ eslint .
EXIT:0
```

```text
$ which playwright chromium google-chrome 2>&1; echo PW_EXIT:$?
PW_EXIT:1
```

## File Change Summary (46 files modified under `components/`, no `.git` repository present)

```text
NO_GIT (git diff --stat unavailable; computed against untouched /tmp/orig_baseline snapshot)
components/ui/number-stepper-input.tsx (+5/-5)
components/vault/pick-from-wallets-quick-select.tsx (+6/-6)
components/vault/pick-from-wallets-row.tsx (+1/-1)
components/vault/pick-from-wallets-source-bar.tsx (+3/-3)
components/vault/pick-from-wallets.tsx (+6/-6)
components/vault/vanity-activity-log.tsx (+2/-2)
components/vault/vanity-address-plan-card.tsx (+16/-16)
components/vault/vanity-address-plan-default-types.tsx (+4/-4)
components/vault/vanity-address-plan-panel.tsx (+16/-16)
components/vault/vanity-address-plan-paste-input.tsx (+4/-4)
components/vault/vanity-address-plan-toolbar.tsx (+13/-13)
components/vault/vanity-base58-dictionary-browser.tsx (+5/-5)
components/vault/vanity-base58-panel.tsx (+25/-25)
components/vault/vanity-benchmark-panel.tsx (+20/-20)
components/vault/vanity-design-wizard.tsx (+33/-33)
components/vault/vanity-fixed-positions-picker.tsx (+7/-7)
components/vault/vanity-found-match-card.tsx (+4/-4)
components/vault/vanity-found-results-section.tsx (+4/-4)
components/vault/vanity-history-filters.tsx (+22/-22)
components/vault/vanity-history-tab.tsx (+2/-2)
components/vault/vanity-invalid-patterns-section.tsx (+1/-1)
components/vault/vanity-link-share-card.tsx (+4/-4)
components/vault/vanity-manual-patterns-section.tsx (+2/-2)
components/vault/vanity-multi-and-row.tsx (+10/-10)
components/vault/vanity-my-presets.tsx (+17/-17)
components/vault/vanity-panel.tsx (+3/-3)
components/vault/vanity-pattern-bulk-actions.tsx (+9/-9)
components/vault/vanity-pattern-bulk-paste.tsx (+4/-4)
components/vault/vanity-pattern-list.tsx (+3/-3)
components/vault/vanity-pattern-menu.tsx (+6/-6)
components/vault/vanity-pattern-pagination.tsx (+2/-2)
components/vault/vanity-pattern-row.tsx (+11/-11)
components/vault/vanity-pattern-toolbar.tsx (+12/-12)
components/vault/vanity-plan-entry-card.tsx (+3/-3)
components/vault/vanity-plan-managed-section.tsx (+2/-2)
components/vault/vanity-plan-readonly-row.tsx (+2/-2)
components/vault/vanity-result-card.tsx (+5/-5)
components/vault/vanity-results-toolbar.tsx (+16/-16)
components/vault/vanity-safeguards-bar.tsx (+11/-11)
components/vault/vanity-search-header.tsx (+27/-27)
components/vault/vanity-secondary-panels.tsx (+3/-3)
components/vault/vanity-section-tabs.tsx (+1/-1)
components/vault/vanity-seed-controls.tsx (+9/-9)
components/vault/vanity-sticky-dock.tsx (+7/-7)
components/vault/vanity-target-groups-bar.tsx (+10/-10)
components/vault/vanity-word-to-hex.tsx (+12/-12)
```

## Diff

```diff
diff -rU 0 /tmp/orig_baseline/components/ui/number-stepper-input.tsx components/ui/number-stepper-input.tsx
--- /tmp/orig_baseline/components/ui/number-stepper-input.tsx	2026-12-11 12:00:47.087809748 +0000
+++ components/ui/number-stepper-input.tsx	2026-12-11 12:19:18.359391233 +0000
@@ -75 +75 @@
-          compact ? 'h-9' : 'h-10 sm:h-9'
+          compact ? 'min-h-[44px] sm:min-h-0 sm:h-9' : 'min-h-[44px] sm:min-h-0 sm:h-9'
@@ -83 +83 @@
-          className="min-w-[36px] sm:min-w-[32px] px-2.5 flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800/80 active:bg-slate-800 border-r border-slate-800 disabled:opacity-35 cursor-pointer shrink-0"
+          className="min-w-[44px] sm:min-w-[32px] px-2.5 flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800/80 active:bg-slate-800 border-r border-slate-800 disabled:opacity-35 cursor-pointer shrink-0"
@@ -101 +101 @@
-          className="w-full min-w-[3rem] px-2 text-center text-xs font-mono tabular-nums bg-transparent text-slate-100 focus:outline-none disabled:opacity-50"
+          className="w-full min-w-[3rem] px-2 text-center text-sm sm:text-xs font-mono tabular-nums bg-transparent text-slate-100 focus:outline-none disabled:opacity-50"
@@ -109 +109 @@
-          className="min-w-[36px] sm:min-w-[32px] px-2.5 flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800/80 active:bg-slate-800 border-l border-slate-800 disabled:opacity-35 cursor-pointer shrink-0"
+          className="min-w-[44px] sm:min-w-[32px] px-2.5 flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800/80 active:bg-slate-800 border-l border-slate-800 disabled:opacity-35 cursor-pointer shrink-0"
@@ -129 +129 @@
-                className={`px-2 py-0.5 rounded text-[11px] font-mono tabular-nums transition-colors cursor-pointer disabled:opacity-40 ${
+                className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 rounded text-[11px] font-mono tabular-nums transition-colors cursor-pointer disabled:opacity-40 ${
diff -rU 0 /tmp/orig_baseline/components/vault/pick-from-wallets-quick-select.tsx components/vault/pick-from-wallets-quick-select.tsx
--- /tmp/orig_baseline/components/vault/pick-from-wallets-quick-select.tsx	2026-12-11 12:00:47.150156812 +0000
+++ components/vault/pick-from-wallets-quick-select.tsx	2026-12-11 12:19:08.883259940 +0000
@@ -79 +79 @@
-            className="px-1.5 py-0.5 rounded border border-sky-500/40 bg-sky-950/50 text-[10px] font-mono font-semibold text-sky-200 hover:bg-sky-900/60 disabled:opacity-40 cursor-pointer"
+            className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-1.5 py-0.5 rounded border border-sky-500/40 bg-sky-950/50 text-[10px] font-mono font-semibold text-sky-200 hover:bg-sky-900/60 disabled:opacity-40 cursor-pointer"
@@ -89 +89 @@
-              className="px-1.5 py-0.5 rounded border border-slate-700 bg-slate-950 text-[10px] font-mono text-slate-200 hover:border-sky-500/50 hover:text-sky-200 disabled:opacity-40 cursor-pointer"
+              className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-1.5 py-0.5 rounded border border-slate-700 bg-slate-950 text-[10px] font-mono text-slate-200 hover:border-sky-500/50 hover:text-sky-200 disabled:opacity-40 cursor-pointer"
@@ -94 +94 @@
-          <div className="inline-flex items-center rounded border border-slate-700 bg-slate-950 overflow-hidden">
+          <div className="inline-flex items-stretch rounded border border-slate-700 bg-slate-950 overflow-hidden min-h-[44px] sm:min-h-0">
@@ -109 +109 @@
-              className="w-11 px-1.5 py-0.5 bg-transparent text-[10px] font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none tabular-nums"
+              className="w-12 sm:w-11 px-1.5 py-0.5 bg-transparent text-xs sm:text-[10px] font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none tabular-nums"
@@ -116 +116 @@
-              className="px-1.5 py-0.5 border-l border-slate-700 bg-slate-900 text-[10px] font-mono text-sky-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
+              className="px-2.5 sm:px-1.5 py-0.5 border-l border-slate-700 bg-slate-900 text-[10px] font-mono text-sky-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
@@ -126 +126 @@
-              className="px-1.5 py-0.5 rounded border border-slate-700 bg-slate-950 text-[10px] font-mono text-rose-300 hover:border-rose-500/50 hover:bg-rose-950/40 disabled:opacity-40 cursor-pointer"
+              className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-1.5 py-0.5 rounded border border-slate-700 bg-slate-950 text-[10px] font-mono text-rose-300 hover:border-rose-500/50 hover:bg-rose-950/40 disabled:opacity-40 cursor-pointer"
diff -rU 0 /tmp/orig_baseline/components/vault/pick-from-wallets-row.tsx components/vault/pick-from-wallets-row.tsx
--- /tmp/orig_baseline/components/vault/pick-from-wallets-row.tsx	2026-12-11 12:00:47.166945350 +0000
+++ components/vault/pick-from-wallets-row.tsx	2026-12-11 12:11:52.560567760 +0000
@@ -27 +27 @@
-    className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer disabled:opacity-40 ${
+    className={`w-full min-h-[44px] sm:min-h-0 px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer disabled:opacity-40 ${
diff -rU 0 /tmp/orig_baseline/components/vault/pick-from-wallets-source-bar.tsx components/vault/pick-from-wallets-source-bar.tsx
--- /tmp/orig_baseline/components/vault/pick-from-wallets-source-bar.tsx	2026-12-11 12:00:47.333168690 +0000
+++ components/vault/pick-from-wallets-source-bar.tsx	2026-12-11 12:19:13.767747921 +0000
@@ -25 +25 @@
-  <div className="flex items-center justify-between gap-1.5 px-1">
+  <div className="flex flex-wrap items-center justify-between gap-1.5 px-1">
@@ -33 +33 @@
-      className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded p-0.5 flex-1 justify-end"
+      className="flex flex-wrap items-center gap-1 bg-slate-950 border border-slate-800 rounded p-0.5 flex-1 justify-end"
@@ -45 +45 @@
-            className={`px-2 py-0.5 rounded text-[11px] font-mono tabular-nums whitespace-nowrap cursor-pointer transition-colors ${
+            className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 rounded text-[11px] font-mono tabular-nums whitespace-nowrap cursor-pointer transition-colors ${
diff -rU 0 /tmp/orig_baseline/components/vault/pick-from-wallets.tsx components/vault/pick-from-wallets.tsx
--- /tmp/orig_baseline/components/vault/pick-from-wallets.tsx	2026-12-11 12:00:47.643654760 +0000
+++ components/vault/pick-from-wallets.tsx	2026-12-11 12:11:51.160196379 +0000
@@ -93 +93 @@
-        className={className ?? 'wallets-btn-press inline-flex items-center justify-between gap-1.5 px-3 py-2 text-xs font-medium text-sky-200 bg-slate-950 hover:bg-slate-900 border border-slate-800 hover:border-sky-500/50 disabled:opacity-40 rounded-md cursor-pointer shrink-0'}
+        className={className ?? 'wallets-btn-press inline-flex items-center justify-between gap-1.5 min-h-[44px] sm:min-h-0 max-w-full px-3 py-2 text-xs font-medium text-sky-200 bg-slate-950 hover:bg-slate-900 border border-slate-800 hover:border-sky-500/50 disabled:opacity-40 rounded-md cursor-pointer shrink-0'}
@@ -109 +109 @@
-          className="flex flex-col rounded-lg border border-slate-700 bg-slate-950 shadow-2xl overflow-hidden text-xs font-sans"
+          className="flex flex-col max-w-[calc(100vw-16px)] rounded-lg border border-slate-700 bg-slate-950 shadow-2xl overflow-hidden text-xs font-sans"
@@ -114,3 +114,3 @@
-              <input ref={searchInputRef} type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={placeholder} className="flex-1 bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none font-mono" />
-              {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear wallet search" className="p-0.5 text-slate-400 hover:text-slate-200 cursor-pointer"><X className="w-3 h-3" /></button>}
-              <button type="button" onClick={() => void refresh()} disabled={isLoading} aria-label="Refresh wallets and lists from database" title={mongoOnly ? 'Sync MongoDB & Lists' : 'Sync MongoDB, Sheet & Lists'} className="p-1 text-slate-400 hover:text-sky-300 disabled:opacity-40 cursor-pointer">
+              <input ref={searchInputRef} type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={placeholder} className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none font-mono" />
+              {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear wallet search" className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 inline-flex items-center justify-center p-0.5 text-slate-400 hover:text-slate-200 cursor-pointer"><X className="w-3.5 h-3.5" /></button>}
+              <button type="button" onClick={() => void refresh()} disabled={isLoading} aria-label="Refresh wallets and lists from database" title={mongoOnly ? 'Sync MongoDB & Lists' : 'Sync MongoDB, Sheet & Lists'} className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-sky-300 disabled:opacity-40 cursor-pointer">
@@ -124 +124 @@
-                className="flex-1 bg-slate-950 border border-slate-800 rounded px-2 py-1 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-sky-500"
+                className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 bg-slate-950 border border-slate-800 rounded px-2 py-1 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-sky-500"
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-activity-log.tsx components/vault/vanity-activity-log.tsx
--- /tmp/orig_baseline/components/vault/vanity-activity-log.tsx	2026-12-11 12:00:46.974650194 +0000
+++ components/vault/vanity-activity-log.tsx	2026-12-11 12:19:29.716478285 +0000
@@ -56 +56 @@
-            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer"
+            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-[11px] font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer"
@@ -65 +65 @@
-            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-300 bg-slate-950 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 rounded cursor-pointer"
+            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-[11px] font-medium text-slate-300 bg-slate-950 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 rounded cursor-pointer"
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-address-plan-card.tsx components/vault/vanity-address-plan-card.tsx
--- /tmp/orig_baseline/components/vault/vanity-address-plan-card.tsx	2026-12-11 12:00:46.966033558 +0000
+++ components/vault/vanity-address-plan-card.tsx	2026-12-11 12:15:20.578441778 +0000
@@ -64 +64 @@
-      <div className="flex items-center justify-between gap-2 min-h-[38px] px-2.5 py-1.5 hover:bg-slate-900/60 transition-colors">
+      <div className="flex items-center justify-between gap-2 min-h-[44px] sm:min-h-[38px] px-2.5 py-1.5 hover:bg-slate-900/60 transition-colors">
@@ -69 +69 @@
-          className="flex flex-1 items-center gap-2 min-w-0 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 rounded"
+          className="flex flex-1 items-center gap-2 min-h-[44px] sm:min-h-0 min-w-0 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 rounded"
@@ -76 +76 @@
-          <span className="text-xs font-medium text-slate-100 truncate max-w-[140px] sm:max-w-[190px]">
+          <span className="text-xs font-medium text-slate-100 truncate max-w-[120px] sm:max-w-[190px]">
@@ -90 +90 @@
-        <div className="flex items-center gap-2 shrink-0">
+        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
@@ -103 +103 @@
-            className="p-1 text-slate-400 hover:text-rose-300 rounded hover:bg-slate-800 cursor-pointer disabled:opacity-40"
+            className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 text-slate-400 hover:text-rose-300 rounded hover:bg-slate-800 cursor-pointer disabled:opacity-40"
@@ -134 +134 @@
-                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-mono tabular-nums border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${colorCls}`}
+                    className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded text-[11px] font-mono tabular-nums border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${colorCls}`}
@@ -152 +152 @@
-                className="w-12 px-1.5 py-0.5 text-[11px] font-mono tabular-nums bg-slate-950 border border-slate-800 rounded text-right text-slate-100"
+                className="w-14 sm:w-12 min-h-[40px] sm:min-h-0 px-1.5 py-0.5 text-[11px] font-mono tabular-nums bg-slate-950 border border-slate-800 rounded text-right text-slate-100"
@@ -157 +157 @@
-          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1.5 border-t border-slate-800/60 text-[11px] font-mono text-slate-300">
+          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 pt-1.5 border-t border-slate-800/60 text-[11px] font-mono text-slate-300">
@@ -160 +160 @@
-              <input type="number" min={1} max={10} disabled={disabled} value={config.prefixLen ?? 4} onChange={(e) => onChangeConfig(address, { ...config, prefixLen: Number(e.target.value) || 4 })} className="w-11 bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-right tabular-nums text-slate-100" />
+              <input type="number" min={1} max={10} disabled={disabled} value={config.prefixLen ?? 4} onChange={(e) => onChangeConfig(address, { ...config, prefixLen: Number(e.target.value) || 4 })} className="w-14 sm:w-11 min-h-[38px] sm:min-h-0 bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-right tabular-nums text-slate-100" />
@@ -164 +164 @@
-              <input type="number" min={1} max={10} disabled={disabled} value={config.suffixLen ?? 4} onChange={(e) => onChangeConfig(address, { ...config, suffixLen: Number(e.target.value) || 4 })} className="w-11 bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-right tabular-nums text-slate-100" />
+              <input type="number" min={1} max={10} disabled={disabled} value={config.suffixLen ?? 4} onChange={(e) => onChangeConfig(address, { ...config, suffixLen: Number(e.target.value) || 4 })} className="w-14 sm:w-11 min-h-[38px] sm:min-h-0 bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-right tabular-nums text-slate-100" />
@@ -168,3 +168,3 @@
-              <span className="inline-flex items-center gap-0.5">
-                <input type="number" min={1} max={6} disabled={disabled} value={config.bothPrefixLen ?? 2} onChange={(e) => onChangeConfig(address, { ...config, bothPrefixLen: Number(e.target.value) || 2 })} className="w-9 bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-right tabular-nums text-slate-100" />
-                <input type="number" min={1} max={6} disabled={disabled} value={config.bothSuffixLen ?? 2} onChange={(e) => onChangeConfig(address, { ...config, bothSuffixLen: Number(e.target.value) || 2 })} className="w-9 bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-right tabular-nums text-slate-100" />
+              <span className="inline-flex items-center gap-1 sm:gap-0.5">
+                <input type="number" min={1} max={6} disabled={disabled} value={config.bothPrefixLen ?? 2} onChange={(e) => onChangeConfig(address, { ...config, bothPrefixLen: Number(e.target.value) || 2 })} className="w-11 sm:w-9 min-h-[38px] sm:min-h-0 bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-right tabular-nums text-slate-100" />
+                <input type="number" min={1} max={6} disabled={disabled} value={config.bothSuffixLen ?? 2} onChange={(e) => onChangeConfig(address, { ...config, bothSuffixLen: Number(e.target.value) || 2 })} className="w-11 sm:w-9 min-h-[38px] sm:min-h-0 bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-right tabular-nums text-slate-100" />
@@ -176,2 +176,2 @@
-                <input type="number" min={1} max={10} disabled={disabled} value={config.fixedCount ?? 4} onChange={(e) => onChangeConfig(address, { ...config, fixedCount: Number(e.target.value) || 4 })} className="w-9 bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-right tabular-nums text-slate-100" />
-                <select aria-label="Fixed position strategy" disabled={disabled} value={config.fixedStrategy ?? 'smart'} onChange={(e) => onChangeConfig(address, { ...config, fixedStrategy: parseStrategy(e.target.value) })} className="bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-[10px] text-slate-200">
+                <input type="number" min={1} max={10} disabled={disabled} value={config.fixedCount ?? 4} onChange={(e) => onChangeConfig(address, { ...config, fixedCount: Number(e.target.value) || 4 })} className="w-11 sm:w-9 min-h-[38px] sm:min-h-0 bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-right tabular-nums text-slate-100" />
+                <select aria-label="Fixed position strategy" disabled={disabled} value={config.fixedStrategy ?? 'smart'} onChange={(e) => onChangeConfig(address, { ...config, fixedStrategy: parseStrategy(e.target.value) })} className="min-h-[38px] sm:min-h-0 bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-[10px] text-slate-200">
@@ -188 +188 @@
-              <input type="number" min={1} max={10} disabled={disabled} value={config.containsLen ?? 4} onChange={(e) => onChangeConfig(address, { ...config, containsLen: Number(e.target.value) || 4 })} className="w-11 bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-right tabular-nums text-slate-100" />
+              <input type="number" min={1} max={10} disabled={disabled} value={config.containsLen ?? 4} onChange={(e) => onChangeConfig(address, { ...config, containsLen: Number(e.target.value) || 4 })} className="w-14 sm:w-11 min-h-[38px] sm:min-h-0 bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-right tabular-nums text-slate-100" />
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-address-plan-default-types.tsx components/vault/vanity-address-plan-default-types.tsx
--- /tmp/orig_baseline/components/vault/vanity-address-plan-default-types.tsx	2026-12-11 12:00:46.960626221 +0000
+++ components/vault/vanity-address-plan-default-types.tsx	2026-12-11 12:15:21.651111307 +0000
@@ -47 +47 @@
-              className={`px-2 py-0.5 rounded text-[11px] font-mono border transition-colors cursor-pointer disabled:opacity-40 ${
+              className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 rounded text-[11px] font-mono border transition-colors cursor-pointer disabled:opacity-40 ${
@@ -69 +69 @@
-          className="px-2 py-0.5 rounded border border-slate-800 bg-slate-950 text-slate-300 hover:text-white hover:border-slate-700 disabled:opacity-40 cursor-pointer"
+          className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 rounded border border-slate-800 bg-slate-950 text-slate-300 hover:text-white hover:border-slate-700 disabled:opacity-40 cursor-pointer"
@@ -77 +77 @@
-          className="px-2 py-0.5 rounded border border-slate-800 bg-slate-950 text-slate-300 hover:text-white hover:border-slate-700 disabled:opacity-40 cursor-pointer"
+          className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 rounded border border-slate-800 bg-slate-950 text-slate-300 hover:text-white hover:border-slate-700 disabled:opacity-40 cursor-pointer"
@@ -87 +87 @@
-            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-sky-500/40 bg-slate-900 text-sky-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
+            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 rounded border border-sky-500/40 bg-slate-900 text-sky-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-address-plan-panel.tsx components/vault/vanity-address-plan-panel.tsx
--- /tmp/orig_baseline/components/vault/vanity-address-plan-panel.tsx	2026-12-11 12:00:47.239015086 +0000
+++ components/vault/vanity-address-plan-panel.tsx	2026-12-11 12:15:01.628235030 +0000
@@ -138 +138 @@
-        <button type="button" aria-expanded={!isCollapsed} onClick={() => setIsCollapsed((c) => !c)} className="flex flex-wrap items-center gap-2 pt-1 text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 rounded">
+        <button type="button" aria-expanded={!isCollapsed} onClick={() => setIsCollapsed((c) => !c)} className="flex flex-wrap items-center gap-2 min-h-[44px] sm:min-h-0 min-w-0 pt-1 text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 rounded">
@@ -140,2 +140,2 @@
-          <h3 className="text-xs font-semibold text-slate-100 group-hover:text-sky-300 transition-colors whitespace-nowrap">Address plan</h3>
-          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
+          <h3 className="text-xs font-semibold text-slate-100 group-hover:text-sky-300 transition-colors">Address plan</h3>
+          <span className="text-[11px] font-mono text-slate-400 tabular-nums break-words min-w-0">
@@ -145 +145 @@
-        <div className="flex flex-wrap items-start gap-2">
+        <div className="flex flex-wrap items-start gap-2 w-full sm:w-auto min-w-0">
@@ -172 +172 @@
-                  <button type="button" onClick={() => { setSearchQuery(''); setStatusFilter('all'); setRowPage(1) }} className="px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-sky-300 hover:bg-slate-800 cursor-pointer whitespace-nowrap">Clear filter</button>
+                  <button type="button" onClick={() => { setSearchQuery(''); setStatusFilter('all'); setRowPage(1) }} className="min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-sky-300 hover:bg-slate-800 cursor-pointer whitespace-nowrap">Clear filter</button>
@@ -194 +194 @@
-                        <button type="button" disabled={pageData.currentPage <= 1} onClick={() => setRowPage((p) => Math.max(1, p - 1))} className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"><ChevronLeft className="w-3 h-3" /><span>Prev</span></button>
+                        <button type="button" disabled={pageData.currentPage <= 1} onClick={() => setRowPage((p) => Math.max(1, p - 1))} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-0.5 rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"><ChevronLeft className="w-3 h-3" /><span>Prev</span></button>
@@ -196 +196 @@
-                        <button type="button" disabled={pageData.currentPage >= pageData.totalPages} onClick={() => setRowPage((p) => Math.min(pageData.totalPages, p + 1))} className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"><span>Next</span><ChevronRight className="w-3 h-3" /></button>
+                        <button type="button" disabled={pageData.currentPage >= pageData.totalPages} onClick={() => setRowPage((p) => Math.min(pageData.totalPages, p + 1))} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-0.5 rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"><span>Next</span><ChevronRight className="w-3 h-3" /></button>
@@ -219,4 +219,4 @@
-            <div className="flex flex-wrap items-center gap-2">
-              <div role="group" aria-label="Plan run mode" className="inline-flex rounded border border-slate-800 bg-slate-900 p-0.5 gap-0.5 text-xs">
-                <button type="button" onClick={() => onChangePlanRunMode('together')} className={`px-2.5 py-1 rounded font-medium cursor-pointer whitespace-nowrap ${planRunMode === 'together' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}>Together</button>
-                <button type="button" onClick={() => onChangePlanRunMode('one-by-one')} className={`px-2.5 py-1 rounded font-medium cursor-pointer whitespace-nowrap ${planRunMode === 'one-by-one' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}>One-by-one (One by one)</button>
+            <div className="flex flex-wrap items-center gap-2 min-w-0">
+              <div role="group" aria-label="Plan run mode" className="inline-flex flex-wrap max-w-full rounded border border-slate-800 bg-slate-900 p-0.5 gap-0.5 text-xs">
+                <button type="button" onClick={() => onChangePlanRunMode('together')} className={`min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded font-medium cursor-pointer whitespace-nowrap ${planRunMode === 'together' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}>Together</button>
+                <button type="button" onClick={() => onChangePlanRunMode('one-by-one')} className={`min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded font-medium cursor-pointer ${planRunMode === 'one-by-one' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}>One-by-one (One by one)</button>
@@ -224,2 +224,2 @@
-              <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer select-none"><input type="checkbox" checked={dropFulfilledPatterns} onChange={(e) => onChangeDropFulfilledPatterns(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" /><span>Drop patterns that met their goal</span></label>
-              <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer select-none"><input type="checkbox" checked={groupByAddress} onChange={(e) => setGroupByAddress(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" /><span>Group each address as Target (AND)</span></label>
+              <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-xs text-slate-300 cursor-pointer select-none"><input type="checkbox" checked={dropFulfilledPatterns} onChange={(e) => onChangeDropFulfilledPatterns(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" /><span>Drop patterns that met their goal</span></label>
+              <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-xs text-slate-300 cursor-pointer select-none"><input type="checkbox" checked={groupByAddress} onChange={(e) => setGroupByAddress(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" /><span>Group each address as Target (AND)</span></label>
@@ -228,3 +228,3 @@
-              <button type="button" disabled={disabled || planResult.patterns.length === 0} onClick={handleApplyToRows} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold bg-slate-800 text-sky-300 border border-sky-500/40 hover:bg-slate-700 disabled:opacity-40 cursor-pointer whitespace-nowrap"><Layers className="w-3.5 h-3.5" /><span>Apply to pattern rows</span></button>
-              {onAppendPatterns && <button type="button" disabled={disabled || planResult.patterns.length === 0} onClick={handleAppendToRows} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold bg-slate-900 text-slate-200 border border-slate-700 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"><Plus className="w-3.5 h-3.5 text-sky-400" /><span>Append to rows</span></button>}
-              <button type="button" disabled={disabled || planResult.patterns.length === 0} onClick={() => onStartPlanRun(planResult.patterns, planRunMode, dropFulfilledPatterns, planResult.targetGroups)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold bg-emerald-400 text-slate-950 hover:bg-emerald-300 disabled:opacity-40 cursor-pointer whitespace-nowrap"><Play className="w-3.5 h-3.5" /><span>Run Plan ({planRunMode === 'one-by-one' ? 'One by one' : 'Together'})</span></button>
+              <button type="button" disabled={disabled || planResult.patterns.length === 0} onClick={handleApplyToRows} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded text-xs font-semibold bg-slate-800 text-sky-300 border border-sky-500/40 hover:bg-slate-700 disabled:opacity-40 cursor-pointer whitespace-nowrap"><Layers className="w-3.5 h-3.5" /><span>Apply to pattern rows</span></button>
+              {onAppendPatterns && <button type="button" disabled={disabled || planResult.patterns.length === 0} onClick={handleAppendToRows} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded text-xs font-semibold bg-slate-900 text-slate-200 border border-slate-700 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"><Plus className="w-3.5 h-3.5 text-sky-400" /><span>Append to rows</span></button>}
+              <button type="button" disabled={disabled || planResult.patterns.length === 0} onClick={() => onStartPlanRun(planResult.patterns, planRunMode, dropFulfilledPatterns, planResult.targetGroups)} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded text-xs font-semibold bg-emerald-400 text-slate-950 hover:bg-emerald-300 disabled:opacity-40 cursor-pointer whitespace-nowrap"><Play className="w-3.5 h-3.5" /><span>Run Plan ({planRunMode === 'one-by-one' ? 'One by one' : 'Together'})</span></button>
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-address-plan-paste-input.tsx components/vault/vanity-address-plan-paste-input.tsx
--- /tmp/orig_baseline/components/vault/vanity-address-plan-paste-input.tsx	2026-12-11 12:00:47.757416873 +0000
+++ components/vault/vanity-address-plan-paste-input.tsx	2026-12-11 12:14:52.993881201 +0000
@@ -63,2 +63,2 @@
-    <div className="flex flex-col items-end gap-1">
-      <div className="flex items-center gap-1.5">
+    <div className="flex flex-col items-stretch sm:items-end gap-1 w-full sm:w-auto min-w-0">
+      <div className="flex items-center gap-1.5 w-full sm:w-auto min-w-0">
@@ -81 +81 @@
-          className="w-48 sm:w-56 px-2.5 py-1.5 text-xs font-mono text-slate-100 placeholder:text-slate-500 bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-md focus:outline-none disabled:opacity-40"
+          className="flex-1 min-w-0 w-full sm:w-56 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-mono text-slate-100 placeholder:text-slate-500 bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-md focus:outline-none disabled:opacity-40"
@@ -88 +88 @@
-          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-sky-200 bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-sky-500/50 disabled:opacity-40 rounded-md cursor-pointer whitespace-nowrap shrink-0"
+          className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 text-xs font-medium text-sky-200 bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-sky-500/50 disabled:opacity-40 rounded-md cursor-pointer whitespace-nowrap shrink-0"
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-address-plan-toolbar.tsx components/vault/vanity-address-plan-toolbar.tsx
--- /tmp/orig_baseline/components/vault/vanity-address-plan-toolbar.tsx	2026-12-11 12:00:47.182738691 +0000
+++ components/vault/vanity-address-plan-toolbar.tsx	2026-12-11 12:15:16.537477514 +0000
@@ -55,2 +55,2 @@
-      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
-        <div className="relative flex-1 min-w-[180px] max-w-[280px]">
+      <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:flex-1 min-w-0">
+        <div className="relative w-full min-w-0 sm:flex-1 sm:max-w-[280px]">
@@ -64 +64 @@
-            className="w-full pl-8 pr-7 py-1 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
+            className="w-full min-h-[44px] sm:min-h-0 pl-8 pr-8 py-1 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
@@ -71 +71 @@
-              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-200 cursor-pointer"
+              className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-0.5 text-slate-400 hover:text-slate-200 cursor-pointer"
@@ -73 +73 @@
-              <X className="w-3 h-3" />
+              <X className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
@@ -78 +78 @@
-        <div role="group" aria-label="Filter picked addresses by status" className="inline-flex items-center rounded border border-slate-800 bg-slate-900 p-0.5 gap-0.5">
+        <div role="group" aria-label="Filter picked addresses by status" className="inline-flex flex-wrap max-w-full items-center rounded border border-slate-800 bg-slate-900 p-0.5 gap-0.5">
@@ -87 +87 @@
-                className={`px-2 py-0.5 rounded text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
+                className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 rounded text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
@@ -105 +105 @@
-            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-800 bg-slate-900 text-slate-300 hover:text-white hover:border-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
+            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded border border-slate-800 bg-slate-900 text-slate-300 hover:text-white hover:border-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
@@ -115 +115 @@
-              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-800 bg-slate-900 text-slate-300 hover:text-white hover:border-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
+              className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded border border-slate-800 bg-slate-900 text-slate-300 hover:text-white hover:border-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
@@ -124 +124 @@
-          <span className="inline-flex items-center gap-1">
+          <span className="inline-flex flex-wrap items-center gap-1">
@@ -129 +129 @@
-              className="px-2 py-1 rounded border border-rose-500/60 bg-rose-950/60 text-rose-200 hover:bg-rose-900/60 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
+              className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded border border-rose-500/60 bg-rose-950/60 text-rose-200 hover:bg-rose-900/60 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
@@ -136 +136 @@
-              className="px-1.5 py-1 rounded border border-slate-800 bg-slate-900 text-slate-400 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
+              className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-1.5 py-1 rounded border border-slate-800 bg-slate-900 text-slate-400 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
@@ -146 +146 @@
-            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-800 bg-slate-900 text-slate-300 hover:text-rose-300 hover:border-rose-500/40 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
+            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded border border-slate-800 bg-slate-900 text-slate-300 hover:text-rose-300 hover:border-rose-500/40 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-base58-dictionary-browser.tsx components/vault/vanity-base58-dictionary-browser.tsx
--- /tmp/orig_baseline/components/vault/vanity-base58-dictionary-browser.tsx	2026-12-11 12:00:47.186018901 +0000
+++ components/vault/vanity-base58-dictionary-browser.tsx	2026-12-11 12:19:24.042736359 +0000
@@ -53 +53 @@
-        <div className="relative flex-1 min-w-[180px]">
+        <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-[180px]">
@@ -60 +60 @@
-            className="w-full pl-8 pr-2.5 py-1 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
+            className="w-full min-h-[44px] sm:min-h-0 pl-8 pr-2.5 py-1 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
@@ -63 +63 @@
-        <div className="flex items-center gap-1">
+        <div className="flex flex-wrap items-center gap-1">
@@ -69 +69 @@
-              className={`px-2 py-0.5 text-[11px] font-mono rounded border cursor-pointer ${
+              className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 text-[11px] font-mono rounded border cursor-pointer ${
@@ -94 +94 @@
-              className="flex flex-col items-start p-1.5 rounded border border-slate-800/80 bg-slate-900/60 hover:border-sky-500/40 text-left cursor-pointer"
+              className="flex flex-col items-start justify-center min-h-[44px] sm:min-h-0 p-2 sm:p-1.5 rounded border border-slate-800/80 bg-slate-900/60 hover:border-sky-500/40 text-left cursor-pointer"
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-base58-panel.tsx components/vault/vanity-base58-panel.tsx
--- /tmp/orig_baseline/components/vault/vanity-base58-panel.tsx	2026-12-11 12:00:47.871921225 +0000
+++ components/vault/vanity-base58-panel.tsx	2026-12-11 12:14:22.715090003 +0000
@@ -133 +133 @@
-    <section className="p-5 bg-slate-900/60 border border-slate-800 rounded-lg space-y-4">
+    <section className="p-3.5 sm:p-5 bg-slate-900/60 border border-slate-800 rounded-lg space-y-4 mb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:mb-0">
@@ -135 +135 @@
-        <div>
+        <div className="min-w-0 max-w-full">
@@ -137 +137 @@
-          <p className="text-[11px] text-slate-400">Alphabet: <code className="text-sky-300 font-mono">{alphabetStr}</code> {alphabetHint}</p>
+          <p className="text-[11px] text-slate-400 break-words">Alphabet: <code className="text-sky-300 font-mono break-all">{alphabetStr}</code> {alphabetHint}</p>
@@ -142 +142 @@
-          <button type="button" disabled={isRunning} onClick={() => runChainBenchmark(chain, secretMode, workerCount)} className="px-2.5 py-1 rounded border border-slate-700 bg-slate-950 text-slate-300 hover:text-slate-100 disabled:opacity-40 cursor-pointer">Re-benchmark</button>
+          <button type="button" disabled={isRunning} onClick={() => runChainBenchmark(chain, secretMode, workerCount)} className="min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded border border-slate-700 bg-slate-950 text-slate-300 hover:text-slate-100 disabled:opacity-40 cursor-pointer">Re-benchmark</button>
@@ -146,5 +146,5 @@
-        <div className="flex items-center gap-2">
-          <KeyRound className="w-3.5 h-3.5 text-sky-400" /><span className="text-slate-400">Secret Mode:</span>
-          <div className="inline-flex rounded border border-slate-800 bg-slate-900 p-0.5 gap-0.5">
-            <button type="button" disabled={isRunning} onClick={() => { setSecretMode('raw-key'); setConfirmedOver24h(false) }} className={`px-2 py-0.5 rounded text-[11px] cursor-pointer disabled:opacity-40 ${secretMode === 'raw-key' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300'}`}>Raw Key (Fastest)</button>
-            <button type="button" disabled={isRunning} onClick={() => { setSecretMode('seed-12'); setConfirmedOver24h(false) }} className={`px-2 py-0.5 rounded text-[11px] cursor-pointer disabled:opacity-40 ${secretMode === 'seed-12' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300'}`}>12-Word Seed</button>
+        <div className="flex flex-wrap items-center gap-2 min-w-0">
+          <KeyRound className="w-3.5 h-3.5 text-sky-400 shrink-0" /><span className="text-slate-400">Secret Mode:</span>
+          <div className="inline-flex flex-wrap max-w-full rounded border border-slate-800 bg-slate-900 p-0.5 gap-0.5">
+            <button type="button" disabled={isRunning} onClick={() => { setSecretMode('raw-key'); setConfirmedOver24h(false) }} className={`min-h-[44px] sm:min-h-0 px-2.5 py-0.5 rounded text-[11px] cursor-pointer disabled:opacity-40 ${secretMode === 'raw-key' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300'}`}>Raw Key (Fastest)</button>
+            <button type="button" disabled={isRunning} onClick={() => { setSecretMode('seed-12'); setConfirmedOver24h(false) }} className={`min-h-[44px] sm:min-h-0 px-2.5 py-0.5 rounded text-[11px] cursor-pointer disabled:opacity-40 ${secretMode === 'seed-12' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300'}`}>12-Word Seed</button>
@@ -153 +153 @@
-        <span className="text-[11px] font-mono text-slate-400">Output: <span className="text-sky-300">{keyFormatNote}</span></span>
+        <span className="text-[11px] font-mono text-slate-400 break-words min-w-0">Output: <span className="text-sky-300 break-all sm:break-normal">{keyFormatNote}</span></span>
@@ -158 +158 @@
-          <select disabled={isRunning} value={chain} onChange={(e) => { if (isBase58Chain(e.target.value)) { setChain(e.target.value); if (BASE58_CHAIN_SPECS[e.target.value].encoding !== 'base58') setCaseSensitive(false); setConfirmedOver24h(false) } }} className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100 disabled:opacity-50">
+          <select disabled={isRunning} value={chain} onChange={(e) => { if (isBase58Chain(e.target.value)) { setChain(e.target.value); if (BASE58_CHAIN_SPECS[e.target.value].encoding !== 'base58') setCaseSensitive(false); setConfirmedOver24h(false) } }} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100 disabled:opacity-50">
@@ -164 +164 @@
-          <select disabled={isRunning} value={mode} onChange={(e) => { if (isBase58Mode(e.target.value)) { setMode(e.target.value); setConfirmedOver24h(false) } }} className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100 disabled:opacity-50">
+          <select disabled={isRunning} value={mode} onChange={(e) => { if (isBase58Mode(e.target.value)) { setMode(e.target.value); setConfirmedOver24h(false) } }} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100 disabled:opacity-50">
@@ -170 +170 @@
-        <div className="md:col-span-2">
+        <div className="md:col-span-2 min-w-0">
@@ -172,3 +172,3 @@
-          <div className="flex items-center gap-2">
-            <input type="text" disabled={isRunning} value={pattern} onChange={(e) => { setPattern(e.target.value); setConfirmedOver24h(false) }} placeholder={enc === 'hex' ? 'e.g. dead or 8888' : enc === 'bech32' ? 'e.g. sat or 777' : 'e.g. Ace or 777'} className={`flex-1 px-3 py-1.5 text-xs font-mono bg-slate-950 border rounded text-slate-100 focus:outline-none disabled:opacity-50 ${!validation.valid && pattern.trim().length > 0 ? 'border-rose-500' : 'border-slate-800 focus:border-sky-400'}`} />
-            {isBase58 ? <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer"><input type="checkbox" disabled={isRunning} checked={caseSensitive} onChange={(e) => { setCaseSensitive(e.target.checked); setConfirmedOver24h(false) }} className="rounded border-slate-700 bg-slate-900 text-sky-400" /><span>Case-sensitive</span></label> : <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">Lowercase</span>}
+          <div className="flex flex-wrap items-center gap-2">
+            <input type="text" disabled={isRunning} value={pattern} onChange={(e) => { setPattern(e.target.value); setConfirmedOver24h(false) }} placeholder={enc === 'hex' ? 'e.g. dead or 8888' : enc === 'bech32' ? 'e.g. sat or 777' : 'e.g. Ace or 777'} className={`min-w-0 w-full sm:w-auto flex-1 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-mono bg-slate-950 border rounded text-slate-100 focus:outline-none disabled:opacity-50 ${!validation.valid && pattern.trim().length > 0 ? 'border-rose-500' : 'border-slate-800 focus:border-sky-400'}`} />
+            {isBase58 ? <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-xs text-slate-300 cursor-pointer"><input type="checkbox" disabled={isRunning} checked={caseSensitive} onChange={(e) => { setCaseSensitive(e.target.checked); setConfirmedOver24h(false) }} className="rounded border-slate-700 bg-slate-900 text-sky-400" /><span>Case-sensitive</span></label> : <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">Lowercase</span>}
@@ -176 +176 @@
-          {!validation.valid && <p className="mt-1 flex items-center gap-1 text-[11px] text-rose-400 font-mono"><AlertCircle className="w-3.5 h-3.5 shrink-0" /><span>{validation.error}</span></p>}
+          {!validation.valid && <p className="mt-1 flex items-center gap-1 text-[11px] text-rose-400 font-mono break-words"><AlertCircle className="w-3.5 h-3.5 shrink-0" /><span>{validation.error}</span></p>}
@@ -195,3 +195,3 @@
-        <div className="flex items-center gap-2">
-          <button type="button" disabled={startDisabled || isRunning} onClick={handleStart} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-sky-400 text-slate-950 text-xs font-semibold hover:bg-sky-300 disabled:opacity-40 cursor-pointer"><Play className="w-3.5 h-3.5" /><span>Start {encLabel} Search ({workerCount}w)</span></button>
-          <button type="button" disabled={!isRunning} onClick={stopLoop} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-700 bg-slate-950 text-slate-200 text-xs hover:bg-slate-800 disabled:opacity-40 cursor-pointer"><Square className="w-3.5 h-3.5 text-amber-400" /><span>Stop</span></button>
+        <div className="flex flex-wrap items-center gap-2">
+          <button type="button" disabled={startDisabled || isRunning} onClick={handleStart} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-4 py-1.5 rounded bg-sky-400 text-slate-950 text-xs font-semibold hover:bg-sky-300 disabled:opacity-40 cursor-pointer"><Play className="w-3.5 h-3.5" /><span>Start {encLabel} Search ({workerCount}w)</span></button>
+          <button type="button" disabled={!isRunning} onClick={stopLoop} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded border border-slate-700 bg-slate-950 text-slate-200 text-xs hover:bg-slate-800 disabled:opacity-40 cursor-pointer"><Square className="w-3.5 h-3.5 text-amber-400" /><span>Stop</span></button>
@@ -199 +199 @@
-        <button type="button" onClick={() => setShowWords((p) => !p)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-800 bg-slate-950 text-xs text-sky-300 hover:border-sky-500/40 cursor-pointer"><BookOpen className="w-3.5 h-3.5" /><span>{showWords ? 'Hide' : 'Browse'} {encLabel} Words ({wordCountLen})</span></button>
+        <button type="button" onClick={() => setShowWords((p) => !p)} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded border border-slate-800 bg-slate-950 text-xs text-sky-300 hover:border-sky-500/40 cursor-pointer"><BookOpen className="w-3.5 h-3.5" /><span>{showWords ? 'Hide' : 'Browse'} {encLabel} Words ({wordCountLen})</span></button>
@@ -211 +211 @@
-                  <div className="space-y-0.5 break-all">
+                  <div className="space-y-0.5 break-all min-w-0">
@@ -215,3 +215,3 @@
-                  <div className="flex items-center gap-2">
-                    <button type="button" disabled={isRunning || isChecking} aria-busy={isChecking} onClick={() => void handleCheckMatchBalance(m)} className="inline-flex items-center gap-1.5 px-3 py-1 rounded border border-sky-500/50 bg-sky-950/60 text-sky-200 hover:bg-sky-900/70 disabled:opacity-40 cursor-pointer"><RefreshCw className={`w-3 h-3 text-sky-400 ${isChecking ? 'animate-spin' : ''}`} /><span>{isChecking ? 'Checking…' : 'Check Balance'}</span></button>
-                    <button type="button" disabled={Boolean(savedIds[m.id])} onClick={() => void handleSaveMatch(m)} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border disabled:opacity-50 cursor-pointer ${failedIds[m.id] ? 'border-rose-600/60 bg-rose-950/40 text-rose-300 hover:bg-rose-900/50' : 'border-emerald-700/60 bg-emerald-950/30 text-emerald-300 hover:bg-emerald-900/40'}`}><Check className="w-3 h-3" /><span>{savedIds[m.id] ? 'Saved to Wallets' : failedIds[m.id] ? 'Not saved, retry' : 'Save Wallet'}</span></button>
+                  <div className="flex flex-wrap items-center gap-2">
+                    <button type="button" disabled={isRunning || isChecking} aria-busy={isChecking} onClick={() => void handleCheckMatchBalance(m)} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1 rounded border border-sky-500/50 bg-sky-950/60 text-sky-200 hover:bg-sky-900/70 disabled:opacity-40 cursor-pointer"><RefreshCw className={`w-3 h-3 text-sky-400 ${isChecking ? 'animate-spin' : ''}`} /><span>{isChecking ? 'Checking…' : 'Check Balance'}</span></button>
+                    <button type="button" disabled={Boolean(savedIds[m.id])} onClick={() => void handleSaveMatch(m)} className={`inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded border disabled:opacity-50 cursor-pointer ${failedIds[m.id] ? 'border-rose-600/60 bg-rose-950/40 text-rose-300 hover:bg-rose-900/50' : 'border-emerald-700/60 bg-emerald-950/30 text-emerald-300 hover:bg-emerald-900/40'}`}><Check className="w-3 h-3" /><span>{savedIds[m.id] ? 'Saved to Wallets' : failedIds[m.id] ? 'Not saved, retry' : 'Save Wallet'}</span></button>
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-benchmark-panel.tsx components/vault/vanity-benchmark-panel.tsx
--- /tmp/orig_baseline/components/vault/vanity-benchmark-panel.tsx	2026-12-11 12:00:47.747112948 +0000
+++ components/vault/vanity-benchmark-panel.tsx	2026-12-11 12:17:18.182407124 +0000
@@ -60,2 +60,2 @@
-        <div className="flex items-center gap-2">
-          <Cpu className="w-4 h-4 text-sky-400" />
+        <div className="flex items-center gap-2 min-w-0">
+          <Cpu className="w-4 h-4 text-sky-400 shrink-0" />
@@ -66 +66 @@
-        <button type="button" onClick={() => setExpanded((p) => !p)} className="p-1 text-slate-400 hover:text-slate-200 cursor-pointer" aria-label="Toggle benchmark detail panel">
+        <button type="button" onClick={() => setExpanded((p) => !p)} className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 cursor-pointer" aria-label="Toggle benchmark detail panel">
@@ -75,2 +75,2 @@
-              <div className="flex items-center gap-2">
-                <Sprout className="w-3.5 h-3.5 text-violet-400" />
+              <div className="flex flex-wrap items-center gap-2 min-w-0">
+                <Sprout className="w-3.5 h-3.5 text-violet-400 shrink-0" />
@@ -83 +83 @@
-                  <button key={wc} type="button" onClick={() => setWordCount(wc)} className={`px-2 py-0.5 text-[11px] rounded border cursor-pointer ${wordCount === wc ? 'bg-sky-400 text-slate-950 font-semibold border-sky-300' : 'bg-slate-900 text-slate-300 border-slate-800'}`}>{wc}w</button>
+                  <button key={wc} type="button" onClick={() => setWordCount(wc)} className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 text-[11px] rounded border cursor-pointer ${wordCount === wc ? 'bg-sky-400 text-slate-950 font-semibold border-sky-300' : 'bg-slate-900 text-slate-300 border-slate-800'}`}>{wc}w</button>
@@ -86 +86 @@
-                  <button key={m} type="button" onClick={() => setScanMode(m)} className={`px-2 py-0.5 text-[11px] rounded border cursor-pointer ${scanMode === m ? 'bg-violet-500 text-slate-950 font-semibold border-violet-400' : 'bg-slate-900 text-slate-300 border-slate-800'}`}>
+                  <button key={m} type="button" onClick={() => setScanMode(m)} className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 text-[11px] rounded border cursor-pointer ${scanMode === m ? 'bg-violet-500 text-slate-950 font-semibold border-violet-400' : 'bg-slate-900 text-slate-300 border-slate-800'}`}>
@@ -90 +90 @@
-                <button type="button" disabled={runningSeed || disabled} onClick={() => void handleRunSeedStageBenchmark()} className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded bg-violet-400 text-slate-950 hover:bg-violet-300 disabled:opacity-40 cursor-pointer">
+                <button type="button" disabled={runningSeed || disabled} onClick={() => void handleRunSeedStageBenchmark()} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-semibold rounded bg-violet-400 text-slate-950 hover:bg-violet-300 disabled:opacity-40 cursor-pointer">
@@ -98,4 +98,4 @@
-              <div className="p-2 rounded bg-slate-900/80 border border-slate-800"><div className="text-[10px] uppercase text-slate-500">WebCrypto Speed</div><div className="text-sm font-semibold text-violet-300">{seedReport.seedsPerSecond.toLocaleString()} seeds/s</div></div>
-              <div className="p-2 rounded bg-slate-900/80 border border-slate-800"><div className="text-[10px] uppercase text-slate-500">Address Rate</div><div className="text-sm font-semibold text-sky-400">{seedReport.addressesPerSecond.toLocaleString()} addr/s</div></div>
-              <div className="p-2 rounded bg-slate-900/80 border border-slate-800"><div className="text-[10px] uppercase text-slate-500">Pure-JS Fallback</div><div className="text-sm font-semibold text-amber-300">{seedReport.pureJsSeedsPerSecond.toLocaleString()} seeds/s</div></div>
-              <div className="p-2 rounded bg-slate-900/80 border border-slate-800"><div className="text-[10px] uppercase text-slate-500">Sampled Total</div><div className="text-sm font-semibold text-slate-100">{seedReport.seeds.toLocaleString()} seeds / {seedReport.addresses.toLocaleString()} addr</div></div>
+              <div className="p-2 rounded bg-slate-900/80 border border-slate-800 min-w-0"><div className="text-[10px] uppercase text-slate-500">WebCrypto Speed</div><div className="text-sm font-semibold text-violet-300">{seedReport.seedsPerSecond.toLocaleString()} seeds/s</div></div>
+              <div className="p-2 rounded bg-slate-900/80 border border-slate-800 min-w-0"><div className="text-[10px] uppercase text-slate-500">Address Rate</div><div className="text-sm font-semibold text-sky-400">{seedReport.addressesPerSecond.toLocaleString()} addr/s</div></div>
+              <div className="p-2 rounded bg-slate-900/80 border border-slate-800 min-w-0"><div className="text-[10px] uppercase text-slate-500">Pure-JS Fallback</div><div className="text-sm font-semibold text-amber-300">{seedReport.pureJsSeedsPerSecond.toLocaleString()} seeds/s</div></div>
+              <div className="p-2 rounded bg-slate-900/80 border border-slate-800 min-w-0"><div className="text-[10px] uppercase text-slate-500">Sampled Total</div><div className="text-sm font-semibold text-slate-100 break-words">{seedReport.seeds.toLocaleString()} seeds / {seedReport.addresses.toLocaleString()} addr</div></div>
@@ -107,3 +107,3 @@
-                  <div className="flex items-center justify-between text-slate-300">
-                    <span className="inline-flex items-center gap-1.5"><Activity className="w-3 h-3 text-violet-400" /><span>{idx + 1}. {st.label}</span></span>
-                    <span className="text-slate-400"><strong className="text-slate-100">{st.percent.toFixed(1)}%</strong> · {st.usPerSeed.toFixed(1)} µs/seed · {st.usPerAddress.toFixed(1)} µs/addr ({st.totalMs.toFixed(1)} ms)</span>
+                  <div className="flex flex-wrap items-center justify-between gap-1 text-slate-300">
+                    <span className="inline-flex items-center gap-1.5"><Activity className="w-3 h-3 text-violet-400 shrink-0" /><span>{idx + 1}. {st.label}</span></span>
+                    <span className="text-slate-400 break-words"><strong className="text-slate-100">{st.percent.toFixed(1)}%</strong> · {st.usPerSeed.toFixed(1)} µs/seed · {st.usPerAddress.toFixed(1)} µs/addr ({st.totalMs.toFixed(1)} ms)</span>
@@ -121,2 +121,2 @@
-              <div className="flex items-center gap-2">
-                <KeyRound className="w-3.5 h-3.5 text-sky-400" />
+              <div className="flex flex-wrap items-center gap-2 min-w-0">
+                <KeyRound className="w-3.5 h-3.5 text-sky-400 shrink-0" />
@@ -126 +126 @@
-              <button type="button" disabled={runningRaw || disabled} onClick={handleRunRawStageBenchmark} className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded bg-sky-400 text-slate-950 hover:bg-sky-300 disabled:opacity-40 cursor-pointer">
+              <button type="button" disabled={runningRaw || disabled} onClick={handleRunRawStageBenchmark} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-semibold rounded bg-sky-400 text-slate-950 hover:bg-sky-300 disabled:opacity-40 cursor-pointer">
@@ -134 +134 @@
-                  <div className="flex items-center justify-between text-slate-300">
+                  <div className="flex flex-wrap items-center justify-between gap-1 text-slate-300">
@@ -136 +136 @@
-                    <span className="text-slate-400"><strong className="text-slate-100">{st.percent.toFixed(2)}%</strong> · {st.usPerAttempt.toFixed(3)} µs/addr ({st.totalMs.toFixed(1)} ms)</span>
+                    <span className="text-slate-400 break-words"><strong className="text-slate-100">{st.percent.toFixed(2)}%</strong> · {st.usPerAttempt.toFixed(3)} µs/addr ({st.totalMs.toFixed(1)} ms)</span>
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-design-wizard.tsx components/vault/vanity-design-wizard.tsx
--- /tmp/orig_baseline/components/vault/vanity-design-wizard.tsx	2026-12-11 12:00:46.923205770 +0000
+++ components/vault/vanity-design-wizard.tsx	2026-12-11 12:14:30.431626209 +0000
@@ -120 +120 @@
-    <section className="rounded-lg border border-sky-500/30 bg-slate-900/75 p-5 space-y-4">
+    <section className="rounded-lg border border-sky-500/30 bg-slate-900/75 p-3.5 sm:p-5 space-y-4">
@@ -122,2 +122,2 @@
-        <div>
-          <h2 className="text-sm sm:text-base font-semibold text-slate-100 flex items-center gap-2"><Compass className="w-4 h-4 text-sky-400" /><span>Design Your Wallet — Guided 3-Step Flow</span></h2>
+        <div className="min-w-0">
+          <h2 className="text-sm sm:text-base font-semibold text-slate-100 flex items-center gap-2"><Compass className="w-4 h-4 text-sky-400 shrink-0" /><span>Design Your Wallet — Guided 3-Step Flow</span></h2>
@@ -138 +138 @@
-              <button key={card.id} type="button" onClick={() => { setGoal(card.id); applyGoalPattern(card.id) }} className={`p-3 rounded-lg border text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${active ? 'border-sky-400 bg-sky-950/50 text-slate-100' : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'}`}>
+              <button key={card.id} type="button" onClick={() => { setGoal(card.id); applyGoalPattern(card.id) }} className={`min-h-[44px] p-3 rounded-lg border text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${active ? 'border-sky-400 bg-sky-950/50 text-slate-100' : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'}`}>
@@ -149 +149 @@
-              <div className="flex items-center gap-2">
+              <div className="flex flex-wrap items-center gap-2 min-w-0">
@@ -151 +151 @@
-                {[2, 3, 4, 5, 6].map((n) => (<button key={n} type="button" onClick={() => { setZeroCount(n); applyGoalPattern('leading-zeros', { zeros: n }) }} className={`px-2.5 py-1 rounded font-mono text-xs border cursor-pointer ${zeroCount === n ? 'bg-sky-400 text-slate-950 border-sky-400 font-bold' : 'bg-slate-900 text-slate-300 border-slate-700'}`}>{n} zeros (0x{'0'.repeat(n)}…)</button>))}
+                {[2, 3, 4, 5, 6].map((n) => (<button key={n} type="button" onClick={() => { setZeroCount(n); applyGoalPattern('leading-zeros', { zeros: n }) }} className={`min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded font-mono text-xs border cursor-pointer ${zeroCount === n ? 'bg-sky-400 text-slate-950 border-sky-400 font-bold' : 'bg-slate-900 text-slate-300 border-slate-700'}`}>{n} zeros (0x{'0'.repeat(n)}…)</button>))}
@@ -163,3 +163,3 @@
-              <input type="text" value={wordText} onChange={(e) => { setWordText(e.target.value); applyGoalPattern('word', { word: e.target.value }) }} placeholder="e.g. cafe, dead, coffee" className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 font-mono text-xs text-slate-100 w-40" />
-              <div className="inline-flex rounded border border-slate-700 bg-slate-900 p-0.5">
-                {WORD_PLACEMENT_MODES.map((m) => (<button key={m} type="button" onClick={() => { setWordMode(m); applyGoalPattern('word', { wMode: m }) }} className={`px-2 py-0.5 rounded font-mono text-[11px] uppercase cursor-pointer ${wordMode === m ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400'}`}>{m}</button>))}
+              <input type="text" value={wordText} onChange={(e) => { setWordText(e.target.value); applyGoalPattern('word', { word: e.target.value }) }} placeholder="e.g. cafe, dead, coffee" className="min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded bg-slate-900 border border-slate-700 font-mono text-xs text-slate-100 w-full sm:w-40" />
+              <div className="inline-flex flex-wrap max-w-full rounded border border-slate-700 bg-slate-900 p-0.5 gap-0.5">
+                {WORD_PLACEMENT_MODES.map((m) => (<button key={m} type="button" onClick={() => { setWordMode(m); applyGoalPattern('word', { wMode: m }) }} className={`min-h-[44px] sm:min-h-0 px-2.5 py-0.5 rounded font-mono text-[11px] uppercase cursor-pointer ${wordMode === m ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400'}`}>{m}</button>))}
@@ -167 +167 @@
-              {wordAnalysis.candidates[0] && <span className="font-mono text-emerald-300">→ 0x{wordAnalysis.candidates[0].hex} ({wordAnalysis.candidates[0].note})</span>}
+              {wordAnalysis.candidates[0] && <span className="font-mono text-emerald-300 break-words">→ 0x{wordAnalysis.candidates[0].hex} ({wordAnalysis.candidates[0].note})</span>}
@@ -171 +171 @@
-              {FEATURED_WORDS.map((w) => (<button key={w} type="button" onClick={() => { setWordText(w); applyGoalPattern('word', { word: w }) }} className="px-2 py-0.5 rounded border border-slate-700 bg-slate-900 hover:border-sky-500/50 font-mono text-[11px] text-amber-300 cursor-pointer">{w.toUpperCase()}</button>))}
+              {FEATURED_WORDS.map((w) => (<button key={w} type="button" onClick={() => { setWordText(w); applyGoalPattern('word', { word: w }) }} className="min-h-[44px] sm:min-h-0 px-2.5 py-0.5 rounded border border-slate-700 bg-slate-900 hover:border-sky-500/50 font-mono text-[11px] text-amber-300 cursor-pointer">{w.toUpperCase()}</button>))}
@@ -178,3 +178,3 @@
-            <div className="inline-flex rounded border border-slate-700 bg-slate-900 p-0.5">
-              <button type="button" onClick={() => { setNumSubMode('char-count'); applyGoalPattern('number-pattern', { nMode: 'char-count' }) }} className={`px-2.5 py-1 rounded font-mono text-[11px] cursor-pointer ${numSubMode === 'char-count' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400'}`}>Character Count</button>
-              <button type="button" onClick={() => { setNumSubMode('fixed-positions'); applyGoalPattern('number-pattern', { nMode: 'fixed-positions' }) }} className={`px-2.5 py-1 rounded font-mono text-[11px] cursor-pointer ${numSubMode === 'fixed-positions' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400'}`}>Fixed Positions</button>
+            <div className="inline-flex flex-wrap max-w-full rounded border border-slate-700 bg-slate-900 p-0.5 gap-0.5">
+              <button type="button" onClick={() => { setNumSubMode('char-count'); applyGoalPattern('number-pattern', { nMode: 'char-count' }) }} className={`min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded font-mono text-[11px] cursor-pointer ${numSubMode === 'char-count' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400'}`}>Character Count</button>
+              <button type="button" onClick={() => { setNumSubMode('fixed-positions'); applyGoalPattern('number-pattern', { nMode: 'fixed-positions' }) }} className={`min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded font-mono text-[11px] cursor-pointer ${numSubMode === 'fixed-positions' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400'}`}>Fixed Positions</button>
@@ -185 +185 @@
-                {['0', '7', '8', '9'].map((d) => (<button key={d} type="button" onClick={() => { setFavDigit(d); applyGoalPattern('number-pattern', { digit: d }) }} className={`px-2 py-0.5 rounded font-mono border cursor-pointer ${favDigit === d ? 'bg-sky-400 text-slate-950 border-sky-400 font-bold' : 'bg-slate-900 text-slate-300 border-slate-700'}`}>{d}</button>))}
+                {['0', '7', '8', '9'].map((d) => (<button key={d} type="button" onClick={() => { setFavDigit(d); applyGoalPattern('number-pattern', { digit: d }) }} className={`min-h-[44px] sm:min-h-0 min-w-[44px] sm:min-w-0 px-2.5 py-0.5 rounded font-mono border cursor-pointer ${favDigit === d ? 'bg-sky-400 text-slate-950 border-sky-400 font-bold' : 'bg-slate-900 text-slate-300 border-slate-700'}`}>{d}</button>))}
@@ -187 +187 @@
-                {[8, 10, 12, 14].map((c) => (<button key={c} type="button" onClick={() => { setDigitTargetCount(c); applyGoalPattern('number-pattern', { dCount: c }) }} className={`px-2 py-0.5 rounded font-mono border cursor-pointer ${digitTargetCount === c ? 'bg-sky-400 text-slate-950 border-sky-400 font-bold' : 'bg-slate-900 text-slate-300 border-slate-700'}`}>≥{c}</button>))}
+                {[8, 10, 12, 14].map((c) => (<button key={c} type="button" onClick={() => { setDigitTargetCount(c); applyGoalPattern('number-pattern', { dCount: c }) }} className={`min-h-[44px] sm:min-h-0 px-2.5 py-0.5 rounded font-mono border cursor-pointer ${digitTargetCount === c ? 'bg-sky-400 text-slate-950 border-sky-400 font-bold' : 'bg-slate-900 text-slate-300 border-slate-700'}`}>≥{c}</button>))}
@@ -190 +190 @@
-              <div className="flex flex-wrap items-center gap-2"><span>Position map (pos=hex):</span><input type="text" value={fixedSpec} onChange={(e) => { setFixedSpec(e.target.value); applyGoalPattern('number-pattern', { fSpec: e.target.value }) }} className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 font-mono text-xs text-slate-100 w-56" /></div>
+              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto"><span>Position map (pos=hex):</span><input type="text" value={fixedSpec} onChange={(e) => { setFixedSpec(e.target.value); applyGoalPattern('number-pattern', { fSpec: e.target.value }) }} className="min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded bg-slate-900 border border-slate-700 font-mono text-xs text-slate-100 w-full sm:w-56" /></div>
@@ -197,3 +197,3 @@
-            <div className="inline-flex rounded border border-slate-700 bg-slate-900 p-0.5">
-              <button type="button" onClick={() => { setSymSubMode('mirror'); applyGoalPattern('symmetric', { sMode: 'mirror' }) }} className={`px-2.5 py-1 rounded font-mono text-[11px] cursor-pointer ${symSubMode === 'mirror' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400'}`}>Mirror Bookends (0xAB…BA)</button>
-              <button type="button" onClick={() => { setSymSubMode('palindrome-anywhere'); applyGoalPattern('symmetric', { sMode: 'palindrome-anywhere' }) }} className={`px-2.5 py-1 rounded font-mono text-[11px] cursor-pointer ${symSubMode === 'palindrome-anywhere' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400'}`}>Palindrome Substring</button>
+            <div className="inline-flex flex-wrap max-w-full rounded border border-slate-700 bg-slate-900 p-0.5 gap-0.5">
+              <button type="button" onClick={() => { setSymSubMode('mirror'); applyGoalPattern('symmetric', { sMode: 'mirror' }) }} className={`min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded font-mono text-[11px] cursor-pointer ${symSubMode === 'mirror' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400'}`}>Mirror Bookends (0xAB…BA)</button>
+              <button type="button" onClick={() => { setSymSubMode('palindrome-anywhere'); applyGoalPattern('symmetric', { sMode: 'palindrome-anywhere' }) }} className={`min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded font-mono text-[11px] cursor-pointer ${symSubMode === 'palindrome-anywhere' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400'}`}>Palindrome Substring</button>
@@ -202 +202 @@
-              <div className="flex items-center gap-2"><span>Bookend length:</span>{[2, 3, 4, 5].map((l) => (<button key={l} type="button" onClick={() => { setMirrorLen(l); applyGoalPattern('symmetric', { mLen: l }) }} className={`px-2.5 py-0.5 rounded font-mono border cursor-pointer ${mirrorLen === l ? 'bg-sky-400 text-slate-950 border-sky-400 font-bold' : 'bg-slate-900 text-slate-300 border-slate-700'}`}>{l} chars</button>))}</div>
+              <div className="flex flex-wrap items-center gap-2"><span>Bookend length:</span>{[2, 3, 4, 5].map((l) => (<button key={l} type="button" onClick={() => { setMirrorLen(l); applyGoalPattern('symmetric', { mLen: l }) }} className={`min-h-[44px] sm:min-h-0 px-2.5 py-0.5 rounded font-mono border cursor-pointer ${mirrorLen === l ? 'bg-sky-400 text-slate-950 border-sky-400 font-bold' : 'bg-slate-900 text-slate-300 border-slate-700'}`}>{l} chars</button>))}</div>
@@ -204 +204 @@
-              <div className="flex items-center gap-2"><span>Palindrome odd length:</span>{[5, 7, 9, 11].map((l) => (<button key={l} type="button" onClick={() => { setPalLen(l); applyGoalPattern('symmetric', { pLen: l }) }} className={`px-2.5 py-0.5 rounded font-mono border cursor-pointer ${palLen === l ? 'bg-sky-400 text-slate-950 border-sky-400 font-bold' : 'bg-slate-900 text-slate-300 border-slate-700'}`}>{l} chars</button>))}</div>
+              <div className="flex flex-wrap items-center gap-2"><span>Palindrome odd length:</span>{[5, 7, 9, 11].map((l) => (<button key={l} type="button" onClick={() => { setPalLen(l); applyGoalPattern('symmetric', { pLen: l }) }} className={`min-h-[44px] sm:min-h-0 px-2.5 py-0.5 rounded font-mono border cursor-pointer ${palLen === l ? 'bg-sky-400 text-slate-950 border-sky-400 font-bold' : 'bg-slate-900 text-slate-300 border-slate-700'}`}>{l} chars</button>))}</div>
@@ -212 +212 @@
-          <div className="space-y-0.5">
+          <div className="space-y-0.5 min-w-0">
@@ -214,2 +214,2 @@
-            <div className="text-xs font-mono text-slate-200 flex flex-wrap items-center gap-1.5">
-              <span>Active Rule: <strong className="text-sky-300">{validation.compiledPatterns.map((c) => c.label).join(' | ') || 'Configure pattern'}</strong> ·</span>
+            <div className="text-xs font-mono text-slate-200 flex flex-wrap items-center gap-1.5 break-words">
+              <span>Active Rule: <strong className="text-sky-300 break-all">{validation.compiledPatterns.map((c) => c.label).join(' | ') || 'Configure pattern'}</strong> ·</span>
@@ -220 +220 @@
-          <div className="flex items-center gap-2">
+          <div className="flex flex-wrap items-center gap-2">
@@ -222 +222 @@
-              <button type="button" onClick={() => { const p = buildGoalPattern(goal); if (p) onAddGoalPattern(p); else onSwitchToSearch?.() }} className="inline-flex items-center gap-1 px-3 py-2 rounded-md text-xs font-medium bg-slate-900 text-sky-300 border border-sky-500/40 hover:bg-slate-800 cursor-pointer"><Plus className="w-3.5 h-3.5" /><span>Add to Search</span></button>
+              <button type="button" onClick={() => { const p = buildGoalPattern(goal); if (p) onAddGoalPattern(p); else onSwitchToSearch?.() }} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 py-2 rounded-md text-xs font-medium bg-slate-900 text-sky-300 border border-sky-500/40 hover:bg-slate-800 cursor-pointer"><Plus className="w-3.5 h-3.5" /><span>Add to Search</span></button>
@@ -225 +225 @@
-              <button type="button" onClick={onStop} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer"><Square className="w-3.5 h-3.5" /><span>Stop Search</span></button>
+              <button type="button" onClick={onStop} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-4 py-2 rounded-md text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer"><Square className="w-3.5 h-3.5" /><span>Stop Search</span></button>
@@ -227 +227 @@
-              <button type="button" disabled={startBlocked} onClick={onStart} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-sky-400 text-slate-950 hover:bg-sky-300 disabled:opacity-40 cursor-pointer"><Play className="w-3.5 h-3.5" /><span>Start Guided Search</span></button>
+              <button type="button" disabled={startBlocked} onClick={onStart} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-4 py-2 rounded-md text-xs font-semibold bg-sky-400 text-slate-950 hover:bg-sky-300 disabled:opacity-40 cursor-pointer"><Play className="w-3.5 h-3.5" /><span>Start Guided Search</span></button>
@@ -237 +237 @@
-          <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5"><Award className="w-3.5 h-3.5 text-emerald-400" /><span>Step 3 · Match Specialness Score &amp; Cohort Comparison</span></span>
+          <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5"><Award className="w-3.5 h-3.5 text-emerald-400 shrink-0" /><span>Step 3 · Match Specialness Score &amp; Cohort Comparison</span></span>
@@ -243,2 +243,2 @@
-              <div className="flex items-center gap-2 font-mono"><CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /><Eip8117Address address={latestMatch.address} className="text-emerald-200 font-bold" /><span className="text-slate-400">({matchCount} found)</span></div>
-              <div className="flex items-center gap-2 font-mono">
+              <div className="flex flex-wrap items-center gap-2 font-mono min-w-0"><CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /><Eip8117Address address={latestMatch.address} className="text-emerald-200 font-bold break-all" /><span className="text-slate-400">({matchCount} found)</span></div>
+              <div className="flex flex-wrap items-center gap-2 font-mono">
@@ -271 +271 @@
-              <button type="button" disabled={isRunning || isCheckingLatest} aria-busy={isCheckingLatest} onClick={() => void handleCheckLatestBalance()} className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-sky-400 text-slate-950 font-semibold hover:bg-sky-300 disabled:opacity-40 cursor-pointer">
+              <button type="button" disabled={isRunning || isCheckingLatest} aria-busy={isCheckingLatest} onClick={() => void handleCheckLatestBalance()} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1 rounded-md bg-sky-400 text-slate-950 font-semibold hover:bg-sky-300 disabled:opacity-40 cursor-pointer">
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-fixed-positions-picker.tsx components/vault/vanity-fixed-positions-picker.tsx
--- /tmp/orig_baseline/components/vault/vanity-fixed-positions-picker.tsx	2026-12-11 12:00:47.545077063 +0000
+++ components/vault/vanity-fixed-positions-picker.tsx	2026-12-11 12:16:03.195422968 +0000
@@ -87 +87 @@
-      <div className="grid grid-cols-10 gap-1 font-mono text-[11px]">
+      <div className="grid grid-cols-8 sm:grid-cols-10 gap-1 font-mono text-[11px]">
@@ -97 +97 @@
-              className={`h-7 rounded flex flex-col items-center justify-center border transition-colors cursor-pointer ${
+              className={`h-9 sm:h-7 rounded flex flex-col items-center justify-center border transition-colors cursor-pointer ${
@@ -114 +114 @@
-        <div className="flex items-center gap-2 p-1.5 rounded bg-slate-950 border border-sky-600/40">
+        <div className="flex flex-wrap items-center gap-2 p-2 rounded bg-slate-950 border border-sky-600/40">
@@ -131 +131 @@
-            className="w-10 px-1.5 py-0.5 text-center font-mono font-bold bg-slate-900 border border-slate-700 rounded text-slate-100 uppercase"
+            className="w-12 min-h-[44px] sm:min-h-0 px-1.5 py-0.5 text-center font-mono font-bold bg-slate-900 border border-slate-700 rounded text-slate-100 uppercase"
@@ -136 +136 @@
-            className="px-2 py-0.5 text-[11px] font-semibold bg-sky-500 text-slate-950 rounded hover:bg-sky-400 cursor-pointer"
+            className="min-h-[44px] sm:min-h-0 px-3 sm:px-2 py-0.5 text-[11px] font-semibold bg-sky-500 text-slate-950 rounded hover:bg-sky-400 cursor-pointer"
@@ -143 +143 @@
-            className="px-2 py-0.5 text-[11px] text-slate-400 hover:text-rose-400 cursor-pointer"
+            className="min-h-[44px] sm:min-h-0 px-3 sm:px-2 py-0.5 text-[11px] text-slate-400 hover:text-rose-400 cursor-pointer"
@@ -150 +150 @@
-            className="p-1 text-slate-500 hover:text-slate-300 cursor-pointer ml-auto"
+            className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 text-slate-500 hover:text-slate-300 cursor-pointer ml-auto"
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-found-match-card.tsx components/vault/vanity-found-match-card.tsx
--- /tmp/orig_baseline/components/vault/vanity-found-match-card.tsx	2026-12-11 12:00:46.985923376 +0000
+++ components/vault/vanity-found-match-card.tsx	2026-12-11 12:18:34.964121817 +0000
@@ -55,2 +55,2 @@
-      <div className="flex items-center justify-between gap-2 min-w-0">
-        <div className="flex items-center gap-1.5 min-w-0">
+      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
+        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
@@ -69 +69 @@
-        <div className="flex items-center gap-1.5 shrink-0">
+        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
@@ -87 +87 @@
-            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-700 bg-slate-950 text-[10px] font-mono text-slate-200 hover:border-emerald-500/60 hover:text-emerald-200 cursor-pointer whitespace-nowrap"
+            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-1.5 py-0.5 rounded border border-slate-700 bg-slate-950 text-[10px] font-mono text-slate-200 hover:border-emerald-500/60 hover:text-emerald-200 cursor-pointer whitespace-nowrap"
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-found-results-section.tsx components/vault/vanity-found-results-section.tsx
--- /tmp/orig_baseline/components/vault/vanity-found-results-section.tsx	2026-12-11 12:00:47.237751144 +0000
+++ components/vault/vanity-found-results-section.tsx	2026-12-11 12:18:32.023336509 +0000
@@ -62 +62 @@
-        <button type="button" aria-expanded={!isCollapsed} onClick={() => setIsCollapsed((c) => !c)} className="inline-flex items-center gap-2 text-xs text-left cursor-pointer group">
+        <button type="button" aria-expanded={!isCollapsed} onClick={() => setIsCollapsed((c) => !c)} className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 text-xs text-left cursor-pointer group">
@@ -78 +78 @@
-            <button type="button" onClick={handleMarkAllSeen} className="px-2 py-1 rounded border border-slate-800 bg-slate-900 text-slate-300 hover:text-white font-mono cursor-pointer whitespace-nowrap">
+            <button type="button" onClick={handleMarkAllSeen} className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded border border-slate-800 bg-slate-900 text-slate-300 hover:text-white font-mono cursor-pointer whitespace-nowrap">
@@ -86 +86 @@
-            className={`px-2 py-1 rounded border font-mono cursor-pointer whitespace-nowrap ${
+            className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded border font-mono cursor-pointer whitespace-nowrap ${
@@ -93 +93 @@
-            <button type="button" onClick={onJumpToResults} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-sky-500/40 bg-sky-950/40 text-sky-200 hover:bg-sky-900/50 font-medium cursor-pointer whitespace-nowrap">
+            <button type="button" onClick={onJumpToResults} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded border border-sky-500/40 bg-sky-950/40 text-sky-200 hover:bg-sky-900/50 font-medium cursor-pointer whitespace-nowrap">
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-history-filters.tsx components/vault/vanity-history-filters.tsx
--- /tmp/orig_baseline/components/vault/vanity-history-filters.tsx	2026-12-11 12:00:47.227012312 +0000
+++ components/vault/vanity-history-filters.tsx	2026-12-11 12:17:02.291097458 +0000
@@ -75 +75 @@
-            <select value={selectedSheetDate} disabled={isRefreshing} onChange={(e) => onSelectSheetDate(e.target.value)} aria-label="Select Sheet runs date file" className="px-2 py-1.5 text-xs font-mono bg-slate-950 border border-slate-700 rounded text-slate-100 disabled:opacity-50">
+            <select value={selectedSheetDate} disabled={isRefreshing} onChange={(e) => onSelectSheetDate(e.target.value)} aria-label="Select Sheet runs date file" className="min-h-[44px] sm:min-h-0 px-2 py-1.5 text-xs font-mono bg-slate-950 border border-slate-700 rounded text-slate-100 disabled:opacity-50">
@@ -79 +79 @@
-          <button type="button" onClick={onRefresh} disabled={isRefreshing} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-sky-200 bg-sky-950/40 border border-sky-700/60 hover:bg-sky-900/50 disabled:opacity-50 rounded cursor-pointer">
+          <button type="button" onClick={onRefresh} disabled={isRefreshing} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-medium text-sky-200 bg-sky-950/40 border border-sky-700/60 hover:bg-sky-900/50 disabled:opacity-50 rounded cursor-pointer">
@@ -83 +83 @@
-            <button type="button" onClick={onToggleSelectAll} className="px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer">
+            <button type="button" onClick={onToggleSelectAll} className="min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer">
@@ -88 +88 @@
-            <button type="button" onClick={onDeleteSelected} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-300 bg-rose-950/40 border border-rose-800/60 hover:bg-rose-900/50 rounded cursor-pointer">
+            <button type="button" onClick={onDeleteSelected} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-medium text-rose-300 bg-rose-950/40 border border-rose-800/60 hover:bg-rose-900/50 rounded cursor-pointer">
@@ -92 +92 @@
-          <button type="button" disabled={totalMergedCount === 0} onClick={onClearAll} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-300 bg-slate-950 border border-slate-800 hover:bg-rose-950/40 disabled:opacity-40 rounded cursor-pointer">
+          <button type="button" disabled={totalMergedCount === 0} onClick={onClearAll} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-medium text-rose-300 bg-slate-950 border border-slate-800 hover:bg-rose-950/40 disabled:opacity-40 rounded cursor-pointer">
@@ -99,4 +99,4 @@
-        <div><span className="text-slate-400 block">Total Runs</span><strong className="text-base text-slate-100">{totals.runs.toLocaleString()}</strong></div>
-        <div><span className="text-slate-400 block">Total Attempts</span><strong className="text-base text-sky-300">{totals.totalAttempts.toLocaleString()}</strong></div>
-        <div><span className="text-slate-400 block">Average Speed</span><strong className="text-base text-emerald-300">{totals.avgSpeed.toLocaleString()} /s</strong></div>
-        <div><span className="text-slate-400 block">Matches &amp; Saved</span><strong className="text-base text-amber-300">{totals.totalMatches.toLocaleString()} found, {totals.totalSaved.toLocaleString()} saved</strong></div>
+        <div className="min-w-0"><span className="text-slate-400 block">Total Runs</span><strong className="text-base text-slate-100">{totals.runs.toLocaleString()}</strong></div>
+        <div className="min-w-0"><span className="text-slate-400 block">Total Attempts</span><strong className="text-base text-sky-300">{totals.totalAttempts.toLocaleString()}</strong></div>
+        <div className="min-w-0"><span className="text-slate-400 block">Average Speed</span><strong className="text-base text-emerald-300">{totals.avgSpeed.toLocaleString()} /s</strong></div>
+        <div className="min-w-0"><span className="text-slate-400 block">Matches &amp; Saved</span><strong className="text-base text-amber-300 break-words">{totals.totalMatches.toLocaleString()} found, {totals.totalSaved.toLocaleString()} saved</strong></div>
@@ -106 +106 @@
-        <label className="flex flex-col gap-1 text-slate-400">
+        <label className="flex flex-col gap-1 text-slate-400 min-w-0">
@@ -108 +108 @@
-          <input type="date" value={dateFrom} onChange={(e) => onChangeDateFrom(e.target.value)} className="px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-slate-100" />
+          <input type="date" value={dateFrom} onChange={(e) => onChangeDateFrom(e.target.value)} className="min-h-[44px] sm:min-h-0 px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-slate-100" />
@@ -110 +110 @@
-        <label className="flex flex-col gap-1 text-slate-400">
+        <label className="flex flex-col gap-1 text-slate-400 min-w-0">
@@ -112 +112 @@
-          <input type="date" value={dateTo} onChange={(e) => onChangeDateTo(e.target.value)} className="px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-slate-100" />
+          <input type="date" value={dateTo} onChange={(e) => onChangeDateTo(e.target.value)} className="min-h-[44px] sm:min-h-0 px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-slate-100" />
@@ -114 +114 @@
-        <label className="flex flex-col gap-1 text-slate-400">
+        <label className="flex flex-col gap-1 text-slate-400 min-w-0">
@@ -116 +116 @@
-          <select value={sourceFilter} onChange={(e) => { const v = e.target.value; onChangeSourceFilter(v === 'vanity' || v === 'wordlist' ? v : 'all') }} className="px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-slate-100">
+          <select value={sourceFilter} onChange={(e) => { const v = e.target.value; onChangeSourceFilter(v === 'vanity' || v === 'wordlist' ? v : 'all') }} className="min-h-[44px] sm:min-h-0 px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-slate-100">
@@ -122 +122 @@
-        <label className="flex flex-col gap-1 text-slate-400">
+        <label className="flex flex-col gap-1 text-slate-400 min-w-0">
@@ -124 +124 @@
-          <select value={reasonFilter} onChange={(e) => { const found = STOP_REASONS.find((r) => r === e.target.value); onChangeReasonFilter(found ?? 'all') }} className="px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-slate-100">
+          <select value={reasonFilter} onChange={(e) => { const found = STOP_REASONS.find((r) => r === e.target.value); onChangeReasonFilter(found ?? 'all') }} className="min-h-[44px] sm:min-h-0 px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-slate-100">
@@ -128 +128 @@
-        <label className="flex flex-col gap-1 text-slate-400">
+        <label className="flex flex-col gap-1 text-slate-400 min-w-0">
@@ -130 +130 @@
-          <select value={matchesFilter} onChange={(e) => { const v = e.target.value; onChangeMatchesFilter(v === 'with-matches' || v === 'no-matches' ? v : 'all') }} className="px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-slate-100">
+          <select value={matchesFilter} onChange={(e) => { const v = e.target.value; onChangeMatchesFilter(v === 'with-matches' || v === 'no-matches' ? v : 'all') }} className="min-h-[44px] sm:min-h-0 px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-slate-100">
@@ -136 +136 @@
-        <div className="flex flex-col gap-1 text-slate-400">
+        <div className="flex flex-col gap-1 text-slate-400 min-w-0">
@@ -139 +139 @@
-            <input type="text" value={searchQuery} onChange={(e) => onChangeSearchQuery(e.target.value)} placeholder="Search pattern or id…" className="w-full px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-slate-100" />
+            <input type="text" value={searchQuery} onChange={(e) => onChangeSearchQuery(e.target.value)} placeholder="Search pattern or id…" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-slate-100" />
@@ -141 +141 @@
-              <button type="button" onClick={onResetFilters} title="Reset filters" className="px-2 py-1 text-slate-300 bg-slate-900 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer shrink-0">
+              <button type="button" onClick={onResetFilters} title="Reset filters" className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center px-2 py-1 text-slate-300 bg-slate-900 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer shrink-0">
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-history-tab.tsx components/vault/vanity-history-tab.tsx
--- /tmp/orig_baseline/components/vault/vanity-history-tab.tsx	2026-12-11 12:00:47.541246637 +0000
+++ components/vault/vanity-history-tab.tsx	2026-12-11 12:19:32.934544936 +0000
@@ -107 +107 @@
-    <section className="p-6 bg-slate-900/60 border border-slate-800 rounded-lg space-y-5">
+    <section className="p-3.5 sm:p-6 bg-slate-900/60 border border-slate-800 rounded-lg space-y-5">
@@ -154 +154 @@
-                    <td className="py-2.5 px-2.5 text-right whitespace-nowrap"><div className="inline-flex items-center justify-end gap-1.5 font-sans">{onRerunEntry && <button type="button" onClick={() => onRerunEntry(entry)} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded cursor-pointer"><RotateCcw className="w-3 h-3" /><span>Re-run</span></button>}{onSaveEntryAsPreset && <button type="button" onClick={() => { onSaveEntryAsPreset(entry); setSavedNoticeId(entry.id); setTimeout(() => setSavedNoticeId(null), 1800) }} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-sky-300 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer"><BookmarkPlus className="w-3 h-3" /><span>{savedNoticeId === entry.id ? 'Saved!' : 'Save preset'}</span></button>}<button type="button" onClick={(e) => { e.stopPropagation(); handleRemoveRuns([entry.id]) }} aria-label={`Delete run ${entry.id}`} title="Delete run" className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-300 bg-rose-950/30 border border-rose-800/60 hover:bg-rose-900/50 rounded cursor-pointer"><Trash2 className="w-3 h-3" /><span>Delete</span></button></div></td>
+                    <td className="py-2.5 px-2.5 text-right whitespace-nowrap"><div className="inline-flex items-center justify-end gap-1.5 font-sans">{onRerunEntry && <button type="button" onClick={() => onRerunEntry(entry)} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded cursor-pointer"><RotateCcw className="w-3 h-3" /><span>Re-run</span></button>}{onSaveEntryAsPreset && <button type="button" onClick={() => { onSaveEntryAsPreset(entry); setSavedNoticeId(entry.id); setTimeout(() => setSavedNoticeId(null), 1800) }} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] text-sky-300 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer"><BookmarkPlus className="w-3 h-3" /><span>{savedNoticeId === entry.id ? 'Saved!' : 'Save preset'}</span></button>}<button type="button" onClick={(e) => { e.stopPropagation(); handleRemoveRuns([entry.id]) }} aria-label={`Delete run ${entry.id}`} title="Delete run" className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] font-medium text-rose-300 bg-rose-950/30 border border-rose-800/60 hover:bg-rose-900/50 rounded cursor-pointer"><Trash2 className="w-3 h-3" /><span>Delete</span></button></div></td>
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-invalid-patterns-section.tsx components/vault/vanity-invalid-patterns-section.tsx
--- /tmp/orig_baseline/components/vault/vanity-invalid-patterns-section.tsx	2026-12-11 12:00:46.988565610 +0000
+++ components/vault/vanity-invalid-patterns-section.tsx	2026-12-11 12:18:51.026912971 +0000
@@ -47 +47 @@
-      <button type="button" aria-expanded={isExpanded} onClick={() => setUserOpen((prev) => (prev === null ? !isExpanded : !prev))} className="flex flex-wrap items-center justify-between gap-2 w-full text-xs text-left cursor-pointer group">
+      <button type="button" aria-expanded={isExpanded} onClick={() => setUserOpen((prev) => (prev === null ? !isExpanded : !prev))} className="flex flex-wrap items-center justify-between gap-2 min-h-[44px] sm:min-h-0 w-full text-xs text-left cursor-pointer group">
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-link-share-card.tsx components/vault/vanity-link-share-card.tsx
--- /tmp/orig_baseline/components/vault/vanity-link-share-card.tsx	2026-12-11 12:00:47.319758079 +0000
+++ components/vault/vanity-link-share-card.tsx	2026-12-11 12:19:06.139653531 +0000
@@ -98 +98 @@
-          <button type="button" disabled={savingKind !== null || shareState.patterns.length === 0} onClick={() => void handleCopy('share')} className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:border-slate-600 disabled:opacity-40 cursor-pointer">
+          <button type="button" disabled={savingKind !== null || shareState.patterns.length === 0} onClick={() => void handleCopy('share')} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-xs font-medium rounded border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:border-slate-600 disabled:opacity-40 cursor-pointer">
@@ -102 +102 @@
-          <div className="inline-flex items-center gap-1.5 rounded-md border border-indigo-500/40 bg-indigo-950/30 px-2 py-1">
+          <div className="inline-flex flex-wrap items-center gap-1.5 max-w-full rounded-md border border-indigo-500/40 bg-indigo-950/30 px-2 py-1">
@@ -104 +104 @@
-            <select id="vanity-autostart-delay" value={autoDelay} onChange={(e) => setAutoDelay(Number(e.target.value))} className="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] font-mono text-sky-300 focus:outline-none cursor-pointer">
+            <select id="vanity-autostart-delay" value={autoDelay} onChange={(e) => setAutoDelay(Number(e.target.value))} className="min-h-[44px] sm:min-h-0 bg-slate-900 border border-slate-700 rounded px-2 sm:px-1.5 py-0.5 text-[11px] font-mono text-sky-300 focus:outline-none cursor-pointer">
@@ -107 +107 @@
-            <button type="button" disabled={savingKind !== null || shareState.patterns.length === 0} onClick={() => void handleCopy('autostart')} className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border border-indigo-500/50 bg-indigo-900/50 text-indigo-100 hover:bg-indigo-800/60 disabled:opacity-40 cursor-pointer">
+            <button type="button" disabled={savingKind !== null || shareState.patterns.length === 0} onClick={() => void handleCopy('autostart')} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 text-[11px] font-medium rounded border border-indigo-500/50 bg-indigo-900/50 text-indigo-100 hover:bg-indigo-800/60 disabled:opacity-40 cursor-pointer">
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-manual-patterns-section.tsx components/vault/vanity-manual-patterns-section.tsx
--- /tmp/orig_baseline/components/vault/vanity-manual-patterns-section.tsx	2026-12-11 12:00:47.117872433 +0000
+++ components/vault/vanity-manual-patterns-section.tsx	2026-12-11 12:18:48.547758847 +0000
@@ -61 +61 @@
-          className="inline-flex flex-wrap items-center gap-2 text-xs text-left cursor-pointer group"
+          className="inline-flex flex-wrap items-center gap-2 min-h-[44px] sm:min-h-0 text-xs text-left cursor-pointer group"
@@ -78 +78 @@
-          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
+          className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-multi-and-row.tsx components/vault/vanity-multi-and-row.tsx
--- /tmp/orig_baseline/components/vault/vanity-multi-and-row.tsx	2026-12-11 12:00:47.537544837 +0000
+++ components/vault/vanity-multi-and-row.tsx	2026-12-11 12:16:11.385116042 +0000
@@ -73 +73 @@
-        <div role="group" aria-label="Multi-AND encoding" className="inline-flex rounded border border-slate-800 bg-slate-900 p-0.5 gap-0.5">
+        <div role="group" aria-label="Multi-AND encoding" className="inline-flex flex-wrap max-w-full rounded border border-slate-800 bg-slate-900 p-0.5 gap-0.5">
@@ -78 +78 @@
-              className={`px-2 py-0.5 text-[11px] font-mono rounded cursor-pointer disabled:opacity-40 ${encoding === encOpt ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}
+              className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 text-[11px] font-mono rounded cursor-pointer disabled:opacity-40 ${encoding === encOpt ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}
@@ -88 +88 @@
-          className="w-28 px-2 py-1 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
+          className="w-full sm:w-28 min-w-0 min-h-[44px] sm:min-h-0 px-2 py-1 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
@@ -94 +94 @@
-          className="w-28 px-2 py-1 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
+          className="w-full sm:w-28 min-w-0 min-h-[44px] sm:min-h-0 px-2 py-1 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
@@ -97,3 +97,3 @@
-          <span key={`${sub}-${idx}`} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-950/80 border border-sky-600/50 text-xs font-mono text-sky-200">
-            <span>&quot;{sub}&quot;</span>
-            <button type="button" disabled={disabled} onClick={() => handleRemoveSub(idx)} className="text-slate-400 hover:text-rose-400 cursor-pointer" aria-label={`Remove substring ${sub}`}>
+          <span key={`${sub}-${idx}`} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-950/80 border border-sky-600/50 text-xs font-mono text-sky-200 max-w-full">
+            <span className="truncate">&quot;{sub}&quot;</span>
+            <button type="button" disabled={disabled} onClick={() => handleRemoveSub(idx)} className="min-w-[28px] min-h-[28px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-slate-400 hover:text-rose-400 cursor-pointer" aria-label={`Remove substring ${sub}`}>
@@ -104 +104 @@
-        <div className="inline-flex items-center gap-1">
+        <div className="inline-flex items-center gap-1 w-full sm:w-auto min-w-0">
@@ -109 +109 @@
-            className={`w-36 px-2 py-1 text-xs font-mono bg-slate-900 border rounded text-slate-100 ${newSubError ? 'border-rose-500' : 'border-slate-800'}`}
+            className={`flex-1 sm:flex-none w-full sm:w-36 min-w-0 min-h-[44px] sm:min-h-0 px-2 py-1 text-xs font-mono bg-slate-900 border rounded text-slate-100 ${newSubError ? 'border-rose-500' : 'border-slate-800'}`}
@@ -111 +111 @@
-          <button type="button" disabled={disabled || !newSub.trim() || Boolean(newSubError)} onClick={handleAddSub} className="p-1 rounded bg-sky-600 hover:bg-sky-500 text-slate-950 disabled:opacity-40 cursor-pointer" aria-label="Add substring">
+          <button type="button" disabled={disabled || !newSub.trim() || Boolean(newSubError)} onClick={handleAddSub} className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1.5 rounded bg-sky-600 hover:bg-sky-500 text-slate-950 disabled:opacity-40 cursor-pointer shrink-0" aria-label="Add substring">
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-my-presets.tsx components/vault/vanity-my-presets.tsx
--- /tmp/orig_baseline/components/vault/vanity-my-presets.tsx	2026-12-11 12:00:47.215315169 +0000
+++ components/vault/vanity-my-presets.tsx	2026-12-11 12:16:48.653611815 +0000
@@ -57 +57 @@
-        <div className="flex items-center gap-2">
+        <div className="flex flex-wrap items-center gap-2 min-w-0">
@@ -63 +63 @@
-        <div className="flex flex-wrap items-center gap-2">
+        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
@@ -69 +69 @@
-            className="w-48 px-2.5 py-1 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100"
+            className="w-full sm:w-48 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100"
@@ -76 +76 @@
-            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded cursor-pointer"
+            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded cursor-pointer"
@@ -83 +83 @@
-            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-sky-300 bg-slate-900 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 rounded cursor-pointer"
+            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-xs text-sky-300 bg-slate-900 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 rounded cursor-pointer"
@@ -97 +97 @@
-              <div key={pr.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-800 bg-slate-900 text-xs">
+              <div key={pr.id} className="inline-flex flex-wrap max-w-full items-center gap-1.5 px-2.5 py-1 rounded border border-slate-800 bg-slate-900 text-xs">
@@ -105 +105 @@
-                      className="w-28 px-1.5 py-0.5 text-xs bg-slate-950 border border-slate-700 rounded text-slate-100"
+                      className="w-32 min-h-[44px] sm:min-h-0 px-1.5 py-0.5 text-xs bg-slate-950 border border-slate-700 rounded text-slate-100"
@@ -113 +113 @@
-                      className="text-emerald-400 hover:text-emerald-300 cursor-pointer"
+                      className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-emerald-400 hover:text-emerald-300 cursor-pointer"
@@ -123 +123 @@
-                      className="font-medium text-sky-300 hover:underline cursor-pointer"
+                      className="min-h-[44px] sm:min-h-0 font-medium text-sky-300 hover:underline cursor-pointer truncate max-w-[160px]"
@@ -132 +132 @@
-                      className="text-emerald-400 hover:text-emerald-300 cursor-pointer"
+                      className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-emerald-400 hover:text-emerald-300 cursor-pointer"
@@ -136 +136 @@
-                      <Play className="w-3 h-3" />
+                      <Play className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
@@ -141 +141 @@
-                      className="text-slate-400 hover:text-sky-300 cursor-pointer"
+                      className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-slate-400 hover:text-sky-300 cursor-pointer"
@@ -145 +145 @@
-                      {isPresetCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Link2 className="w-3 h-3" />}
+                      {isPresetCopied ? <Check className="w-3.5 h-3.5 sm:w-3 sm:h-3 text-emerald-400" /> : <Link2 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />}
@@ -151 +151 @@
-                      className="text-slate-400 hover:text-slate-200 cursor-pointer"
+                      className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-slate-400 hover:text-slate-200 cursor-pointer"
@@ -154 +154 @@
-                      <Edit3 className="w-3 h-3" />
+                      <Edit3 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
@@ -160 +160 @@
-                      className="text-slate-400 hover:text-rose-400 cursor-pointer"
+                      className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-slate-400 hover:text-rose-400 cursor-pointer"
@@ -163 +163 @@
-                      <Trash2 className="w-3 h-3" />
+                      <Trash2 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-panel.tsx components/vault/vanity-panel.tsx
--- /tmp/orig_baseline/components/vault/vanity-panel.tsx	2026-12-11 12:00:47.463603872 +0000
+++ components/vault/vanity-panel.tsx	2026-12-11 12:10:35.678465768 +0000
@@ -233 +233 @@
-    <div className="space-y-4">
+    <div className="space-y-4 overflow-x-clip">
@@ -242 +242 @@
-      {funnelNotice && activeTab === 'search' && <div role="status" className="px-3.5 py-2 rounded-md border border-emerald-500/40 bg-emerald-950/30 text-xs font-mono text-emerald-200 flex items-center justify-between"><span>✓ {funnelNotice}</span><button type="button" onClick={() => setFunnelNotice(null)} className="text-slate-400 hover:text-white cursor-pointer">Dismiss</button></div>}
+      {funnelNotice && activeTab === 'search' && <div role="status" className="px-3.5 py-2 rounded-md border border-emerald-500/40 bg-emerald-950/30 text-xs font-mono text-emerald-200 flex flex-wrap items-center justify-between gap-2"><span className="min-w-0 break-words">✓ {funnelNotice}</span><button type="button" onClick={() => setFunnelNotice(null)} className="min-h-[44px] sm:min-h-0 px-2 text-slate-400 hover:text-white cursor-pointer shrink-0">Dismiss</button></div>}
@@ -244 +244 @@
-      <div className={activeTab === 'search' && chainMode === 'evm' ? 'space-y-4 pb-16' : 'hidden'}>
+      <div className={activeTab === 'search' && chainMode === 'evm' ? 'space-y-4 pb-[calc(8.5rem+env(safe-area-inset-bottom,0px))] md:pb-16' : 'hidden'}>
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-pattern-bulk-actions.tsx components/vault/vanity-pattern-bulk-actions.tsx
--- /tmp/orig_baseline/components/vault/vanity-pattern-bulk-actions.tsx	2026-12-11 12:00:47.561003028 +0000
+++ components/vault/vanity-pattern-bulk-actions.tsx	2026-12-11 12:16:25.019148075 +0000
@@ -39 +39 @@
-        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-200 cursor-pointer select-none whitespace-nowrap">
+        <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-[11px] text-slate-200 cursor-pointer select-none whitespace-nowrap">
@@ -54 +54 @@
-            <button type="button" onClick={onClearSelection} className="text-[11px] text-slate-400 hover:text-white whitespace-nowrap cursor-pointer">
+            <button type="button" onClick={onClearSelection} className="min-h-[44px] sm:min-h-0 px-2 text-[11px] text-slate-400 hover:text-white whitespace-nowrap cursor-pointer">
@@ -64 +64 @@
-            <button type="button" disabled={disabled} onClick={() => onBulkSetDisabled(false)} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-slate-700 bg-slate-950 text-emerald-300 hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
+            <button type="button" disabled={disabled} onClick={() => onBulkSetDisabled(false)} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] rounded border border-slate-700 bg-slate-950 text-emerald-300 hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
@@ -67 +67 @@
-            <button type="button" disabled={disabled} onClick={() => onBulkSetDisabled(true)} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-slate-700 bg-slate-950 text-amber-300 hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
+            <button type="button" disabled={disabled} onClick={() => onBulkSetDisabled(true)} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] rounded border border-slate-700 bg-slate-950 text-amber-300 hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
@@ -70 +70 @@
-            <button type="button" disabled={disabled || atCap} onClick={onBulkDuplicate} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
+            <button type="button" disabled={disabled || atCap} onClick={onBulkDuplicate} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
@@ -78 +78 @@
-              className="px-2 py-1 text-[11px] bg-slate-950 border border-slate-700 rounded text-slate-200 max-w-[140px]"
+              className="min-h-[44px] sm:min-h-0 px-2 py-1 text-[11px] bg-slate-950 border border-slate-700 rounded text-slate-200 max-w-full sm:max-w-[140px]"
@@ -85 +85 @@
-            <button type="button" disabled={disabled} onClick={onBulkDelete} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-rose-700/60 bg-rose-950/40 text-rose-200 hover:bg-rose-900/50 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
+            <button type="button" disabled={disabled} onClick={onBulkDelete} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] rounded border border-rose-700/60 bg-rose-950/40 text-rose-200 hover:bg-rose-900/50 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
@@ -96 +96 @@
-          className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border whitespace-nowrap shrink-0 cursor-pointer ${
+          className={`inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-[11px] font-medium rounded border whitespace-nowrap shrink-0 cursor-pointer ${
@@ -107 +107 @@
-          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
+          className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-pattern-bulk-paste.tsx components/vault/vanity-pattern-bulk-paste.tsx
--- /tmp/orig_baseline/components/vault/vanity-pattern-bulk-paste.tsx	2026-12-11 12:00:46.956822382 +0000
+++ components/vault/vanity-pattern-bulk-paste.tsx	2026-12-11 12:18:53.209779255 +0000
@@ -57 +57 @@
-        <button type="button" onClick={onClose} aria-label="Close bulk paste" className="text-slate-400 hover:text-white cursor-pointer">
+        <button type="button" onClick={onClose} aria-label="Close bulk paste" className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 text-slate-400 hover:text-white cursor-pointer">
@@ -104 +104 @@
-        <div className="flex items-center gap-2">
+        <div className="flex flex-wrap items-center gap-2">
@@ -106 +106 @@
-            <button type="button" disabled={disabled} onClick={() => { setText(''); setNotice(null) }} className="px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-slate-300 hover:text-white whitespace-nowrap shrink-0 cursor-pointer">
+            <button type="button" disabled={disabled} onClick={() => { setText(''); setNotice(null) }} className="min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-slate-300 hover:text-white whitespace-nowrap shrink-0 cursor-pointer">
@@ -114 +114 @@
-            className="inline-flex items-center gap-1.5 px-3 py-1 rounded font-semibold bg-sky-400 text-slate-950 hover:bg-sky-300 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
+            className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1 rounded font-semibold bg-sky-400 text-slate-950 hover:bg-sky-300 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-pattern-list.tsx components/vault/vanity-pattern-list.tsx
--- /tmp/orig_baseline/components/vault/vanity-pattern-list.tsx	2026-12-11 12:00:47.680457100 +0000
+++ components/vault/vanity-pattern-list.tsx	2026-12-11 12:19:33.468238166 +0000
@@ -108 +108 @@
-            <button type="button" disabled={disabled} onClick={() => onUpdateTargetGroups(patterns, createNewTargetGroup(safeGroups).targetGroups)} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"><Layers className="w-3.5 h-3.5 text-sky-400" /><span>New Target</span></button>
+            <button type="button" disabled={disabled} onClick={() => onUpdateTargetGroups(patterns, createNewTargetGroup(safeGroups).targetGroups)} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"><Layers className="w-3.5 h-3.5 text-sky-400" /><span>New Target</span></button>
@@ -110 +110 @@
-          <button type="button" disabled={disabled || patterns.length >= MAX_VANITY_PATTERNS} onClick={onAddPattern} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"><Plus className="w-3.5 h-3.5" /><span>Add Pattern</span></button>
+          <button type="button" disabled={disabled || patterns.length >= MAX_VANITY_PATTERNS} onClick={onAddPattern} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"><Plus className="w-3.5 h-3.5" /><span>Add Pattern</span></button>
@@ -126 +126 @@
-          <button type="button" onClick={() => handleChangeFilter(DEFAULT_PATTERN_FILTER_STATE)} className="px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-sky-300 hover:bg-slate-800 cursor-pointer whitespace-nowrap">Reset filters</button>
+          <button type="button" onClick={() => handleChangeFilter(DEFAULT_PATTERN_FILTER_STATE)} className="min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-sky-300 hover:bg-slate-800 cursor-pointer whitespace-nowrap">Reset filters</button>
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-pattern-menu.tsx components/vault/vanity-pattern-menu.tsx
--- /tmp/orig_baseline/components/vault/vanity-pattern-menu.tsx	2026-12-11 12:00:47.672954442 +0000
+++ components/vault/vanity-pattern-menu.tsx	2026-12-11 12:11:50.454448222 +0000
@@ -40 +40 @@
-        className={`inline-flex items-center justify-center px-2 py-1 text-xs font-mono rounded border cursor-pointer transition-colors disabled:opacity-40 ${hasCustomOptions ? 'border-sky-500/50 bg-sky-950/40 text-sky-300' : 'border-slate-800 bg-slate-900 text-slate-300 hover:text-white'}`}
+        className={`inline-flex items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 px-2 py-1 text-xs font-mono rounded border cursor-pointer transition-colors disabled:opacity-40 ${hasCustomOptions ? 'border-sky-500/50 bg-sky-950/40 text-sky-300' : 'border-slate-800 bg-slate-900 text-slate-300 hover:text-white'}`}
@@ -46 +46 @@
-        <div className="absolute right-0 mt-1.5 w-64 z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3 space-y-2.5 text-xs">
+        <div className="max-sm:fixed max-sm:inset-x-3 max-sm:bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] max-sm:max-h-[75vh] max-sm:overflow-y-auto sm:absolute sm:right-0 sm:mt-1.5 sm:w-64 max-w-[calc(100vw-1.5rem)] z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3 space-y-2.5 text-xs">
@@ -57 +57 @@
-              className="w-full px-2 py-1 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100 placeholder:text-slate-500"
+              className="w-full min-h-[44px] sm:min-h-0 px-2 py-1 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100 placeholder:text-slate-500"
@@ -71 +71 @@
-                className="w-20 px-1.5 py-1 text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100 text-center"
+                className="w-20 min-h-[44px] sm:min-h-0 px-1.5 py-1 text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100 text-center"
@@ -76 +76 @@
-          <label className="flex items-center justify-between pt-1 border-t border-slate-800 text-[11px] text-slate-200 cursor-pointer select-none">
+          <label className="flex items-center justify-between min-h-[44px] sm:min-h-0 pt-1 border-t border-slate-800 text-[11px] text-slate-200 cursor-pointer select-none">
@@ -85 +85 @@
-              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded bg-sky-400 text-slate-950 hover:bg-sky-300 disabled:opacity-40 cursor-pointer"
+              className="w-full min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded bg-sky-400 text-slate-950 hover:bg-sky-300 disabled:opacity-40 cursor-pointer"
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-pattern-pagination.tsx components/vault/vanity-pattern-pagination.tsx
--- /tmp/orig_baseline/components/vault/vanity-pattern-pagination.tsx	2026-12-11 12:00:47.326129018 +0000
+++ components/vault/vanity-pattern-pagination.tsx	2026-12-11 12:18:53.830112590 +0000
@@ -27 +27 @@
-        <button type="button" disabled={currentPage <= 1} onClick={() => onPageChange(Math.max(1, currentPage - 1))} className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap">
+        <button type="button" disabled={currentPage <= 1} onClick={() => onPageChange(Math.max(1, currentPage - 1))} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2 py-0.5 rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap">
@@ -31 +31 @@
-        <button type="button" disabled={currentPage >= totalPages} onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))} className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap">
+        <button type="button" disabled={currentPage >= totalPages} onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2 py-0.5 rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap">
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-pattern-row.tsx components/vault/vanity-pattern-row.tsx
--- /tmp/orig_baseline/components/vault/vanity-pattern-row.tsx	2026-12-11 12:00:47.109864679 +0000
+++ components/vault/vanity-pattern-row.tsx	2026-12-11 12:15:49.567917930 +0000
@@ -90,2 +90,2 @@
-        <div className={`flex flex-wrap items-center ${compact ? 'gap-1.5' : 'gap-2'} flex-1 min-w-[240px]`}>
-          {onToggleSelect && <input type="checkbox" disabled={disabled} checked={selected} onChange={() => onToggleSelect(resolvedRowId)} aria-label={`Select pattern ${index + 1}`} className="rounded border-slate-700 bg-slate-900 text-sky-400 cursor-pointer shrink-0" />}
+        <div className={`flex flex-wrap items-center ${compact ? 'gap-1.5' : 'gap-2'} flex-1 min-w-0 w-full sm:w-auto`}>
+          {onToggleSelect && <input type="checkbox" disabled={disabled} checked={selected} onChange={() => onToggleSelect(resolvedRowId)} aria-label={`Select pattern ${index + 1}`} className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-sky-400 cursor-pointer shrink-0" />}
@@ -93 +93 @@
-          <select disabled={disabled} value={mode} onChange={(e) => handleModeChange(e.target.value)} className={`px-2 ${padY} text-xs bg-slate-900 border border-slate-800 rounded text-slate-100`}>
+          <select disabled={disabled} value={mode} onChange={(e) => handleModeChange(e.target.value)} className={`max-w-full min-h-[44px] sm:min-h-0 px-2 ${padY} text-xs bg-slate-900 border border-slate-800 rounded text-slate-100`}>
@@ -96,5 +96,5 @@
-          {(mode === 'prefix' || mode === 'both' || mode === 'contains') && <input type="text" disabled={disabled} value={pattern.prefix} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, prefix: normalizeHex(e.target.value) }))} onKeyDown={(e) => { if (e.key === 'Enter') onStartCurrent() }} aria-invalid={!pCheck.valid} placeholder={mode === 'contains' ? 'Substring (0-9, a-f)' : 'Prefix (0-9, a-f)'} className={`${compact ? 'w-28 sm:w-36' : 'w-36 sm:w-44'} px-2 ${padY} text-xs font-mono bg-slate-900 border rounded text-slate-100 ${!pCheck.valid ? 'border-rose-500' : 'border-slate-800'}`} />}
-          {(mode === 'suffix' || mode === 'both') && <input type="text" disabled={disabled} value={pattern.suffix} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, suffix: normalizeHex(e.target.value) }))} onKeyDown={(e) => { if (e.key === 'Enter') onStartCurrent() }} aria-invalid={!sCheck.valid} placeholder="Suffix (0-9, a-f)" className={`${compact ? 'w-28 sm:w-36' : 'w-36 sm:w-44'} px-2 ${padY} text-xs font-mono bg-slate-900 border rounded text-slate-100 ${!sCheck.valid ? 'border-rose-500' : 'border-slate-800'}`} />}
-          {isRepeat && <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-300"><NumberStepperInput ariaLabel="Repeat run length" min={3} max={8} step={1} disabled={disabled} value={pattern.length ?? 4} onChange={(val) => onChangePattern(index, clearAuto({ ...pattern, length: val }))} compact className="w-20" /><input type="text" maxLength={1} disabled={disabled} aria-label="Repeated hex character" value={pattern.freeChars ? '' : pattern.prefix.slice(0, 1)} onChange={(e) => { const nextCh = normalizeHex(e.target.value).slice(0, 1); onChangePattern(index, clearAuto({ ...pattern, prefix: nextCh, freeChars: nextCh.length === 0 })) }} placeholder="Any" className="w-12 px-2 py-1 text-xs font-mono text-center bg-slate-900 border border-slate-800 rounded text-slate-100" /></div>}
-          {isMirrorOrSame && !pattern.freeChars && <input type="text" disabled={disabled} value={pattern.prefix} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, prefix: normalizeHex(e.target.value).slice(0, 8) }))} placeholder="Fixed prefix" className={`w-32 px-2 ${padY} text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100`} />}
-          {mode === 'palindrome-anywhere' && <div className="flex items-center gap-1.5 text-xs text-slate-300"><NumberStepperInput ariaLabel="Palindrome odd length" min={3} max={39} step={2} disabled={disabled} value={pattern.length ?? 7} onChange={(val) => onChangePattern(index, clearAuto({ ...pattern, length: val, prefix: String(val) }))} compact className="w-20" /><select disabled={disabled} value={pattern.palindromeLengthMode ?? 'min'} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, palindromeLengthMode: e.target.value === 'exact' ? 'exact' : 'min' }))} className="px-2 py-1 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100"><option value="min">≥ L</option><option value="exact">= L</option></select></div>}
+          {(mode === 'prefix' || mode === 'both' || mode === 'contains') && <input type="text" disabled={disabled} value={pattern.prefix} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, prefix: normalizeHex(e.target.value) }))} onKeyDown={(e) => { if (e.key === 'Enter') onStartCurrent() }} aria-invalid={!pCheck.valid} placeholder={mode === 'contains' ? 'Substring (0-9, a-f)' : 'Prefix (0-9, a-f)'} className={`${compact ? 'w-full sm:w-36' : 'w-full sm:w-44'} min-w-0 min-h-[44px] sm:min-h-0 px-2 ${padY} text-xs font-mono bg-slate-900 border rounded text-slate-100 ${!pCheck.valid ? 'border-rose-500' : 'border-slate-800'}`} />}
+          {(mode === 'suffix' || mode === 'both') && <input type="text" disabled={disabled} value={pattern.suffix} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, suffix: normalizeHex(e.target.value) }))} onKeyDown={(e) => { if (e.key === 'Enter') onStartCurrent() }} aria-invalid={!sCheck.valid} placeholder="Suffix (0-9, a-f)" className={`${compact ? 'w-full sm:w-36' : 'w-full sm:w-44'} min-w-0 min-h-[44px] sm:min-h-0 px-2 ${padY} text-xs font-mono bg-slate-900 border rounded text-slate-100 ${!sCheck.valid ? 'border-rose-500' : 'border-slate-800'}`} />}
+          {isRepeat && <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-300"><NumberStepperInput ariaLabel="Repeat run length" min={3} max={8} step={1} disabled={disabled} value={pattern.length ?? 4} onChange={(val) => onChangePattern(index, clearAuto({ ...pattern, length: val }))} compact className="w-24 sm:w-20" /><input type="text" maxLength={1} disabled={disabled} aria-label="Repeated hex character" value={pattern.freeChars ? '' : pattern.prefix.slice(0, 1)} onChange={(e) => { const nextCh = normalizeHex(e.target.value).slice(0, 1); onChangePattern(index, clearAuto({ ...pattern, prefix: nextCh, freeChars: nextCh.length === 0 })) }} placeholder="Any" className="w-12 min-h-[44px] sm:min-h-0 px-2 py-1 text-xs font-mono text-center bg-slate-900 border border-slate-800 rounded text-slate-100" /></div>}
+          {isMirrorOrSame && !pattern.freeChars && <input type="text" disabled={disabled} value={pattern.prefix} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, prefix: normalizeHex(e.target.value).slice(0, 8) }))} placeholder="Fixed prefix" className={`w-full sm:w-32 min-w-0 min-h-[44px] sm:min-h-0 px-2 ${padY} text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100`} />}
+          {mode === 'palindrome-anywhere' && <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-300"><NumberStepperInput ariaLabel="Palindrome odd length" min={3} max={39} step={2} disabled={disabled} value={pattern.length ?? 7} onChange={(val) => onChangePattern(index, clearAuto({ ...pattern, length: val, prefix: String(val) }))} compact className="w-24 sm:w-20" /><select disabled={disabled} value={pattern.palindromeLengthMode ?? 'min'} onChange={(e) => onChangePattern(index, clearAuto({ ...pattern, palindromeLengthMode: e.target.value === 'exact' ? 'exact' : 'min' }))} className="min-h-[44px] sm:min-h-0 px-2 py-1 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100"><option value="min">≥ L</option><option value="exact">= L</option></select></div>}
@@ -104 +104 @@
-            <select aria-label={`Target group for pattern ${index + 1}`} disabled={disabled} value={pattern.targetGroupId ?? ''} onChange={(e) => onAssignTargetGroup(index, e.target.value)} className={`px-2 py-1 text-[11px] bg-slate-900 border rounded max-w-[140px] truncate ${pattern.targetGroupId ? 'border-sky-500/50 text-sky-200' : 'border-slate-800 text-slate-300'}`}>
+            <select aria-label={`Target group for pattern ${index + 1}`} disabled={disabled} value={pattern.targetGroupId ?? ''} onChange={(e) => onAssignTargetGroup(index, e.target.value)} className={`max-w-full sm:max-w-[140px] min-h-[44px] sm:min-h-0 px-2 py-1 text-[11px] bg-slate-900 border rounded truncate ${pattern.targetGroupId ? 'border-sky-500/50 text-sky-200' : 'border-slate-800 text-slate-300'}`}>
@@ -126,2 +126,2 @@
-          <button type="button" disabled={disabled} onClick={() => onChangePattern(index, rowDisabled ? { ...pattern, disabled: undefined } : { ...pattern, disabled: true })} className={`p-1 cursor-pointer disabled:opacity-30 ${rowDisabled ? 'text-amber-400 hover:text-emerald-300' : 'text-slate-400 hover:text-amber-300'}`} aria-label={rowDisabled ? `Enable pattern ${index + 1}` : `Disable pattern ${index + 1}`} title={rowDisabled ? 'Enable pattern row' : 'Disable pattern row'}>{rowDisabled ? <PowerOff className="w-3.5 h-3.5" /> : <Power className="w-3.5 h-3.5" />}</button>
-          <button type="button" disabled={disabled || !canRemove} onClick={() => onRemovePattern(index)} className="p-1 text-slate-400 hover:text-rose-400 disabled:opacity-30 cursor-pointer" aria-label={`Remove pattern ${index + 1}`}><Trash2 className="w-3.5 h-3.5" /></button>
+          <button type="button" disabled={disabled} onClick={() => onChangePattern(index, rowDisabled ? { ...pattern, disabled: undefined } : { ...pattern, disabled: true })} className={`min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 cursor-pointer disabled:opacity-30 ${rowDisabled ? 'text-amber-400 hover:text-emerald-300' : 'text-slate-400 hover:text-amber-300'}`} aria-label={rowDisabled ? `Enable pattern ${index + 1}` : `Disable pattern ${index + 1}`} title={rowDisabled ? 'Enable pattern row' : 'Disable pattern row'}>{rowDisabled ? <PowerOff className="w-3.5 h-3.5" /> : <Power className="w-3.5 h-3.5" />}</button>
+          <button type="button" disabled={disabled || !canRemove} onClick={() => onRemovePattern(index)} className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 text-slate-400 hover:text-rose-400 disabled:opacity-30 cursor-pointer" aria-label={`Remove pattern ${index + 1}`}><Trash2 className="w-3.5 h-3.5" /></button>
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-pattern-toolbar.tsx components/vault/vanity-pattern-toolbar.tsx
--- /tmp/orig_baseline/components/vault/vanity-pattern-toolbar.tsx	2026-12-11 12:00:47.637641310 +0000
+++ components/vault/vanity-pattern-toolbar.tsx	2026-12-11 12:15:55.822307293 +0000
@@ -46 +46 @@
-        <div className="relative flex-1 min-w-[170px] sm:max-w-xs">
+        <div className="relative w-full min-w-0 sm:flex-1 sm:min-w-[170px] sm:max-w-xs">
@@ -52 +52 @@
-            className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100 placeholder:text-slate-500"
+            className="w-full min-h-[44px] sm:min-h-0 pl-8 pr-8 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100 placeholder:text-slate-500"
@@ -55 +55 @@
-            <button type="button" onClick={() => onChangeFilter({ ...filter, search: '' })} aria-label="Clear pattern search" className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-100 cursor-pointer">
+            <button type="button" onClick={() => onChangeFilter({ ...filter, search: '' })} aria-label="Clear pattern search" className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-slate-400 hover:text-slate-100 cursor-pointer">
@@ -61 +61 @@
-        <select aria-label="Filter by mode" disabled={disabled} value={filter.mode} onChange={(e) => { if (isPatternModeFilter(e.target.value)) onChangeFilter({ ...filter, mode: e.target.value }) }} className="px-2 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-200 max-w-[155px]">
+        <select aria-label="Filter by mode" disabled={disabled} value={filter.mode} onChange={(e) => { if (isPatternModeFilter(e.target.value)) onChangeFilter({ ...filter, mode: e.target.value }) }} className="min-h-[44px] sm:min-h-0 px-2 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-200 max-w-full sm:max-w-[155px]">
@@ -66 +66 @@
-        <select aria-label="Filter by target group" disabled={disabled} value={filter.group} onChange={(e) => onChangeFilter({ ...filter, group: e.target.value })} className="px-2 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-200 max-w-[155px]">
+        <select aria-label="Filter by target group" disabled={disabled} value={filter.group} onChange={(e) => onChangeFilter({ ...filter, group: e.target.value })} className="min-h-[44px] sm:min-h-0 px-2 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-200 max-w-full sm:max-w-[155px]">
@@ -74 +74 @@
-        <button type="button" aria-pressed={Boolean(filter.onlyHasResults)} disabled={disabled} onClick={() => onChangeFilter({ ...filter, onlyHasResults: !filter.onlyHasResults })} className={`px-2 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${resultsBtnClass}`}>
+        <button type="button" aria-pressed={Boolean(filter.onlyHasResults)} disabled={disabled} onClick={() => onChangeFilter({ ...filter, onlyHasResults: !filter.onlyHasResults })} className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${resultsBtnClass}`}>
@@ -77 +77 @@
-        <button type="button" aria-pressed={filter.onlyInvalid} disabled={disabled} onClick={() => onChangeFilter({ ...filter, onlyInvalid: !filter.onlyInvalid })} className={`px-2 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${invalidBtnClass}`}>
+        <button type="button" aria-pressed={filter.onlyInvalid} disabled={disabled} onClick={() => onChangeFilter({ ...filter, onlyInvalid: !filter.onlyInvalid })} className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${invalidBtnClass}`}>
@@ -80 +80 @@
-        <button type="button" aria-pressed={filter.onlyEmpty} disabled={disabled} onClick={() => onChangeFilter({ ...filter, onlyEmpty: !filter.onlyEmpty })} className={`px-2 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${emptyBtnClass}`}>
+        <button type="button" aria-pressed={filter.onlyEmpty} disabled={disabled} onClick={() => onChangeFilter({ ...filter, onlyEmpty: !filter.onlyEmpty })} className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${emptyBtnClass}`}>
@@ -83 +83 @@
-        <div role="group" aria-label="Pattern view mode" className="inline-flex rounded border border-slate-800 bg-slate-900 p-0.5 gap-0.5 text-[11px]">
+        <div role="group" aria-label="Pattern view mode" className="inline-flex flex-wrap max-w-full rounded border border-slate-800 bg-slate-900 p-0.5 gap-0.5 text-[11px]">
@@ -92 +92 @@
-              className={`px-1.5 py-0.5 rounded font-mono capitalize cursor-pointer ${viewOverride === opt ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}
+              className={`min-h-[44px] sm:min-h-0 px-2 sm:px-1.5 py-0.5 rounded font-mono capitalize cursor-pointer ${viewOverride === opt ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}
@@ -98 +98 @@
-        <button type="button" aria-pressed={compactRows} disabled={disabled} onClick={onToggleCompactRows} title="Toggle compact single-line row layout" className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${compactBtnClass}`}>
+        <button type="button" aria-pressed={compactRows} disabled={disabled} onClick={onToggleCompactRows} title="Toggle compact single-line row layout" className={`inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${compactBtnClass}`}>
@@ -102 +102 @@
-          <button type="button" disabled={disabled} onClick={() => onChangeFilter(DEFAULT_PATTERN_FILTER_STATE)} className="px-2 py-1 text-[11px] text-sky-300 hover:text-sky-200 whitespace-nowrap shrink-0 cursor-pointer">
+          <button type="button" disabled={disabled} onClick={() => onChangeFilter(DEFAULT_PATTERN_FILTER_STATE)} className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] text-sky-300 hover:text-sky-200 whitespace-nowrap shrink-0 cursor-pointer">
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-plan-entry-card.tsx components/vault/vanity-plan-entry-card.tsx
--- /tmp/orig_baseline/components/vault/vanity-plan-entry-card.tsx	2026-12-11 12:00:47.207497336 +0000
+++ components/vault/vanity-plan-entry-card.tsx	2026-12-11 12:18:44.527749255 +0000
@@ -46 +46 @@
-          className="flex flex-wrap items-center gap-2 text-left min-w-0 flex-1 cursor-pointer group"
+          className="flex flex-wrap items-center gap-2 min-h-[44px] sm:min-h-0 text-left min-w-0 flex-1 cursor-pointer group"
@@ -77 +77 @@
-              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-sky-500/40 bg-sky-950/40 text-sky-200 hover:bg-sky-900/50 cursor-pointer whitespace-nowrap"
+              className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 rounded border border-sky-500/40 bg-sky-950/40 text-sky-200 hover:bg-sky-900/50 cursor-pointer whitespace-nowrap"
@@ -91 +91 @@
-              <button type="button" onClick={() => onEditInPlan(summary.sourceAddress)} className="text-sky-300 hover:text-sky-200 underline cursor-pointer">
+              <button type="button" onClick={() => onEditInPlan(summary.sourceAddress)} className="inline-flex items-center min-h-[44px] sm:min-h-0 text-sky-300 hover:text-sky-200 underline cursor-pointer">
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-plan-managed-section.tsx components/vault/vanity-plan-managed-section.tsx
--- /tmp/orig_baseline/components/vault/vanity-plan-managed-section.tsx	2026-12-11 12:00:47.884713168 +0000
+++ components/vault/vanity-plan-managed-section.tsx	2026-12-11 12:18:40.807875278 +0000
@@ -53 +53 @@
-        <button type="button" aria-expanded={!isCollapsed} onClick={() => setIsCollapsed((c) => !c)} className="inline-flex flex-wrap items-center gap-2 text-xs text-left cursor-pointer group">
+        <button type="button" aria-expanded={!isCollapsed} onClick={() => setIsCollapsed((c) => !c)} className="inline-flex flex-wrap items-center gap-2 min-h-[44px] sm:min-h-0 text-xs text-left cursor-pointer group">
@@ -65 +65 @@
-            <button type="button" onClick={() => onEditInPlan()} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-sky-500/40 bg-sky-950/40 text-sky-200 hover:bg-sky-900/50 font-medium cursor-pointer whitespace-nowrap">
+            <button type="button" onClick={() => onEditInPlan()} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded border border-sky-500/40 bg-sky-950/40 text-sky-200 hover:bg-sky-900/50 font-medium cursor-pointer whitespace-nowrap">
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-plan-readonly-row.tsx components/vault/vanity-plan-readonly-row.tsx
--- /tmp/orig_baseline/components/vault/vanity-plan-readonly-row.tsx	2026-12-11 12:00:47.735808092 +0000
+++ components/vault/vanity-plan-readonly-row.tsx	2026-12-11 12:18:47.679284548 +0000
@@ -62 +62 @@
-        <code className="font-mono text-xs text-slate-100 truncate max-w-[200px]" title={formatRulePreview(pattern)}>
+        <code className="font-mono text-xs text-slate-100 truncate max-w-full sm:max-w-[200px]" title={formatRulePreview(pattern)}>
@@ -89 +89 @@
-            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-sky-500/40 bg-sky-950/40 text-sky-200 hover:bg-sky-900/50 cursor-pointer whitespace-nowrap"
+            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 rounded border border-sky-500/40 bg-sky-950/40 text-sky-200 hover:bg-sky-900/50 cursor-pointer whitespace-nowrap"
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-result-card.tsx components/vault/vanity-result-card.tsx
--- /tmp/orig_baseline/components/vault/vanity-result-card.tsx	2026-12-11 12:00:47.139005370 +0000
+++ components/vault/vanity-result-card.tsx	2026-12-11 12:19:26.365787772 +0000
@@ -85 +85 @@
-                className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-mono text-slate-300 hover:text-white bg-slate-950 border border-slate-800 rounded cursor-pointer"
+                className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-1.5 py-0.5 text-[11px] font-mono text-slate-300 hover:text-white bg-slate-950 border border-slate-800 rounded cursor-pointer"
@@ -95 +95 @@
-                  {onRetrySave && <button type="button" onClick={() => onRetrySave(item)} className="px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded bg-amber-500/20 text-amber-200 border border-amber-500/50 cursor-pointer">Retry</button>}
+                  {onRetrySave && <button type="button" onClick={() => onRetrySave(item)} className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded bg-amber-500/20 text-amber-200 border border-amber-500/50 cursor-pointer">Retry</button>}
@@ -148,2 +148,2 @@
-        <div className="flex items-center gap-2 shrink-0">
-          <select aria-label={`Select chain for ${item.address}`} value={rowChain} onChange={(e) => setRowChain(e.target.value)} className="h-8 rounded border border-slate-800 bg-slate-950 px-2 text-xs font-mono text-slate-200 focus:border-sky-500 focus:outline-none cursor-pointer">
+        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
+          <select aria-label={`Select chain for ${item.address}`} value={rowChain} onChange={(e) => setRowChain(e.target.value)} className="min-h-[44px] sm:min-h-0 sm:h-8 rounded border border-slate-800 bg-slate-950 px-2 text-xs font-mono text-slate-200 focus:border-sky-500 focus:outline-none cursor-pointer">
@@ -152 +152 @@
-          <button type="button" disabled={checkDisabled} aria-busy={isChecking} onClick={() => onCheckRow(item, rowChain)} className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 disabled:cursor-not-allowed rounded-md cursor-pointer shrink-0 transition-colors">
+          <button type="button" disabled={checkDisabled} aria-busy={isChecking} onClick={() => onCheckRow(item, rowChain)} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 sm:h-8 px-3 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 disabled:cursor-not-allowed rounded-md cursor-pointer shrink-0 transition-colors">
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-results-toolbar.tsx components/vault/vanity-results-toolbar.tsx
--- /tmp/orig_baseline/components/vault/vanity-results-toolbar.tsx	2026-12-11 12:00:47.063655563 +0000
+++ components/vault/vanity-results-toolbar.tsx	2026-12-11 12:17:18.725401835 +0000
@@ -102 +102 @@
-            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer whitespace-nowrap"
+            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer whitespace-nowrap"
@@ -108 +108 @@
-            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-200 bg-slate-900 border border-sky-500/40 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap"
+            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-medium text-sky-200 bg-slate-900 border border-sky-500/40 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap"
@@ -117 +117 @@
-        <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto">
+        <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto min-w-0">
@@ -121 +121 @@
-            className="w-28 sm:w-24 min-h-[38px] sm:min-h-0 px-2 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
+            className="w-full sm:w-28 min-h-[44px] sm:min-h-0 px-2 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
@@ -123 +123 @@
-          <select aria-label="Default balance check chain" value={chain} onChange={(e) => onChainChange(e.target.value)} className="min-h-[38px] sm:min-h-0 px-2 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100">
+          <select aria-label="Default balance check chain" value={chain} onChange={(e) => onChainChange(e.target.value)} className="max-w-full min-h-[44px] sm:min-h-0 px-2 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100">
@@ -126 +126 @@
-          <select value={typeFilter} onChange={(e) => onTypeFilterChange(parseAddressTypeFilter(e.target.value))} aria-label="Filter vanity matches by address type" className="min-h-[38px] sm:min-h-0 px-2 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100">
+          <select value={typeFilter} onChange={(e) => onTypeFilterChange(parseAddressTypeFilter(e.target.value))} aria-label="Filter vanity matches by address type" className="max-w-full min-h-[44px] sm:min-h-0 px-2 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100">
@@ -134 +134 @@
-            <select value={sourceFilter} onChange={(e) => onSourceFilterChange(e.target.value)} aria-label="Filter matches by source address" className="min-h-[38px] sm:min-h-0 px-2 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100">
+            <select value={sourceFilter} onChange={(e) => onSourceFilterChange(e.target.value)} aria-label="Filter matches by source address" className="max-w-full min-h-[44px] sm:min-h-0 px-2 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100">
@@ -140 +140 @@
-            <select value={kindFilter} onChange={(e) => onKindFilterChange(e.target.value)} aria-label="Filter matches by pattern kind" className="min-h-[38px] sm:min-h-0 px-2 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100">
+            <select value={kindFilter} onChange={(e) => onKindFilterChange(e.target.value)} aria-label="Filter matches by pattern kind" className="max-w-full min-h-[44px] sm:min-h-0 px-2 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100">
@@ -145 +145 @@
-          <label className="inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-0 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded cursor-pointer select-none whitespace-nowrap">
+          <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded cursor-pointer select-none whitespace-nowrap">
@@ -153 +153 @@
-            <button type="button" disabled={checkSelectedDisabled} onClick={onCheckSelected} title={checkSelectedTooltip} className="inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap">
+            <button type="button" disabled={checkSelectedDisabled} onClick={onCheckSelected} title={checkSelectedTooltip} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap">
@@ -159 +159 @@
-            <button type="button" disabled={selectedCount === 0 || isBulkSaving} onClick={() => onSaveSelected(false)} title={saveVaultTooltip} className="inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-0 px-2.5 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap">
+            <button type="button" disabled={selectedCount === 0 || isBulkSaving} onClick={() => onSaveSelected(false)} title={saveVaultTooltip} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap">
@@ -164 +164 @@
-            <button type="button" disabled={selectedCount === 0 || isBulkSaving} onClick={() => onSaveSelected(true)} title={watchlistTooltip} className="inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-0 px-2.5 py-1.5 text-xs font-semibold text-sky-200 bg-sky-950/80 border border-sky-500/50 hover:bg-sky-900/70 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap">
+            <button type="button" disabled={selectedCount === 0 || isBulkSaving} onClick={() => onSaveSelected(true)} title={watchlistTooltip} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-semibold text-sky-200 bg-sky-950/80 border border-sky-500/50 hover:bg-sky-900/70 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap">
@@ -177 +177 @@
-            <div className="inline-flex items-center gap-1.5 bg-rose-950/60 border border-rose-500/60 rounded px-2 py-1">
+            <div className="inline-flex flex-wrap items-center gap-1.5 bg-rose-950/60 border border-rose-500/60 rounded px-2 py-1">
@@ -179,2 +179,2 @@
-              <button type="button" onClick={() => { setConfirmingClear(false); onClear() }} className="px-2 py-0.5 text-xs font-semibold bg-rose-500 text-slate-950 hover:bg-rose-400 rounded cursor-pointer whitespace-nowrap">Confirm</button>
-              <button type="button" onClick={() => setConfirmingClear(false)} className="px-2 py-0.5 text-xs font-medium bg-slate-900 text-slate-300 hover:text-white border border-slate-700 rounded cursor-pointer whitespace-nowrap">Cancel</button>
+              <button type="button" onClick={() => { setConfirmingClear(false); onClear() }} className="min-h-[44px] sm:min-h-0 px-2.5 py-0.5 text-xs font-semibold bg-rose-500 text-slate-950 hover:bg-rose-400 rounded cursor-pointer whitespace-nowrap">Confirm</button>
+              <button type="button" onClick={() => setConfirmingClear(false)} className="min-h-[44px] sm:min-h-0 px-2.5 py-0.5 text-xs font-medium bg-slate-900 text-slate-300 hover:text-white border border-slate-700 rounded cursor-pointer whitespace-nowrap">Cancel</button>
@@ -183 +183 @@
-            <button type="button" disabled={totalCount === 0} onClick={() => setConfirmingClear(true)} title={totalCount === 0 ? 'Disabled: No discovered matches to clear' : 'Clear all discovered matches (asks for confirmation)'} className="inline-flex items-center gap-1 min-h-[38px] sm:min-h-0 px-2.5 py-1.5 text-xs font-medium text-rose-300 bg-slate-900 border border-slate-800 hover:bg-rose-950/40 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap">
+            <button type="button" disabled={totalCount === 0} onClick={() => setConfirmingClear(true)} title={totalCount === 0 ? 'Disabled: No discovered matches to clear' : 'Clear all discovered matches (asks for confirmation)'} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-medium text-rose-300 bg-slate-900 border border-slate-800 hover:bg-rose-950/40 disabled:opacity-40 disabled:cursor-not-allowed rounded cursor-pointer whitespace-nowrap">
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-safeguards-bar.tsx components/vault/vanity-safeguards-bar.tsx
--- /tmp/orig_baseline/components/vault/vanity-safeguards-bar.tsx	2026-12-11 12:00:46.984336270 +0000
+++ components/vault/vanity-safeguards-bar.tsx	2026-12-11 12:11:42.675000095 +0000
@@ -89 +89 @@
-        <div className="flex flex-wrap items-center gap-2">
+        <div className="flex flex-wrap items-center gap-2 max-w-full">
@@ -91 +91 @@
-            <button type="button" onClick={onStop} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg cursor-pointer"><Square className="w-3.5 h-3.5 fill-current" /><span>Stop Search</span></button>
+            <button type="button" onClick={onStop} className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg cursor-pointer"><Square className="w-3.5 h-3.5 fill-current" /><span>Stop Search</span></button>
@@ -93 +93 @@
-            <button type="button" disabled={startDisabled} onClick={onStart} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-lg cursor-pointer"><Play className="w-3.5 h-3.5 fill-current" /><span>Start Search</span></button>
+            <button type="button" disabled={startDisabled} onClick={onStart} className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-lg cursor-pointer"><Play className="w-3.5 h-3.5 fill-current" /><span>Start Search</span></button>
@@ -96 +96 @@
-            <button type="button" disabled={startDisabled} onClick={onApplyChanges} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 rounded-lg cursor-pointer"><RefreshCw className="w-3.5 h-3.5" /><span>Apply changes</span></button>
+            <button type="button" disabled={startDisabled} onClick={onApplyChanges} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-2 text-xs font-semibold text-emerald-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 rounded-lg cursor-pointer"><RefreshCw className="w-3.5 h-3.5" /><span>Apply changes</span></button>
@@ -99 +99 @@
-            <button type="button" onClick={onNewRun} title="Clear patterns, Address plan, counters, logs & on-screen results for a fresh run (keeps saved Vault wallets & presets)" className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-200 bg-amber-950/40 hover:bg-amber-900/50 border border-amber-500/50 rounded-lg cursor-pointer"><RotateCcw className="w-3.5 h-3.5" /><span>New Run (Clear All)</span></button>
+            <button type="button" onClick={onNewRun} title="Clear patterns, Address plan, counters, logs & on-screen results for a fresh run (keeps saved Vault wallets & presets)" className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-2 text-xs font-semibold text-amber-200 bg-amber-950/40 hover:bg-amber-900/50 border border-amber-500/50 rounded-lg cursor-pointer"><RotateCcw className="w-3.5 h-3.5" /><span>New Run (Clear All)</span></button>
@@ -101 +101 @@
-          <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-emerald-700/50 bg-emerald-950/30 text-xs text-emerald-300 cursor-pointer select-none">
+          <label className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 px-3 py-2 rounded-lg border border-emerald-700/50 bg-emerald-950/30 text-xs text-emerald-300 cursor-pointer select-none">
@@ -106,3 +106,3 @@
-        <div ref={popRef} className="relative">
-          <button type="button" onClick={() => setLimitsOpen((o) => !o)} aria-expanded={limitsOpen} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded-lg hover:bg-slate-800 cursor-pointer">
-            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" /><span>Limits</span><span className="font-mono text-[11px] text-slate-400">({stopSummary} · {maxRunMinutes}m · {(maxAttemptsCap / 1_000_000).toFixed(0)}M)</span>
+        <div ref={popRef} className="relative max-w-full">
+          <button type="button" onClick={() => setLimitsOpen((o) => !o)} aria-expanded={limitsOpen} className="inline-flex flex-wrap items-center gap-1.5 min-h-[44px] sm:min-h-0 max-w-full px-3 py-2 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded-lg hover:bg-slate-800 cursor-pointer">
+            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400 shrink-0" /><span>Limits</span><span className="font-mono text-[11px] text-slate-400 truncate">({stopSummary} · {maxRunMinutes}m · {(maxAttemptsCap / 1_000_000).toFixed(0)}M)</span>
@@ -111 +111 @@
-            <div className="absolute right-0 bottom-full mb-2 w-80 z-50 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3.5 space-y-3 text-xs">
+            <div className="max-sm:fixed max-sm:inset-x-3 max-sm:bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] max-sm:max-h-[75vh] max-sm:overflow-y-auto sm:absolute sm:right-0 sm:bottom-full sm:mb-2 sm:w-80 max-w-[calc(100vw-1.5rem)] z-50 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3.5 space-y-3 text-xs">
@@ -115 +115 @@
-                <select value={stopMode} onChange={(e) => onChangeStopMode(parseStopModeValue(e.target.value))} className="w-full px-2 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100">
+                <select value={stopMode} onChange={(e) => onChangeStopMode(parseStopModeValue(e.target.value))} className="w-full min-h-[44px] sm:min-h-0 px-2 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100">
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-search-header.tsx components/vault/vanity-search-header.tsx
--- /tmp/orig_baseline/components/vault/vanity-search-header.tsx	2026-12-11 12:00:47.417244961 +0000
+++ components/vault/vanity-search-header.tsx	2026-12-11 12:11:34.442384540 +0000
@@ -70,4 +70,4 @@
-      <div className="flex flex-wrap items-center gap-3">
-        <div className="inline-flex rounded-md border border-slate-800 bg-slate-950 p-0.5 gap-0.5">
-          <button type="button" onClick={() => onChangeChainMode('evm')} className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${chainMode === 'evm' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300'}`}><Sparkles className="w-3.5 h-3.5 inline mr-1" />EVM Hex (0x)</button>
-          <button type="button" onClick={() => onChangeChainMode('base58')} className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${chainMode === 'base58' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300'}`}><Coins className="w-3.5 h-3.5 inline mr-1" />BTC / SOL / TRX / SUI / APT</button>
+      <div className="flex flex-wrap items-center gap-2.5 min-w-0 max-w-full">
+        <div className="inline-flex flex-wrap max-w-full rounded-md border border-slate-800 bg-slate-950 p-0.5 gap-0.5">
+          <button type="button" onClick={() => onChangeChainMode('evm')} className={`min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${chainMode === 'evm' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300'}`}><Sparkles className="w-3.5 h-3.5 inline mr-1" />EVM Hex (0x)</button>
+          <button type="button" onClick={() => onChangeChainMode('base58')} className={`min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${chainMode === 'base58' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300'}`}><Coins className="w-3.5 h-3.5 inline mr-1" />BTC / SOL / TRX / SUI / APT</button>
@@ -76 +76 @@
-        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300 font-mono">
+        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300 font-mono max-w-full">
@@ -78,2 +78,2 @@
-          <input type="range" aria-label="Global worker count slider" min={MIN_VANITY_WORKERS} max={MAX_VANITY_WORKERS} step={1} value={workerCount} onChange={(e) => onChangeWorkerCount(Number(e.target.value))} className="w-24 accent-sky-400 cursor-pointer" />
-          <div role="group" aria-label="Worker presets" className="inline-flex rounded border border-slate-800 bg-slate-950 p-0.5 gap-0.5">
+          <input type="range" aria-label="Global worker count slider" min={MIN_VANITY_WORKERS} max={MAX_VANITY_WORKERS} step={1} value={workerCount} onChange={(e) => onChangeWorkerCount(Number(e.target.value))} className="w-24 max-w-full accent-sky-400 cursor-pointer" />
+          <div role="group" aria-label="Worker presets" className="inline-flex flex-wrap max-w-full rounded border border-slate-800 bg-slate-950 p-0.5 gap-0.5">
@@ -81 +81 @@
-              <button key={p.label} type="button" onClick={() => onChangeWorkerCount(p.count)} className={`px-2 py-0.5 text-[11px] font-sans rounded cursor-pointer transition-colors ${workerCount === p.count ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}>{p.label}</button>
+              <button key={p.label} type="button" onClick={() => onChangeWorkerCount(p.count)} className={`min-h-[44px] sm:min-h-0 px-2.5 py-0.5 text-[11px] font-sans rounded cursor-pointer transition-colors ${workerCount === p.count ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}>{p.label}</button>
@@ -87,7 +87,7 @@
-      <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
-        <div ref={storageRef} className="relative">
-          <button type="button" onClick={() => setStorageOpen((o) => !o)} aria-expanded={storageOpen} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border cursor-pointer ${saveToSheet ? 'border-emerald-700/60 bg-emerald-950/30 text-emerald-300' : 'border-slate-700 bg-slate-950 text-slate-300'}`}>
-            {saveToSheet ? <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" /> : <Database className="w-3.5 h-3.5 text-sky-400" />}
-            <span>{saveToSheet ? 'Sheet' : 'MongoDB'}</span>
-            <span className="text-slate-500">·</span>
-            <span className={sheetFailed > 0 ? 'text-rose-300 font-semibold' : inFlight ? 'text-amber-300' : 'text-slate-300'}>{queueLabel}</span>
+      <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums max-w-full">
+        <div ref={storageRef} className="relative max-w-full">
+          <button type="button" onClick={() => setStorageOpen((o) => !o)} aria-expanded={storageOpen} className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 max-w-full px-2.5 py-1 rounded border cursor-pointer ${saveToSheet ? 'border-emerald-700/60 bg-emerald-950/30 text-emerald-300' : 'border-slate-700 bg-slate-950 text-slate-300'}`}>
+            {saveToSheet ? <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <Database className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
+            <span className="shrink-0">{saveToSheet ? 'Sheet' : 'MongoDB'}</span>
+            <span className="text-slate-500 shrink-0">·</span>
+            <span className={`truncate ${sheetFailed > 0 ? 'text-rose-300 font-semibold' : inFlight ? 'text-amber-300' : 'text-slate-300'}`}>{queueLabel}</span>
@@ -96,2 +96,2 @@
-            <div className="absolute right-0 mt-1.5 w-80 z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3 space-y-2.5 text-xs">
-              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
+            <div className="max-sm:fixed max-sm:inset-x-3 max-sm:bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] max-sm:max-h-[75vh] max-sm:overflow-y-auto sm:absolute sm:right-0 sm:mt-1.5 sm:w-80 max-w-[calc(100vw-1.5rem)] z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3 space-y-2.5 text-xs">
+              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
@@ -99 +99 @@
-                <button type="button" onClick={onSyncMongo} className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-700 bg-slate-950 text-slate-200 hover:text-white cursor-pointer">
+                <button type="button" onClick={onSyncMongo} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded border border-slate-700 bg-slate-950 text-slate-200 hover:text-white cursor-pointer shrink-0">
@@ -105 +105 @@
-              <div className="text-[11px] text-slate-400 flex items-center justify-between pt-1 border-t border-slate-800">
+              <div className="text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-1 pt-1 border-t border-slate-800">
@@ -113,2 +113,2 @@
-        <button type="button" disabled={base58Running} title={base58Running ? 'Stop active Base58 search first' : 'Stop active search and clear patterns, Address plan, counters, logs & on-screen results (keeps saved Vault wallets & presets)'} onClick={onResetNewPattern} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-amber-500/50 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50 font-sans font-medium disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer">
-          <RotateCcw className="w-3.5 h-3.5" /><span>New Run (Clear)</span>
+        <button type="button" disabled={base58Running} title={base58Running ? 'Stop active Base58 search first' : 'Stop active search and clear patterns, Address plan, counters, logs & on-screen results (keeps saved Vault wallets & presets)'} onClick={onResetNewPattern} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded border border-amber-500/50 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50 font-sans font-medium disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer">
+          <RotateCcw className="w-3.5 h-3.5 shrink-0" /><span>New Run (Clear)</span>
@@ -123 +123 @@
-          <button type="button" onClick={() => setGearOpen((o) => !o)} aria-label="Vanity settings menu" aria-expanded={gearOpen} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-800 bg-slate-950 text-slate-300 hover:text-white cursor-pointer">
+          <button type="button" onClick={() => setGearOpen((o) => !o)} aria-label="Vanity settings menu" aria-expanded={gearOpen} className="inline-flex items-center justify-center gap-1 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-2.5 py-1 rounded border border-slate-800 bg-slate-950 text-slate-300 hover:text-white cursor-pointer">
@@ -127 +127 @@
-            <div className="absolute right-0 mt-1.5 w-72 z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3 space-y-2.5 text-xs font-sans">
+            <div className="max-sm:fixed max-sm:inset-x-3 max-sm:bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] max-sm:max-h-[75vh] max-sm:overflow-y-auto sm:absolute sm:right-0 sm:mt-1.5 sm:w-72 max-w-[calc(100vw-1.5rem)] z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3 space-y-2.5 text-xs font-sans">
@@ -130 +130 @@
-              <div className="pt-1 border-t border-slate-800 flex items-center justify-between">
+              <div className="pt-1 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
@@ -132 +132 @@
-                <button type="button" disabled={status === 'running' || isBenchmarking} onClick={onRunBenchmark} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded bg-slate-950 border border-slate-700 text-sky-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"><Gauge className="w-3 h-3" /><span>{isBenchmarking ? 'Benchmarking…' : '3s Benchmark'}</span></button>
+                <button type="button" disabled={status === 'running' || isBenchmarking} onClick={onRunBenchmark} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-[11px] rounded bg-slate-950 border border-slate-700 text-sky-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"><Gauge className="w-3 h-3" /><span>{isBenchmarking ? 'Benchmarking…' : '3s Benchmark'}</span></button>
@@ -134,2 +134,2 @@
-              <div className="pt-1 border-t border-slate-800 flex items-center justify-between gap-2">
-                <button type="button" onClick={() => { onResetCounters(); setGearOpen(false) }} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><RotateCcw className="w-3 h-3" /><span>Reset Counters</span></button>
+              <div className="pt-1 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
+                <button type="button" onClick={() => { onResetCounters(); setGearOpen(false) }} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-[11px] rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><RotateCcw className="w-3 h-3" /><span>Reset Counters</span></button>
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-secondary-panels.tsx components/vault/vanity-secondary-panels.tsx
--- /tmp/orig_baseline/components/vault/vanity-secondary-panels.tsx	2026-12-11 12:00:47.860128151 +0000
+++ components/vault/vanity-secondary-panels.tsx	2026-12-11 12:18:28.096210464 +0000
@@ -39 +39 @@
-      <div className="space-y-5">
+      <div className="space-y-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-4">
@@ -47 +47 @@
-      <div className="space-y-5">
+      <div className="space-y-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-4">
@@ -54 +54 @@
-    return <div className="space-y-5"><VanityBenchmarkPanel patterns={p.validation.compiledPatterns} seedScanMode={p.seedScanMode} seedWordCount={p.seedWordCount} disabled={p.isRunning} /></div>
+    return <div className="space-y-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-4"><VanityBenchmarkPanel patterns={p.validation.compiledPatterns} seedScanMode={p.seedScanMode} seedWordCount={p.seedWordCount} disabled={p.isRunning} /></div>
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-section-tabs.tsx components/vault/vanity-section-tabs.tsx
--- /tmp/orig_baseline/components/vault/vanity-section-tabs.tsx	2026-12-11 12:00:47.565399583 +0000
+++ components/vault/vanity-section-tabs.tsx	2026-12-11 12:11:53.214849063 +0000
@@ -24 +24 @@
-    `inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-2 text-xs font-semibold rounded-md cursor-pointer ${
+    `inline-flex items-center justify-center sm:justify-start gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-2 text-xs font-semibold rounded-md cursor-pointer ${
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-seed-controls.tsx components/vault/vanity-seed-controls.tsx
--- /tmp/orig_baseline/components/vault/vanity-seed-controls.tsx	2026-12-11 12:00:47.866037541 +0000
+++ components/vault/vanity-seed-controls.tsx	2026-12-11 12:14:41.740751879 +0000
@@ -55 +55 @@
-      <div className="flex flex-wrap items-center gap-2">
+      <div className="flex flex-wrap items-center gap-2 min-w-0">
@@ -57 +57 @@
-        <div role="group" aria-label="Secret generation mode" className="inline-flex rounded-md border border-slate-800 bg-slate-900 p-0.5 gap-0.5">
+        <div role="group" aria-label="Secret generation mode" className="inline-flex flex-wrap max-w-full rounded-md border border-slate-800 bg-slate-900 p-0.5 gap-0.5">
@@ -60 +60 @@
-            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${generationMode === 'raw-key' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'} disabled:opacity-40`}
+            className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${generationMode === 'raw-key' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'} disabled:opacity-40`}
@@ -66 +66 @@
-            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${generationMode === 'seed-12' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'} disabled:opacity-40`}
+            className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${generationMode === 'seed-12' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'} disabled:opacity-40`}
@@ -71 +71 @@
-        <div role="group" aria-label="Seed word count" className="inline-flex rounded-md border border-slate-800 bg-slate-900 p-0.5 gap-0.5">
+        <div role="group" aria-label="Seed word count" className="inline-flex flex-wrap max-w-full rounded-md border border-slate-800 bg-slate-900 p-0.5 gap-0.5">
@@ -79 +79 @@
-                className={`px-2 py-1 text-xs font-mono rounded transition-colors cursor-pointer ${active ? 'bg-sky-400 text-slate-950 font-semibold' : seedWordCount === wc ? 'text-slate-200 hover:text-white' : 'text-slate-400 hover:text-white'} disabled:opacity-40`}
+                className={`min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-mono rounded transition-colors cursor-pointer ${active ? 'bg-sky-400 text-slate-950 font-semibold' : seedWordCount === wc ? 'text-slate-200 hover:text-white' : 'text-slate-400 hover:text-white'} disabled:opacity-40`}
@@ -92 +92 @@
-        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
+        <div className="flex flex-wrap items-center gap-2 text-xs font-mono min-w-0">
@@ -94 +94 @@
-          <div role="group" aria-label="Seed derivation account range" className="inline-flex rounded-md border border-slate-800 bg-slate-900 p-0.5 gap-0.5">
+          <div role="group" aria-label="Seed derivation account range" className="inline-flex flex-wrap max-w-full rounded-md border border-slate-800 bg-slate-900 p-0.5 gap-0.5">
@@ -101 +101 @@
-                  className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded transition-colors cursor-pointer ${seedScanMode === opt.mode ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'} disabled:opacity-40`}
+                  className={`inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-0.5 text-xs rounded transition-colors cursor-pointer ${seedScanMode === opt.mode ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'} disabled:opacity-40`}
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-sticky-dock.tsx components/vault/vanity-sticky-dock.tsx
--- /tmp/orig_baseline/components/vault/vanity-sticky-dock.tsx	2026-12-11 12:00:47.832878615 +0000
+++ components/vault/vanity-sticky-dock.tsx	2026-12-11 12:11:05.935295035 +0000
@@ -36 +36 @@
-    <div role="region" aria-label="Search quick controls and section navigation" className="sticky bottom-2 z-30 rounded-lg border border-slate-700/90 bg-slate-950/95 backdrop-blur px-2.5 py-2 shadow-2xl">
+    <div role="region" aria-label="Search quick controls and section navigation" className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:bottom-2 z-30 rounded-lg border border-slate-700/90 bg-slate-950/95 backdrop-blur px-2.5 py-2 shadow-2xl">
@@ -40 +40 @@
-            <button type="button" onClick={onStop} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-md whitespace-nowrap shrink-0 cursor-pointer">
+            <button type="button" onClick={onStop} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-md whitespace-nowrap shrink-0 cursor-pointer">
@@ -44 +44 @@
-            <button type="button" disabled={startDisabled} onClick={onStart} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md whitespace-nowrap shrink-0 cursor-pointer">
+            <button type="button" disabled={startDisabled} onClick={onStart} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md whitespace-nowrap shrink-0 cursor-pointer">
@@ -49 +49 @@
-            <button type="button" disabled={startDisabled} onClick={onApplyChanges} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 rounded-md whitespace-nowrap shrink-0 cursor-pointer">
+            <button type="button" disabled={startDisabled} onClick={onApplyChanges} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-semibold text-emerald-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 rounded-md whitespace-nowrap shrink-0 cursor-pointer">
@@ -54 +54 @@
-            <button type="button" onClick={() => onJumpToSection('controls')} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono text-amber-200 bg-amber-950/50 border border-amber-500/50 hover:bg-amber-900/50 rounded whitespace-nowrap shrink-0 cursor-pointer">
+            <button type="button" onClick={() => onJumpToSection('controls')} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-[11px] font-mono text-amber-200 bg-amber-950/50 border border-amber-500/50 hover:bg-amber-900/50 rounded whitespace-nowrap shrink-0 cursor-pointer">
@@ -63 +63 @@
-            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono tabular-nums rounded border whitespace-nowrap shrink-0 cursor-pointer motion-reduce:transition-none transition-colors ${
+            className={`inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-[11px] font-mono tabular-nums rounded border whitespace-nowrap shrink-0 cursor-pointer motion-reduce:transition-none transition-colors ${
@@ -93 +93 @@
-                className={`px-2.5 py-1 text-[11px] font-mono tabular-nums rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
+                className={`min-h-[44px] sm:min-h-0 px-2.5 py-1 text-[11px] font-mono tabular-nums rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-target-groups-bar.tsx components/vault/vanity-target-groups-bar.tsx
--- /tmp/orig_baseline/components/vault/vanity-target-groups-bar.tsx	2026-12-11 12:00:47.228853731 +0000
+++ components/vault/vanity-target-groups-bar.tsx	2026-12-11 12:16:36.116035591 +0000
@@ -53 +53 @@
-        <button type="button" aria-expanded={!isCollapsed} onClick={() => setIsCollapsed((c) => !c)} className="flex flex-wrap items-center gap-2 text-xs text-left cursor-pointer group">
+        <button type="button" aria-expanded={!isCollapsed} onClick={() => setIsCollapsed((c) => !c)} className="flex flex-wrap items-center gap-2 min-h-[44px] sm:min-h-0 text-xs text-left cursor-pointer group">
@@ -61 +61 @@
-            <button type="button" disabled={disabled} onClick={onGroupByLabel} className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-emerald-300 bg-emerald-950/40 border border-emerald-700/50 rounded hover:bg-emerald-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
+            <button type="button" disabled={disabled} onClick={onGroupByLabel} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-xs font-medium text-emerald-300 bg-emerald-950/40 border border-emerald-700/50 rounded hover:bg-emerald-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
@@ -65 +65 @@
-          <button type="button" disabled={disabled || targetGroups.length >= MAX_TARGET_GROUPS} onClick={() => { setIsCollapsed(false); onCreateGroup() }} className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
+          <button type="button" disabled={disabled || targetGroups.length >= MAX_TARGET_GROUPS} onClick={() => { setIsCollapsed(false); onCreateGroup() }} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 border border-sky-700/50 rounded hover:bg-sky-900/40 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
@@ -85,2 +85,2 @@
-                    <input type="text" maxLength={MAX_VANITY_PATTERN_LABEL_LENGTH} disabled={disabled} aria-label={`Target label for ${group.label}`} value={group.label} onChange={(e) => onUpdateGroup(group.id, { label: e.target.value })} placeholder="Target label" className="w-32 sm:w-40 px-2 py-1 text-xs font-medium bg-slate-950 border border-slate-800 rounded text-slate-100" />
-                    <div role="group" aria-label={`Match mode for ${group.label}`} className="inline-flex rounded border border-slate-800 bg-slate-950 p-0.5 gap-0.5">
+                    <input type="text" maxLength={MAX_VANITY_PATTERN_LABEL_LENGTH} disabled={disabled} aria-label={`Target label for ${group.label}`} value={group.label} onChange={(e) => onUpdateGroup(group.id, { label: e.target.value })} placeholder="Target label" className="w-full sm:w-40 min-w-0 min-h-[44px] sm:min-h-0 px-2 py-1 text-xs font-medium bg-slate-950 border border-slate-800 rounded text-slate-100" />
+                    <div role="group" aria-label={`Match mode for ${group.label}`} className="inline-flex flex-wrap max-w-full rounded border border-slate-800 bg-slate-950 p-0.5 gap-0.5">
@@ -88 +88 @@
-                        <button key={mOpt} type="button" disabled={disabled} aria-pressed={group.mode === mOpt} onClick={() => onUpdateGroup(group.id, { mode: mOpt })} className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer disabled:opacity-40 ${group.mode === mOpt ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}>
+                        <button key={mOpt} type="button" disabled={disabled} aria-pressed={group.mode === mOpt} onClick={() => onUpdateGroup(group.id, { mode: mOpt })} className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer disabled:opacity-40 ${group.mode === mOpt ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}>
@@ -93,3 +93,3 @@
-                    {group.mode === 'min-k' && <NumberStepperInput ariaLabel={`${group.label} minimum matching rules`} min={2} max={Math.max(2, memberCount || 2)} step={1} disabled={disabled} value={Math.min(Math.max(2, group.minRules), Math.max(2, memberCount || 2))} onChange={(val) => onUpdateGroup(group.id, { minRules: val })} compact className="w-20" />}
-                    {group.mode === 'any' && <NumberStepperInput ariaLabel={`${group.label} shared goal`} min={1} max={100} step={1} disabled={disabled} value={group.targetMatches ?? 1} onChange={(val) => onUpdateGroup(group.id, { targetMatches: val })} compact className="w-20" />}
-                    <select aria-label={`Enforcement stage for ${group.label}`} disabled={disabled} value={group.enforcement} onChange={(e) => onUpdateGroup(group.id, { enforcement: e.target.value === 'save-gate' ? 'save-gate' : 'worker' })} className="px-2 py-1 text-xs bg-slate-950 border border-slate-800 rounded text-slate-200">
+                    {group.mode === 'min-k' && <NumberStepperInput ariaLabel={`${group.label} minimum matching rules`} min={2} max={Math.max(2, memberCount || 2)} step={1} disabled={disabled} value={Math.min(Math.max(2, group.minRules), Math.max(2, memberCount || 2))} onChange={(val) => onUpdateGroup(group.id, { minRules: val })} compact className="w-24 sm:w-20" />}
+                    {group.mode === 'any' && <NumberStepperInput ariaLabel={`${group.label} shared goal`} min={1} max={100} step={1} disabled={disabled} value={group.targetMatches ?? 1} onChange={(val) => onUpdateGroup(group.id, { targetMatches: val })} compact className="w-24 sm:w-20" />}
+                    <select aria-label={`Enforcement stage for ${group.label}`} disabled={disabled} value={group.enforcement} onChange={(e) => onUpdateGroup(group.id, { enforcement: e.target.value === 'save-gate' ? 'save-gate' : 'worker' })} className="min-h-[44px] sm:min-h-0 px-2 py-1 text-xs bg-slate-950 border border-slate-800 rounded text-slate-200 max-w-full">
@@ -111 +111 @@
-                    <button type="button" disabled={disabled} onClick={() => onUngroup(group.id)} className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-sans font-medium text-slate-300 bg-slate-950 border border-slate-700 rounded hover:text-rose-300 hover:border-rose-600/50 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
+                    <button type="button" disabled={disabled} onClick={() => onUngroup(group.id)} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 text-[11px] font-sans font-medium text-slate-300 bg-slate-950 border border-slate-700 rounded hover:text-rose-300 hover:border-rose-600/50 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
diff -rU 0 /tmp/orig_baseline/components/vault/vanity-word-to-hex.tsx components/vault/vanity-word-to-hex.tsx
--- /tmp/orig_baseline/components/vault/vanity-word-to-hex.tsx	2026-12-11 12:00:47.288214044 +0000
+++ components/vault/vanity-word-to-hex.tsx	2026-12-11 12:14:38.450349688 +0000
@@ -47,2 +47,2 @@
-        <div className="flex flex-wrap items-center gap-2">
-          <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer select-none">
+        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
+          <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-xs text-slate-300 cursor-pointer select-none">
@@ -63 +63 @@
-            className={`w-64 px-3 py-1.5 text-xs font-mono bg-slate-900 border rounded text-slate-100 ${
+            className={`w-full sm:w-64 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-mono bg-slate-900 border rounded text-slate-100 ${
@@ -115,2 +115,2 @@
-                <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono text-slate-300 bg-slate-950/70 p-1.5 rounded border border-slate-800/80">
-                  <div>
+                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[10px] font-mono text-slate-300 bg-slate-950/70 p-2 rounded border border-slate-800/80">
+                  <div className="min-w-0 break-words">
@@ -121 +121 @@
-                  <div>
+                  <div className="min-w-0 break-words">
@@ -126 +126 @@
-                  <div>
+                  <div className="min-w-0 break-words">
@@ -133 +133 @@
-                  <div className="inline-flex items-center gap-1">
+                  <div className="inline-flex flex-wrap max-w-full items-center gap-1">
@@ -139 +139 @@
-                        className={`px-2 py-0.5 text-[10px] font-mono uppercase rounded border cursor-pointer ${
+                        className={`min-h-[44px] sm:min-h-0 px-2.5 py-0.5 text-[10px] font-mono uppercase rounded border cursor-pointer ${
@@ -147 +147 @@
-                  <div className="inline-flex items-center gap-1.5">
+                  <div className="inline-flex flex-wrap max-w-full items-center gap-1.5">
@@ -152 +152 @@
-                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-emerald-300 bg-slate-950 border border-emerald-600/50 hover:bg-emerald-950/50 disabled:opacity-40 rounded cursor-pointer"
+                      className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-medium text-emerald-300 bg-slate-950 border border-emerald-600/50 hover:bg-emerald-950/50 disabled:opacity-40 rounded cursor-pointer"
@@ -161 +161 @@
-                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded cursor-pointer"
+                      className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded cursor-pointer"

```
