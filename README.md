# Ledgerly

**Ledgerly** is a cryptographic HD wallet manager, indexed address derivation explorer, and multi-chain EVM balance inspector built with Next.js 15 (App Router), TypeScript, Tailwind CSS, Zustand, WebCrypto (`PBKDF2-SHA256` + `AES-GCM`), and MongoDB.

## Core Security Architecture

1. **Secret Routing & Private Storage (`RULES.md §5`)**: Seeds, private keys, and WIF are excluded from `/api/addresses*` (`hasForbiddenSecretField`), `/api/vanity/*`, logs, URLs, and JSON-RPC payloads. Per owner decision, wallet secrets are stored plain in the private MongoDB `wallet_secrets` collection (`lib/db/secrets-db.ts`) and/or a token-protected private Google Sheet (configurable per source: MongoDB, Sheet, or Both), accessed via `/api/secrets` (`POST`, `POST /bulk`, `POST /batch`, and `GET /api/secrets/[id]` single reveal) with per-IP rate limiting and server-side address re-derivation checks on writes. Keep both stores strictly private (IP allowlist, strong credentials, server-only `SHEETS_TOKEN`).
2. **Client-Side WebCrypto Encryption (`lib/vault.ts`)**: Local vault records (`encryptedSecrets`) and encrypted backups (`lib/backup.ts`) use WebCrypto `PBKDF2-SHA256` (150,000 iterations, random 16-byte salt) and `AES-GCM` (256-bit key, random 12-byte IV), stored under `localStorage` key `ledgerly.wallets.v1` (`lib/storage.ts`). By default the browser vault initializes unlocked with a built-in default key (`store/wallets.ts`) until a custom master password is set; secrets loaded via remote batch reads stay in volatile memory only.
3. **Ephemeral Reveal & Sensitive-Flow Clearing**: Individual secret reveal controls (`components/vault/secret-reveal-modal.tsx`, `compact-secret-view.tsx`, `recovery-result-card.tsx`) auto-hide after 15 seconds, and sensitive flows (`safe-wallet-reveal.tsx`, `recovery-panel.tsx`, `batch-generator-results.tsx`) clear or abort after 5 minutes of inactivity or when the tab is hidden (`visibilitychange`). `store/wallets.ts` does not enforce a global vault auto-lock (`lockVault` is currently a no-op), and the Wallets table can hold batch-loaded secrets in memory while open.
4. **Session Auth & MongoDB Address Sync (`middleware.ts`, `app/api/auth`, `app/api/addresses`)**: Site login verifies `SITE_PASSCODE` (or a one-time HMAC login link signed with `LOGIN_LINK_SECRET`) and issues an `httpOnly` `ledgerly_session` cookie (`lib/auth/cookie-policy.ts`, `sameSite: 'strict'` or `'none'` + `secure` when `PREVIEW_ORIGIN` is configured). Public wallet records synchronize with MongoDB `wallet_addresses` via `writeWalletAddressRecord` (`app/api/addresses/route.ts`) with offline `localStorage` fallback; per-IP rate limiting (`rate_limits` collection) is enforced on `/api/secrets*` endpoints (`checkSecretRateLimit`).

## Setup

First-time self-hosters and forkers should follow the step-by-step tutorial in [`docs/SETUP.md`](docs/SETUP.md) (fork & clone, environment variable names, MongoDB, Google Apps Script web app, Vercel deployment, and first-run checklist).

### Automatic Build Version (Vercel System Environment Variables)

Ledgerly derives its displayed build version (`YYYY.MM.DD+<sha>`, using Vietnam time `Asia/Ho_Chi_Minh`) and `"What's new"` release note automatically at build time from Vercel's `VERCEL_GIT_COMMIT_SHA` and first-line `VERCEL_GIT_COMMIT_MESSAGE` (falling back to `dev` with no note locally). On Vercel, keep **Automatically expose System Environment Variables** enabled in **Project Settings → Environment Variables**; author names, emails, and other environment values are never exposed.

## Updating your fork manually

- **GitHub UI**: Open your fork on GitHub and click **Sync fork** → **Update branch**.
- **Local alternative (under your own git identity)**: If you want the resulting merge commit authored and committed by your own GitHub account (for example, to keep commit authorship aligned with your fork owner identity on Vercel Hobby), pull from upstream locally with `--no-ff`:
  ```bash
  git remote add upstream <upstream-repo-url>   # once
  git fetch upstream
  git checkout main
  git merge --no-ff upstream/main
  git push origin main
  ```
  Ensure `git config user.name` and `git config user.email` match your own GitHub account before merging.

