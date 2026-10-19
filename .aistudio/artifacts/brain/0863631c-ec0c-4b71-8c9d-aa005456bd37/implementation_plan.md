# Remove Vault Lock & "Unlock Ledgerly" Gate

A comprehensive implementation plan to remove the mandatory "Unlock Ledgerly" vault lock screen, disable auto-locking, and streamline the top navigation bar so all wallet and cryptographic tools remain immediately accessible.

## User Review & Critical Decisions

> [!IMPORTANT]
> The following product decisions were confirmed during clarification:

- **Confirmed Decision 1**: Keep the vault perpetually unlocked (`isUnlocked: true`) by default. Remove the modal lock gate and password requirement on initial load, navigation, and idle states.
- **Confirmed Decision 2**: Remove the "Lock" and "Logout" buttons from the header navigation. Retain the manual "Sync" action and "Offline Cache" indicator to preserve write-through synchronization with the backend and local storage.

---

## 1. Overview & Core Concept

- **What It Does**: Eliminates the barrier between the user and Ledgerly's features. Users immediately access their HD wallets, batch phrase generation, derivation tables, multi-chain balances, vanity address tools, and settings without entering a master password or encountering an "Unlock Ledgerly" modal.
- **Target Audience / Persona**: Developers, crypto operators, and security researchers utilizing Ledgerly as an open, friction-free utility dashboard for EVM address derivation, balance tracking, and key auditing.
- **Key Value**: Instant zero-latency access across all routes; prevents accidental session timeouts or modal interruptions during batch operations and balance inspections.

---

## 2. User Experience & Visual Design

### Key User Flows
1. **Initial Page Load**: Opening any URL (`/`, `/wallets`, `/batch`, `/derive`, `/balances`, `/settings`) instantly renders the requested page and its live data without any full-screen or modal lock gate.
2. **Navigation**: Seamless client-side routing between all sections via `next/link` with zero lock interruptions or verifier prompts.
3. **Action Execution**: Creating wallets, saving batch-generated seeds, and testing RPC connections execute immediately without requiring master password re-entry.
4. **Header Interaction**: The header displays a clean 3-zone layout: wordmark on the left, primary navigation links in the center, and the Sync button on the right.

### Visual Identity & Theme
- **Aesthetic Direction**: Utilitarian, dark-slate developer console aesthetic adhering to the SaaS dashboard constitution.
- **Color Palette**: Neutral dark canvas (`bg-slate-950`), subtle border hairlines (`border-slate-800`), and quiet sky accents (`text-sky-400`, `bg-sky-500/20`).
- **Top Bar Contract**:
  - **Zone 1 (Brand)**: Single wordmark `Ledgerly` linking to `/wallets`.
  - **Zone 2 (Navigation)**: 7 concise single-line links (`Wallets`, `Batch`, `Derive`, `Balances`, `Wordlist`, `Vanity`, `Settings`).
  - **Zone 3 (Action)**: Single primary action (`Sync`) accompanied by the conditional `Offline Cache` text indicator when offline. Zero lock/logout buttons.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Direct Root Children Rendering vs. Gated Shell**
  - *Chosen Approach*: Update `app/layout.tsx` to render `{children}` directly. Retire `VaultLockGate` from the rendering pipeline.
  - *Why*: Removes the full-screen blocking UI cleanly at the layout level without touching individual page routing logic.
  - *Alternatives Considered*: Keeping `VaultLockGate` with a bypass flag; passed over because removing the gate entirely simplifies the component tree and eliminates unnecessary state checks.

- **Decision 2: Permanent Unlocked Store State (`isUnlocked: true`)**
  - *Chosen Approach*: Initialize `isUnlocked: true` in `store/wallets.ts`, and bypass password requirements for wallet creation and secret operations if no password is set. Provide an empty or default active master password in memory when needed.
  - *Why*: Multiple components (`batch-panel.tsx`, `wallet-form.tsx`, `vanity-panel.tsx`, `batch-generator-results.tsx`) disable controls when `!isUnlocked`. Ensuring `isUnlocked` defaults to `true` guarantees every feature works seamlessly.
  - *Alternatives Considered*: Refactoring each individual component to strip the `isUnlocked` prop check; passed over as updating the store state is much cleaner, more centralized, and less prone to regressions.

- **Decision 3: Idle Lock Deactivation**
  - *Chosen Approach*: Disable or remove `useIdleLock` from the application lifecycle so background timers never flip `isUnlocked` back to `false`.
  - *Why*: Guarantees that long-running batch generations or open dashboard tabs remain accessible indefinitely without being abruptly blocked.

---

## 4. Technical Architecture & Data Strategy

### Architecture & Component Diagram

```text
┌────────────────────────────────────────────────────────────────────────┐
│                              app/layout.tsx                            │
│ ┌────────────────────────────────────────────────────────────────────┐ │
│ │                  components/layout/header.tsx                      │ │
│ │  [Ledgerly] ── [Nav: Wallets | Batch | Derive | ...] ── [Sync]     │ │
│ └────────────────────────────────────────────────────────────────────┘ │
│ ┌────────────────────────────────────────────────────────────────────┐ │
│ │                           Page Viewport                            │ │
│ │   /wallets  │  /batch  │  /derive  │  /balances  │  /settings      │ │
│ └────────────────────────────────────────────────────────────────────┘ │
└────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                           store/wallets.ts                             │
│  - isUnlocked: true (perpetual default)                                │
│  - lockVault: no-op or removed from active UI                          │
│  - syncWithMongo: active on-demand & on mount                          │
│  - activeMasterPassword: safe fallback for memory-only secrets         │
└────────────────────────────────────────────────────────────────────────┘
```

### File Changes Checklist

1. **`app/layout.tsx`**:
   - Remove `<VaultLockGate>` wrapper around `{children}`.
   - Render `{children}` directly under `<Header />`.
   - Remove unused import of `VaultLockGate`.

2. **`components/layout/header.tsx`**:
   - Remove the "Lock" / "Locked" button (`lockVault`).
   - Remove the "Logout" button (`handleLogout`).
   - Remove unused `Lock` and `LogOut` icon imports from `lucide-react`.
   - Retain the `Sync` button with `RefreshCw` spin animation and the `Offline Cache` indicator.
   - Verify file line count remains cleanly under 120 lines (RULES.md compliant).

3. **`store/wallets.ts`**:
   - Set initial `isUnlocked: true` in the store state.
   - Ensure `setupMasterPassword` / `unlockVault` / `lockVault` maintain an unlocked developer state.
   - If `lockVault` is called, keep `isUnlocked: true` or make it a safe no-op so the app never re-locks.
   - Ensure all secret-saving flows function gracefully when unprompted.

4. **`components/vault/vault-lock-gate.tsx`**:
   - Update to render `children` directly or keep as a clean pass-through if referenced anywhere.

5. **Verification**:
   - Run `lint_applet` and `compile_applet` to confirm clean compilation and zero TypeScript errors.
   - Check all line counts against `RULES.md` 200-line limits.
