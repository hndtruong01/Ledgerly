# Ledgerly

**Ledgerly** is a cryptographic HD wallet manager, indexed address derivation explorer, and multi-chain EVM balance inspector built with Next.js 15 (App Router), TypeScript, Tailwind CSS, Zustand, WebCrypto (`PBKDF2-SHA256` + `AES-GCM`), and MongoDB.

## Core Security Architecture

1. **Strict Secret Isolation**: Mnemonics and private keys never appear in list selectors, `GET` responses, MongoDB documents, or JSON-RPC payloads.
2. **WebCrypto Vault (`lib/vault.ts`)**: Secrets are encrypted in the browser using `PBKDF2-SHA256` (150,000 iterations, random 16-byte salt) and `AES-GCM` (256-bit key, random 12-byte IV). Only ciphertext is persisted to `localStorage` (`ledgerly.wallets.v1`).
3. **Auto-Lock & 15-Second Ephemeral Reveal**: The vault auto-locks after 5 minutes of inactivity or immediately when the browser tab is hidden, wiping all decrypted secrets from volatile memory. Revealing a mnemonic requires an unlocked vault and auto-hides after 15 seconds.
4. **Write-Through MongoDB Address Sync (`app/api/addresses`)**: Public addresses (`id`, `label`, `chain`, `address`, `tracked`, `createdAt`) synchronize with MongoDB (`wallet_addresses` collection) behind an `APP_ACCESS_KEY` `httpOnly, secure, sameSite` session cookie and per-IP rate limiting, with automatic offline fallback to `localStorage`.
