# SeedHunter — Engineering & Architecture Rules

## 1. Folder Organization

The codebase follows a strict, modular Next.js (App Router) structure with local-first (`localStorage`) and in-memory state management (no external database, no email integrations):

```text
/
├── app/                  # Next.js App Router pages, layouts, and API route handlers
│   ├── api/              # Server-side endpoints (list/GET metadata vs. dedicated reveal POST routes)
│   │   ├── vaults/       # Vault metadata listing and creation endpoints
│   │   └── reveal/       # Dedicated secret/seed/private-key reveal endpoints
│   ├── globals.css       # Tailwind CSS imports
│   ├── layout.tsx        # Root application layout
│   └── page.tsx          # Main entry view
├── components/           # Presentational and interactive UI components
│   ├── layout/           # Structural shell, header, navigation
│   ├── vault/            # Vault list cards, detail panels, and secret reveal modals
│   └── ui/               # Reusable atomic UI primitives (buttons, inputs, badges)
├── lib/                  # Pure utility modules, crypto helpers, and storage adapters
│   ├── crypto.ts         # Masking, hashing, and ephemeral key utilities
│   ├── storage.ts        # Browser localStorage and in-memory store adapters
│   └── utils.ts          # Classname merging and formatting helpers
├── store/                # Client and in-memory state containers
│   └── vault-store.ts    # Centralized state orchestration for vaults & masked records
└── types/                # Shared TypeScript interfaces and domain contracts
    └── vault.ts          # Public vs. sensitive data transfer and storage types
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

> **CRITICAL RULE**: Secrets, mnemonic seed phrases, and private keys **MUST NEVER** appear in list or `GET` responses, initial page props, or general state snapshots. They may **ONLY** be returned via dedicated, explicit reveal endpoints (e.g., `POST /api/reveal/[id]`) or dedicated single-record reveal actions.

### Enforcement Requirements:
- **List & `GET` Sanitization**: Every `GET` endpoint (such as `GET /api/vaults` or `GET /api/vaults/[id]`) and every list selector must return a `PublicVaultItem` DTO that strips `seedPhrase`, `privateKey`, and `secret` fields entirely (or replaces them with boolean capability flags like `hasSeedPhrase: true` and a non-reversible fingerprint).
- **Dedicated Reveal Endpoint**: Accessing raw cryptographic material requires an explicit `POST` request to `/api/reveal` (or `/api/vaults/[id]/reveal`) with a specific record ID and reveal intent.
- **Ephemeral Client Handling**: Revealed secrets must be held only in transient component state while actively viewed and cleared immediately upon modal close, timeout, or navigation.
