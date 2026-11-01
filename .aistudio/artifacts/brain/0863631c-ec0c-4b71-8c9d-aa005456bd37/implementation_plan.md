# Wallet Address & Character Analytics Suite

## User Review & Critical Decisions

- **Interface Placement**: Confirmed as a dedicated **Analytics** tab in the Wallets workspace (`My Wallets`, `Create & Import`, `Batches`, `Compatibility`, and `Analytics`), synchronized with URL tab state for direct linking.
- **Cohort Scope & Filtering**: Users can dynamically scope and compare analytics across **All Wallets**, **Watchlist (Tracked Addresses)**, **Specific Batches**, or an interactive **Selected Subset** of wallets, with an additional chain-family toggle (EVM 40-hex vs. Solana/Bitcoin/Cosmos/TRON/APTOS/SUI).
- **Selected Analytics & Pattern Modules (All 5 Approved)**:
  1. **Universal Intersection vs. 1-of-1 Uniqueness Matrix**: Identifies single characters and 2–4 character substrings (n-grams) shared across **100% of scoped wallets** versus **1-of-1 exclusive signatures** possessed by only a single wallet in the cohort.
  2. **Repeating Digits & Sequential Runs**: Detects triple/quad/quint repeating characters (`777`, `8888`, `0000`, `aaaa`) and ascending/descending runs (`1234`, `9876`, `abcd`, `fedc`) with exact positional highlighting.
  3. **Palindromes, Mirror Ends & Hex Leet Words**: Scans addresses for symmetric substrings (`abba`, `1337331`), mirror bookends (matching or reversed prefix/suffix nibbles), and recognizable hex/leet vocabulary (`dead`, `beef`, `cafe`, `babe`, `fade`, `feed`, `face`, `c0ffee`, `def1`, `7e51a`, `bad`, `dad`, `ace`, `d00d`).
  4. **Leading Zeros & Composition Ratios**: Computes leading zero nibbles and zero bytes (`0x00...`) with estimated EVM calldata gas savings, alongside numeric digit (`0–9`) vs. hex letter (`a–f`) percentage breakdowns and EIP-55 uppercase/lowercase checksum balance.
  5. **40-Position Character Heatmap & Shannon Entropy**: Renders a 16×40 positional frequency matrix across all 40 EVM hex slots (`pos 0..39`) to reveal hot spots, positional collisions, and per-wallet Shannon randomness entropy ($H \in [0, 4.00]\text{ bits}$).

---

## 1. Overview & Core Concept

The **Wallet Address & Character Analytics Suite** transforms a user's vault and watchlist addresses into a quantitative cryptographic and structural inspection workspace. While the existing Vanity Generator creates new addresses matching a single target prefix or suffix, users managing multi-wallet cohorts, vanity batches, or tracked watchlists currently have no way to inspect structural commonalities, rare 1-of-1 traits, special numeric sequences, or entropy anomalies across their existing addresses.

This feature introduces a high-density, zero-latency analytical workbench directly inside the Wallets page. Every address in the active scope is tokenized into single characters, positional slots, and sliding 2-to-4 character n-grams, enabling instant discovery of which characters or combinations bind an entire cohort together, which wallet holds a one-of-a-kind pattern, and which addresses score highest on rarity, symmetry, or gas efficiency.

---

## 2. User Experience & Visual Design

- **Atmospheric Minimalism & High-Craft Dark UI**:
  - Built on the vault's deep carbon-slate canvas (`#0B0F19` / `#0F172A`) with elevated `#1E293B` analytical cards, crisp `1px solid rgba(255,255,255,0.07)` hairline borders, and zero decorative bloat.
  - All addresses, hex n-grams, character coordinates, percentages, and entropy scores use `font-mono tabular-nums` so columns and matrices align with sub-pixel precision.
  - Metadata rows use clean typographic hierarchy and middle-dot (`·`) separators instead of nested pill badges.
- **Interactive Scope & Cohort Control Bar**:
  - Top segmented control switches between **All Wallets**, **Watchlist**, **By Batch** (with batch selector dropdown), and **Custom Selection** (allowing multi-select checkboxes to compare any arbitrary subset of wallets).
  - Displays a live 4-metric KPI summary strip:
    - **Scoped Cohort Size** (total analyzed addresses & EVM hex coverage)
    - **Universal Shared Tokens** (count of hex chars & 2–4 char substrings present in 100% of scoped wallets)
    - **1-of-1 Unique Signatures** (count of exclusive n-grams held by only 1 wallet)
    - **Cohort Mean Entropy & Top Rarity Score** (average Shannon entropy in bits out of `4.00` + highest rarity wallet callout)
