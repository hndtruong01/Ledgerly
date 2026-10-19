# BIP-39 Missing Word Recovery Tool (`/recover`)

An implementation plan for a dedicated Seed Phrase Recovery page (`/recover`) in Ledgerly that recovers up to 2 missing BIP-39 mnemonic words given a target EVM address and known words with `?` placeholders, powered by an optimized background Web Worker with checksum pruning and real-time search progress.

## User Review & Critical Decisions

> [!IMPORTANT]
> The following product decisions were confirmed during clarification:

- **Confirmed Decision 1 (Input Pattern)**: Users enter their phrase into an interactive 12 or 24-word grid (or paste a phrase) using `?` (or empty tiles) to mark missing positions.
- **Confirmed Decision 2 (Search Capacity)**: Supports up to 2 missing words with a live search progress indicator, search speed counter (candidates/sec), and an abort/stop control.
- **Confirmed Decision 3 (Navigation Placement)**: Add a dedicated "Recover" link in the top navigation bar (`components/layout/header.tsx`) leading to `/recover`.

---

## 1. Overview & Core Concept

- **What It Does**: Helps users restore access to their Ethereum / EVM wallet when they have lost or smudged 1 or 2 words of their BIP-39 seed phrase, but know the expected public wallet address.
- **Target Audience / Persona**: Users, crypto investors, and recovery specialists needing an offline, local-first mathematical tool to solve partial seed phrases without leaking keys to third parties.
- **Key Value**: Operates 100% client-side in an isolated Web Worker; performs cryptographic checksum pruning so that 4+ million combinations are filtered down to valid candidates in seconds; provides immediate verification against the target address.

---

## 2. User Experience & Visual Design

### Key User Flows
1. **Accessing Recovery**: User clicks "Recover" in the top navigation bar.
2. **Configuring Recovery Parameters**:
   - **Target Address**: Input field for the EVM address (e.g. `0x71C...`). Validated with real-time checksum/format check.
   - **Word Count**: Toggle between 12 words and 24 words.
   - **Derivation Path**: Defaults to standard EVM `m/44'/60'/0'/0/0` (expandable advanced toggle).
   - **Phrase Input Grid**: 12 or 24 interactive word tiles. Users can paste a whole string with `?` placeholders (e.g. `apple banana ? dog ... ? zebra`) or type directly into individual tiles. Valid words light up with index validation; missing slots show a distinct `?` badge.
3. **Running the Search**:
   - The user clicks **"Search Missing Words"**.
   - A non-blocking background Web Worker tests candidates:
     - First validates the BIP-39 checksum byte (filtering out ~93.75% of combinations for 12 words and ~99.6% for 24 words before deriving).
     - Derives the index 0 address for valid candidates and checks against the target address.
   - The UI displays a live progress bar: candidates tested, estimated remaining time, search rate (e.g., ~15,000/sec), and a **Stop** button.
4. **Result & Resolution**:
   - When a match is found, an emerald success banner displays the full recovered phrase with the missing words distinctly highlighted.
   - Actions provided: **Copy Full Phrase**, **Copy Recovered Word(s)**, **Derive Addresses**, and **Save to Wallets**.
   - If no match is found after exhaustive search, a clear guidance message is shown (check derivation path or spelling of known words).

### Visual Identity & Theme
- **Top Bar Contract**:
  - Wordmark: `Ledgerly`
  - Nav: `Wallets` | `Derive` | `Balances` | `Wordlist` | `Recover` | `Vanity` | `Settings`
  - Action: `Sync` + `Offline Cache` indicator
- **Recovery Grid**:
  - Compact 3x4 (for 12 words) or 4x6 (for 24 words) grid with tabular index numbers (`#1`, `#2`, ...).
  - Clean monospace typography (`font-mono`) with subtle slate borders (`border-slate-800`), sky active borders, and amber highlight for `?` placeholder slots.
- **Progress & Metrics**:
  - Monospace metrics bar with live progress percentage, elapsed time, and rate of search.
  - Zero decorative flashing or unnecessary animations.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Checksum-First Search Pruning**
  - *Chosen Approach*: In the Web Worker, reject candidate word combinations that fail `validate(candidateMnemonic)` before executing PBKDF2/HMAC key derivation.
  - *Why*: For 2 missing words in a 12-word phrase ($2048 \times 2048 = 4,194,304$ combinations), the 4-bit checksum rejects 15 out of every 16 combinations, reducing expensive key derivations to only 262,144 candidates. For 24 words (8-bit checksum), it eliminates 255 out of 256 combinations, reducing candidates to only 16,384! This turns minutes into seconds.
  - *Alternatives Considered*: Brute-forcing address derivation directly; rejected as 16x–256x slower.

