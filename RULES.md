# Ledgerly — Engineering & Architecture Rules

## 1. Folder Organization

The codebase follows a strict, modular Next.js (App Router) structure with local-first (`localStorage` ciphertext + WebCrypto AES-GCM), MongoDB public address write-through synchronization, and volatile in-memory secret isolation:

```text
/
├── app/                  # Next.js App Router pages, layouts, and API route handlers
│   ├── api/              # Server-side endpoints (auth cookie exchange, public addresses CRUD, reveal)
│   │   ├── addresses/    # Protected MongoDB CRUD for public wallet_addresses (no secrets)
│   │   ├── auth/         # Single-user APP_ACCESS_KEY cookie exchange with IP rate limiting
│   │   ├── vaults/       # Public vault metadata listing endpoint
│   │   └── reveal/       # Dedicated secret/seed/private-key reveal endpoint
│   ├── balances/         # Multi-chain native & ERC-20 balances view
│   ├── derive/           # Indexed HD address derivation explorer (0..N)
│   ├── settings/         # Chains, RPC URLs, ERC-20 tokens, and encrypted backup management
│   ├── wallets/          # HD wallet generator, importer, and directory
│   ├── globals.css       # Tailwind CSS imports
│   ├── layout.tsx        # Root application layout with Header and VaultLockGate
│   └── page.tsx          # Main entry view
├── components/           # Presentational and interactive UI components
│   ├── layout/           # Structural shell, header, navigation
│   ├── vault/            # Lock screen, wallet forms, derive table, balances, settings panels
│   └── ui/               # Reusable atomic UI primitives
├── lib/                  # Pure utility modules, crypto helpers, and storage/sync adapters
│   ├── db/               # MongoDB connection pooling (mongo.ts)
│   ├── auth.ts           # Access key HMAC verification and per-IP rate limiting
│   ├── backup.ts         # Encrypted vault JSON export and Zod schema import validation
│   ├── bip39.ts          # BIP-39 mnemonic generation and validation
│   ├── derive.ts         # BIP-44 EVM address and batch derivation
│   ├── rpc.ts            # Multi-chain public JSON-RPC native & ERC-20 balance readers
│   ├── storage.ts        # Legacy localStorage key migration to Ledgerly keys
│   ├── sync.ts           # Write-through client sync adapter for /api/addresses
│   └── vault.ts          # WebCrypto PBKDF2-SHA256 + AES-GCM encryption and decryption
├── store/                # Client and in-memory state containers
│   └── wallets.ts        # Zustand store for public metadata, MongoDB sync, and RAM secrets
└── types/                # Shared TypeScript interfaces and domain contracts
    └── wallet.ts         # Public vs. encrypted and ephemeral secret types
```

---

## 2. Maximum File Length

- **Hard Cap**: No source file (`.ts`, `.tsx`) may exceed **200 lines of code** (excluding blank lines and comments).
- **Component Target**: UI components in `/components` should aim for **80–150 lines**. If a component grows beyond 200 lines, decompose sub-views, hooks, or helper functions into dedicated modules.
- **API Route Target**: Route handlers in `/app/api` must remain thin (**under 100 lines**), delegating business logic and sanitization to `/lib` and `/store`.

---

## 3. Module Boundaries

Strict unidirectional dependency flow is enforced across directories:

1. **`types/`** is the foundational layer. It may not import from `lib/`, `store/`, `components/`, or `app/`.
2. **`lib/`** may import only from `types/` and external packages. It must remain framework-agnostic and never import from `components/`, `store/`, or `app/`.
3. **`store/`** may import from `lib/` and `types/`. It must never import React UI components from `components/` or route handlers from `app/`.
4. **`components/`** may import from `store/`, `lib/`, and `types/`. Components must never directly read raw unmasked secrets from storage adapters; all secret access must flow through explicit reveal actions.
5. **`app/`** (Pages & API Routes) orchestrates `components/`, `store/`, `lib/`, and `types/`. No other directory may import from `app/`.

---

## 4. Security Rule: Strict Secret & Seed Phrase Isolation

> **CRITICAL RULE**: Secrets, mnemonic seed phrases, and private keys **MUST NEVER** appear in list or `GET` responses, API address sync payloads, RPC calls, initial page props, or general state snapshots. They may **ONLY** be returned via dedicated, explicit reveal endpoints or dedicated single-record reveal actions when the vault is unlocked.

### Enforcement Requirements:
- **List & `GET` Sanitization**: Every `GET` endpoint and every list selector must return a sanitized DTO that strips `seedPhrase`, `privateKey`, and `secret` fields entirely.
- **Ciphertext-Only Persistence**: Local persistence (`ledgerly.wallets.v1`) stores only WebCrypto AES-GCM ciphertext derived via PBKDF2-SHA256 with random 16-byte salt and 12-byte IV.
- **Ephemeral Client Handling**: Revealed secrets are held only in transient component state for at most 15 seconds while actively viewed and cleared immediately upon modal close, timeout, tab hide, or 5-minute idle auto-lock.