- **Interactive Pattern Inspection & Inline Address Highlighting**:
  - Clicking any token in the **Shared by All** or **Only 1 Wallet Has** matrices, or clicking any **Special Pattern Category** (`Repeats`, `Sequences`, `Palindromes`, `Mirror Ends`, `Hex Words`, `Leading Zeros`), filters the per-wallet breakdown table below and highlights the exact matching character indices inside each 42-character address string in luminous cyan (`#38BDF8`), emerald (`#10B981`), or amber (`#F59E0B`).

---

## 3. Key Product Decisions & Trade-Offs

- **Sliding N-Gram Window (Length 1 to 4) for Cohort Intersection**:
  - *Decision*: Analyze single characters (`k=1`) plus contiguous substrings of lengths `k=2, 3, 4` across normalized address bodies (stripping the `0x` prefix on EVM addresses so `0x` does not artificially inflate universal matches).
  - *Rationale*: Single characters (`0–9`, `a–f`) show alphabet coverage, while 2–4 character n-grams capture meaningful shared motifs (e.g., every wallet in a batch containing `7a` or `dead`) and pinpoint exact 1-of-1 signatures without combinatorial memory blowup.
- **Composite Rarity & Specialness Index (0–100 Score)**:
  - *Decision*: Combine rare pattern detections (leading zero bytes, 3+ repeating runs, 4+ sequential runs, palindromes $\ge 4$ chars, mirror bookends, and curated hex/leet words) with cohort uniqueness into a deterministic **Address Specialness Score (0–100)**.
  - *Rationale*: Gives users an immediate, objective ranking to sort their wallets from "most special / anomalous" to "standard random distribution" while keeping every sub-factor transparent and inspectable.
- **Positional vs. Position-Independent Modes**:
  - *Decision*: Support both **Anywhere in Address** matching and **Exact Same Slot (`pos 0..39`)** matching when inspecting shared or unique characters.
  - *Rationale*: Vanity batches often share characters at fixed prefix/suffix indices (`pos 0..3` or `pos 36..39`), whereas organic wallets share substrings at varying offsets. Toggling between positional and global intersection reveals both patterns immediately.

---

## 4. Technical Architecture & Data Strategy

### System Architecture Diagram

```
┌────────────────────────────────────────────────────────────────────────────┐
│                       Wallets Page (WalletsTabsShell)                      │
│   [My Wallets]  [Create & Import]  [Batches]  [Compatibility]  [Analytics] │
└──────────────────────────────────────┬─────────────────────────────────────┘
                                       │
                                       ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                     WalletAnalyticsPanel (Client Shell)                    │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │ Cohort Scope Bar: [All] [Watchlist] [Batch ▾] [Selected] [Chain ▾]   │  │
│  └───────────────────────────────────┬──────────────────────────────────┘  │
└──────────────────────────────────────┼─────────────────────────────────────┘
                                       │
                                       ▼
┌────────────────────────────────────────────────────────────────────────────┐
│               Pure Analytics Engine (analyzeWalletCohort)                  │
│  ┌─────────────────────────┐  ┌─────────────────────────┐                  │
│  │ N-Gram & Char Indexer   │  │ Special Pattern Scanner │                  │
│  │ • Shared by ALL (100%)  │  │ • Repeats (777, 0000)   │                  │
│  │ • Unique 1-of-1 tokens  │  │ • Sequences (1234, abcd)│                  │
│  │ • Positional collisions │  │ • Palindromes & Mirrors │                  │
│  └───────────┬─────────────┘  │ • Hex/Leet Vocabulary   │                  │
│              │                └───────────┬─────────────┘                  │
│              ▼                            ▼                                │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │ Composition, Gas & Entropy Calculator                                │  │
│  │ • 16×40 Positional Heatmap Matrix (pos 0..39 × hex 0..f)             │  │
│  │ • Digit (0-9) vs Letter (a-f) & EIP-55 Case Ratios                   │  │
│  │ • Leading Zero Nibbles/Bytes + Shannon Entropy H (0.00 - 4.00 bits)  │  │
│  └───────────────────────────────────┬──────────────────────────────────┘  │
└──────────────────────────────────────┼─────────────────────────────────────┘
                                       │
           ┌───────────────────────────┼───────────────────────────┐
           ▼                           ▼                           ▼
┌─────────────────────┐   ┌─────────────────────────┐   ┌────────────────────┐
│ Intersection &      │   │ 40-Slot Hex Heatmap &   │   │ Special Numbers &  │
│ 1-of-1 Explorer     │   │ Character Distribution  │   │ Wallet Breakdown   │
│ • All-Have Matrix   │   │ • 16×40 Density Grid    │   │ • Filter by Badge  │
│ • Only-1-Has Matrix │   │ • Pos Slot Collisions   │   │ • Highlighted Hex  │
│ • Click-to-Filter   │   │ • Digit/Alpha & Entropy │   │ • Rarity Ranking   │
└─────────────────────┘   └─────────────────────────┘   └────────────────────┘
```

### Data Model & Analytical Structures