- **Decision 2: Web Worker Isolation**
  - *Chosen Approach*: Implement `lib/recovery-worker.ts` with postMessage progress reporting in chunks of 500–1000 combinations.
  - *Why*: Prevents freezing the browser tab UI, ensures 60 FPS typing and smooth progress updates, and allows immediate cancellation via `worker.terminate()`.
  - *Alternatives Considered*: Main-thread batching with `setTimeout`; rejected due to stuttering and high UI latency.

- **Decision 3: Dedicated Page (`/recover`) vs. Modal**
  - *Chosen Approach*: Create `app/recover/page.tsx` and modular components under `components/vault/recovery/`.
  - *Why*: Provides ample viewport room for the word grid, address validator, progress stats, and match review without cramped modal scrollbars. Complies with the 200 LOC per file hard cap.

---

## 4. Technical Architecture & Data Strategy

### Architecture & Component Diagram

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        app/recover/page.tsx                            │
│                                  │                                     │
│                                  ▼                                     │
│               components/vault/recovery-panel.tsx                      │
│ ┌────────────────────────────────────────────────────────────────────┐ │
│ │  Target Address Input (0x...) + Derivation Path (m/44'/60'/0'/0/0) │ │
│ ├────────────────────────────────────────────────────────────────────┤ │
│ │  Recovery Word Grid (12 or 24 tiles with '?' missing detection)    │ │
│ ├────────────────────────────────────────────────────────────────────┤ │
│ │  Controls: [Search Missing Words] / [Stop Search]                  │ │
│ ├────────────────────────────────────────────────────────────────────┤ │
│ │  Search Progress Bar: Combinations, %, Elapsed, Rate (c/s)        │ │
│ └────────────────────────────────┬───────────────────────────────────┘ │
│                                  │                                     │
│                                  ▼ (postMessage)                       │
│ ┌────────────────────────────────────────────────────────────────────┐ │
│ │                  lib/recovery-worker.ts                            │ │
│ │  1. Iterate missing slot combinations (2048 or 2048^2)             │ │
│ │  2. Fast BIP-39 checksum filter (validate)                         │ │
│ │  3. EVM Address derivation (derive)                                │ │
│ │  4. Compare with target address (case-insensitive)                 │ │
│ │  5. Emit progress chunks or 'found' event                          │ │
│ └────────────────────────────────┬───────────────────────────────────┘ │
│                                  │                                     │
│                                  ▼ (onmatch)                           │
│ ┌────────────────────────────────────────────────────────────────────┐ │
│ │             components/vault/recovery-result-card.tsx              │ │
│ │  - Full Recovered Mnemonic (missing words highlighted)             │ │
│ │  - Matching Address verified                                       │ │
│ │  - [Copy Phrase] [Copy Missing Words] [Save to Wallets]            │ │
│ └────────────────────────────────────────────────────────────────────┘ │
└────────────────────────────────────────────────────────────────────────┘
```

### Component Breakdown & Line Count Strategy (< 200 LOC per file)

1. **`app/recover/page.tsx`**: Thin page shell (~30 LOC).
2. **`components/layout/header.tsx`**: Add `Recover` link to `navItems` (~100 LOC).
3. **`lib/recovery-worker.ts`**: Web Worker performing combinatorial search, checksum filtering, derivation, and chunked reporting (~140 LOC).
4. **`components/vault/recovery-grid.tsx`**: Word grid tile renderer with quick paste parser and auto-detection of `?` (~150 LOC).
5. **`components/vault/recovery-panel.tsx`**: Orchestrator holding worker lifecycle, search states, progress tracking, and results (~170 LOC).
6. **`components/vault/recovery-result-card.tsx`**: Result display with word highlights, copy actions, and store save (~110 LOC).

### Verification Plan
- Verify 1 missing word recovery takes < 1 second.
- Verify 2 missing words recovery runs with smooth progress and rate updates.
- Verify case-insensitive Ethereum address matching.
- Verify `lint_applet` and `compile_applet` succeed with zero errors.
- Verify every file strictly adheres to the 200 LOC hard cap.
