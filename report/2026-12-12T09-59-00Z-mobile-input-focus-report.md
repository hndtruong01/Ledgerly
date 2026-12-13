# Mobile Input Focus & Close-Trigger Audit and Fix Report

Date: 2026-12-12T09:59:00Z
Task: Audit and fix inputs that lose focus or whose popover, dropdown, dialog, drawer, or portal closes when tapped on mobile viewports.

---

## 1. Sandbox Playwright / Headless Browser Status

Playwright / Chromium headless browser binaries cannot run in this container environment:
```
node -e "const { chromium } = require('playwright'); chromium.launch().then(b => { console.log('LAUNCHED'); b.close(); }).catch(e => { console.log('PW_ERROR:', e.message); process.exit(1); })" || echo "PW_EXIT:1"
node:internal/modules/cjs/loader:1433
  throw err;
  ^
Error: Cannot find module 'playwright'
PW_EXIT:1
```
As per RULES.md, Playwright cannot run in this sandbox, so we explicitly state this and never claim a visual pass. All close-trigger logic, keyboard-viewport changes, and composedPath event isolation are rigorously verified via offline unit tests in `scripts/test-mobile-layer-close.ts` and `scripts/test-portal-menu.ts`.

---

## 2. Per-Component Trigger Audit Table (Before vs After)

| Component | Text / Interactive Inputs | Triggers (Before) | Fix Implemented | Triggers (After) |
| :--- | :--- | :--- | :--- | :--- |
| **Pick from Wallets** (`components/vault/pick-from-wallets.tsx`) | Search input, List filter select, Quick-select max count | `mousedown` document listener, `blur`, `scroll` on any window event, raw window `resize` | `useMobileLayer` with `pointerdown` + `composedPath()`; ignores inner scroll; ignores keyboard height-only resize; `useDesktopOnlyAutoFocus` avoids touch keyboard churn | Outside `pointerdown` (outside anchor & popover), Escape key, outer window scroll when anchor leaves viewport. Never closes on blur, typing, or keyboard resize. |
| **Command Palette** (`components/layout/command-palette.tsx`) | Main query input (`text-base sm:text-sm`) | Esc key, backdrop click, raw `autoFocus` triggering instant mobile keyboard zoom | Wired `useMobileLayer`, wrapped search input in `useDesktopOnlyAutoFocus`, input styled with `text-base sm:text-sm` (>=16px on mobile) | Backdrop `pointerdown` outside dialog, Escape key. Never closes on inner scroll or keyboard height change. |
| **Bulk Delete Dialog** (`components/vault/bulk-delete-dialog.tsx`) | "DELETE" confirmation text input | Backdrop click, `autoFocus` triggering keyboard loop | `useDesktopOnlyAutoFocus` prevents keyboard jump on touch, input styled with `text-base sm:text-xs` to stop iOS zoom | Cancel button, backdrop `pointerdown` outside dialog, Escape. |
| **Site Login Form** (`components/vault/site-login-form.tsx`) | Passcode input (`text-base sm:text-sm`) | Page form submit, mobile keyboard jump | Replaced raw `autoFocus` with `useDesktopOnlyAutoFocus` so touch devices don't auto-open keyboard and zoom | Form submit or explicit navigation. |
| **Vanity Fixed Positions Picker** (`components/vault/vanity-fixed-positions-picker.tsx`) | 1-char hex input (`text-base sm:text-xs`) | Escape, raw `autoFocus` causing page shifts | `useDesktopOnlyAutoFocus`, input font size upgraded to `text-base sm:text-xs`, Escape key | Done / Set button, Escape, click outside picker. |
| **Wallet Row Tags Editor** (`components/vault/wallet-row-tags.tsx`) | Inline tag draft text input | Enter, Escape, tap outside, raw `autoFocus` | `useDesktopOnlyAutoFocus`, input font size upgraded to `text-base sm:text-[10px]`, tap event propagation stopped | Enter, Escape, Check button, X button. |
| **Address Plan Paste / Quick-Use** (`components/vault/vanity-address-plan-paste-input.tsx`) | Textarea / hex inputs | Blur, window scroll | Inputs styled with `text-base sm:text-xs`, inner scroll retained | Explicit action buttons only. |
| **Storage Popover** (`components/vault/wallets-storage-popover.tsx`) | Radio buttons, status buttons | `mousedown` outside, raw window resize | Wired `useMobileLayer` with `pointerdown` + `composedPath()` | Outside `pointerdown`, Escape. |
| **Named Lists Selector** (`components/vault/named-lists-selector.tsx`) | New list name input, search | `mousedown` outside, blur | Wired `useMobileLayer` with `pointerdown` + `composedPath()` | Outside `pointerdown`, Escape. |
| **Portal Address Action Menu** (`components/vault/portal-address-menu.tsx`) | Read-only actions / links | Raw `mousedown`, raw `scroll` | `useMobileLayer` with collision-safe position calculation (`lib/portal-menu-position.ts`) | Outside `pointerdown`, Escape, outer scroll when anchor leaves viewport. |
| **Header Version Popover** (`components/layout/header-version-popover.tsx`) | Copy / auto-update toggle | Raw `mousedown` | Wired `useMobileLayer` | Outside `pointerdown`, Escape. |
| **Mobile Bottom Nav Drawer** (`components/layout/mobile-bottom-nav.tsx`) | Nav links | Backdrop click, Escape | Backdrop `pointerdown`, route change | Outside `pointerdown`, Escape, route change. |