- **`AnalyticsScopeFilter`**:
  - `mode`: `'all' | 'watchlist' | 'batch' | 'selected'`
  - `batchId`: `string | null`
  - `selectedIds`: `string[]`
  - `chainFilter`: `'all' | 'EVM' | 'NON_EVM'`
  - `ngramLength`: `1 | 2 | 3 | 4`
  - `positionalMatch`: `boolean` (whether shared/unique comparison checks anywhere in the address or exact slot index)
- **`TokenCohortStat`** (for Shared-by-All & 1-of-1 Uniqueness):
  - `token`: `string` (e.g., `'a'`, `'77'`, `'dead'`, or `'pos[0]=0'`)
  - `length`: `1 | 2 | 3 | 4`
  - `walletCount`: `number` (number of wallets containing this token)
  - `coverageRatio`: `number` (`1.0` = 100% of cohort shares it; `1 / N` = 1-of-1 unique)
  - `ownerWalletIds`: `string[]`
  - `matchPositionsByWallet`: `Record<string, Array<{ start: number; end: number }>>`
- **`WalletSpecialTrait`**:
  - `kind`: `'repeat' | 'sequence_asc' | 'sequence_desc' | 'palindrome' | 'mirror_ends' | 'leet_word' | 'leading_zeros' | 'low_entropy' | 'numeric_heavy' | 'alpha_heavy'`
  - `label`: `string` (e.g., `'Quad 7s (7777)'`, `'Seq 1234'`, `'Hex Word: CAFE'`, `'Mirror 3-Nibble Ends'`, `'4 Leading Zeros'`)
  - `matchedText`: `string`
  - `startIndex`: `number`
  - `endIndex`: `number`
  - `rarityPoints`: `number`
- **`WalletAddressProfile`** (computed per wallet):
  - `id`, `label`, `address`, `normalizedBody` (40 hex chars for EVM), `chain`, `sourceLabel` (`Vault` vs `Watchlist`)
  - `digitCount`, `letterCount`, `digitRatio` (`0..1`), `uppercaseCount`, `lowercaseCount`
  - `leadingZeroNibbles`, `leadingZeroBytes`, `calldataZeroBytesSaved`
  - `shannonEntropy`: `number` (bits per character, `0.00` to `4.00`)
  - `distinctCharCount`: `number` (`1..16` for hex)
  - `mostFrequentChar`: `{ char: string; count: number }`
  - `missingHexChars`: `string[]` (which of `0–9, a–f` never appear in this address)
  - `uniqueOneOfOneTokens`: `string[]` (tokens that ONLY this wallet has in the current cohort)
  - `traits`: `WalletSpecialTrait[]`
  - `specialnessScore`: `number` (`0..100`)

### Interactive Component & State Mapping

1. **Tab & URL Integration**:
   - Extend `WalletsTabId` in the URL state validation schema to include `'analytics'` alongside `'my-wallets'`, `'create-import'`, `'batches'`, and `'compatibility'`.
   - Add the **Analytics** tab item to `WalletsTabsShell` with a live badge showing the total analyzable address count.
2. **Cohort Intersection & Uniqueness Explorer**:
   - **Shared by ALL (`100%` Intersection)**: Displays every single character (`1-char`), pair (`2-char`), triplet (`3-char`), or quad (`4-char`) that appears in every single wallet of the active scope, plus **Missing from ALL** (characters that zero wallets in the cohort contain) and **Exact Positional Locks** (slots `0..39` where all scoped wallets share the exact same character).
   - **Exclusive 1-of-1 Signatures (`Only 1 Wallet Has`)**: Displays characters and n-grams possessed by strictly one wallet in the cohort, grouped by wallet or by token length, so users can immediately see what makes each address one-of-a-kind.
3. **Special Numbers, Sequences & Leet Dictionary Matrix**:
   - Interactive category cards for **Repeating Digits/Chars** (`777`, `0000`, `ffff`), **Sequential Runs** (`1234`, `9876`, `abcd`), **Palindromes & Mirror Ends** (`abba`, prefix/suffix mirrors), **Hex Leet Words** (`dead`, `beef`, `cafe`, `babe`, `face`, `fade`, `feed`, `c0ffee`, `ace`, `bad`, `dad`), and **Leading Zero Gas Savers**.
   - Clicking any category or detected token filters the wallet inspection table and highlights the exact matching slice inside the address.
4. **40-Position Hex Heatmap & Entropy Distribution**:
   - Visualizes a `16 rows (0–f) × 40 columns (pos 0..39)` frequency grid for EVM addresses in the active scope, with hover tooltips showing exact count/percentage at `(position, nibble)` and automatic callouts for the highest-collision slots.
   - Includes a cohort **Character Frequency Bar (`0–9` vs `a–f`)** and **Shannon Entropy & Digit/Letter Ratio** comparison across wallets.