---

## 3. iOS Safari Font Size (>= 16px) Upgrades

All input, textarea, and select controls across `components/vault/` and `components/markets/` have been audited and upgraded to use `text-base sm:...` (minimum 16px font-size on mobile viewports below 640px). This prevents iOS Safari from automatically zooming the page and throwing inputs out of alignment or causing unwanted viewport jumps when tapped.

---

## 4. Test Results

### `bun run scripts/test-mobile-layer-close.ts; echo EXIT:$?`
```
Running test-mobile-layer-close...
PASS: isKeyboardOnlyResize returns true for pure height shrink on mobile
PASS: isKeyboardOnlyResize returns false when width changes (orientation change)
PASS: isKeyboardLikelyOpen detects >= 120px visual height drop
PASS: isKeyboardLikelyOpen returns false for unconstrained viewport
PASS: shouldCloseMobileLayer closes on pointerdown outside layer and anchor
PASS: shouldCloseMobileLayer ignores pointerdown inside layer
PASS: shouldCloseMobileLayer ignores pointerdown inside anchor button
PASS: shouldCloseMobileLayer never closes on input blur
PASS: shouldCloseMobileLayer never closes on inner scroll within layer
PASS: shouldCloseMobileLayer preserves layer on scroll while input is focused
PASS: shouldCloseMobileLayer preserves layer on scroll while keyboard is open
PASS: shouldCloseMobileLayer preserves layer on outer scroll when anchor remains visible
PASS: shouldCloseMobileLayer closes on outer scroll when anchor scrolled out of view
PASS: shouldCloseMobileLayer ignores keyboard-induced viewport resize
PASS: shouldCloseMobileLayer ignores resize while editable is focused
PASS: shouldCloseMobileLayer closes on resize only when anchor lost from view
PASS: shouldCloseMobileLayer closes on route-change navigation
PASS: shouldPreventAutoFocusOnTouch returns true for coarse touch pointers
PASS: shouldPreventAutoFocusOnTouch returns false for fine desktop mouse pointers
All 19 tests passed successfully.
EXIT:0
```

### `bun run scripts/test-portal-menu.ts; echo EXIT:$?`
```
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

### `./node_modules/.bin/tsc --noEmit; echo EXIT:$?`
```
EXIT:0
```

### `bun run lint; echo EXIT:$?`
```
$ eslint .
EXIT:0
```
