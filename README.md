# Ledgerly

**Ledgerly** is a cryptographic HD wallet manager, indexed address derivation explorer, and multi-chain EVM balance inspector built with Next.js 15 (App Router), TypeScript, Tailwind CSS, Zustand, WebCrypto (`PBKDF2-SHA256` + `AES-GCM`), and MongoDB.

## Core Security Architecture

1. **Secret Routing & Private Storage (`RULES.md §5`)**: Seeds, private keys, and WIF are excluded from `/api/addresses*` (`hasForbiddenSecretField`), `/api/vanity/*`, logs, URLs, and JSON-RPC payloads. Per owner decision, wallet secrets are stored plain in the private MongoDB `wallet_secrets` collection (`lib/db/secrets-db.ts`) and/or a token-protected private Google Sheet (configurable per source: MongoDB, Sheet, or Both), accessed via `/api/secrets` (`POST`, `POST /bulk`, `POST /batch`, and `GET /api/secrets/[id]` single reveal) with per-IP rate limiting and server-side address re-derivation checks on writes. Keep both stores strictly private (IP allowlist, strong credentials, server-only `SHEETS_TOKEN`).
2. **Client-Side WebCrypto Encryption (`lib/vault.ts`)**: Local vault records (`encryptedSecrets`) and encrypted backups (`lib/backup.ts`) use WebCrypto `PBKDF2-SHA256` (150,000 iterations, random 16-byte salt) and `AES-GCM` (256-bit key, random 12-byte IV), stored under `localStorage` key `ledgerly.wallets.v1` (`lib/storage.ts`). By default the browser vault initializes unlocked with a built-in default key (`store/wallets.ts`) until a custom master password is set; secrets loaded via remote batch reads stay in volatile memory only.
3. **Ephemeral Reveal & Sensitive-Flow Clearing**: Individual secret reveal controls (`components/vault/secret-reveal-modal.tsx`, `compact-secret-view.tsx`, `recovery-result-card.tsx`) auto-hide after 15 seconds, and sensitive flows (`safe-wallet-reveal.tsx`, `recovery-panel.tsx`, `batch-generator-results.tsx`) clear or abort after 5 minutes of inactivity or when the tab is hidden (`visibilitychange`). `store/wallets.ts` does not enforce a global vault auto-lock (`lockVault` is currently a no-op), and the Wallets table can hold batch-loaded secrets in memory while open.
4. **Session Auth & MongoDB Address Sync (`middleware.ts`, `app/api/auth`, `app/api/addresses`)**: Site login verifies `SITE_PASSCODE` (or a one-time HMAC login link signed with `LOGIN_LINK_SECRET`) and issues an `httpOnly` `ledgerly_session` cookie (`lib/auth/cookie-policy.ts`, `sameSite: 'strict'` or `'none'` + `secure` when `PREVIEW_ORIGIN` is configured). Public wallet records synchronize with MongoDB `wallet_addresses` via `writeWalletAddressRecord` (`app/api/addresses/route.ts`) with offline `localStorage` fallback; per-IP rate limiting (`rate_limits` collection) is enforced on `/api/secrets*` endpoints (`checkSecretRateLimit`).

## Setup

First-time self-hosters and forkers should follow the step-by-step tutorial in [`docs/SETUP.md`](docs/SETUP.md) (fork & clone, environment variable names, MongoDB, Google Apps Script web app, Vercel deployment, GitHub Actions sync, and first-run checklist).

## Keep your fork in sync

### Option 0 — Built-in GitHub sync (recommended for manual updates)

- **GitHub UI**: Open your fork on GitHub and click **Sync fork** → **Update branch**.
- **GitHub CLI**:
  ```bash
  gh repo sync <your-user>/<your-fork> -b main
  ```

### Option 1 — Automated GitHub Actions sync (`.github/workflows/sync-fork.yml`)

The sync workflow is already included in the repository at `.github/workflows/sync-fork.yml`. It is guarded by `github.event.repository.fork == true` (so it runs **only** on forks, never on the original repository), automatically derives `UPSTREAM_REPO` from your fork's parent via `gh api` using `GITHUB_TOKEN`, fetches public upstreams without auth, merges strictly with `git merge --ff-only` (never creating merge commits or force-pushing), and fails cleanly if histories diverge.

To activate it in your fork (no file copying needed):

1. Enable GitHub Actions in your fork (**Actions** tab or **Settings → Actions → General**).
2. Under **Settings → Actions → General → Workflow permissions**, select **Read and write permissions** (`contents: write`, `pull-requests: write`). If you switch `TARGET` to `upstream-sync`, also check **Allow GitHub Actions to create and approve pull requests** so `gh pr create` can open the sync PR.
3. Go to **Actions → Sync Fork with Upstream** and click **Run workflow** once to test manually.

To switch to `upstream-sync` (or track a different `UPSTREAM_BRANCH`), set repository variables under **Settings → Secrets and variables → Actions → Variables** (`TARGET` = `upstream-sync`, `UPSTREAM_BRANCH` = `<branch>`; both default to `main` when unset). **Never edit `.github/workflows/sync-fork.yml` in a fork** — committing local workflow edits diverges your branch from upstream and breaks fast-forward sync.

### Optional PAT (`UPSTREAM_PAT`)

You do **not** need a Personal Access Token for a normal public upstream. `UPSTREAM_PAT` is **only** for fetching a **private upstream repository**. In `.github/workflows/sync-fork.yml`, `UPSTREAM_PAT` is scoped strictly to the fetch step and is **never** used for pushing or printed to logs (pushes always use `GITHUB_TOKEN`).

> **Upstream `.github/workflows/` changes**: Because `.github/workflows/sync-fork.yml` always pushes with `GITHUB_TOKEN` (never a PAT), GitHub refuses automated pushes that modify workflow files. Sync those commits manually using **Option 0** (`Sync fork` / `gh repo sync`) or push from a local clone.

PAT configuration guidelines (private upstream fetch only):
- **Scopes**: Prefer a Fine-Grained PAT with **Contents: Read-only** on the upstream repository (or Classic PAT with `repo` read).
- **Expiry**: Set a **90-day** expiration and rotate before it expires.
- **Storage**: Save **only** as repository secret `UPSTREAM_PAT` (**Settings → Secrets and variables → Actions → New repository secret**).

### Cron Schedule Reference (UTC)

GitHub Actions `schedule` triggers run in **UTC**:

| Frequency | Cron Expression | Notes |
| --- | --- | --- |
| Hourly | `0 * * * *` | Runs at minute 0 every hour |
| Every 6 hours (default) | `0 */6 * * *` | Runs at 00:00, 06:00, 12:00, 18:00 UTC |
| Daily 02:00 VN (UTC+7) | `0 19 * * *` | 19:00 UTC = 02:00 Asia/Ho_Chi_Minh |

### Common Errors & Fixes

| Error | Cause | Fix |
| --- | --- | --- |
| **Auth failed** (401 / 403) | Private upstream missing/expired `UPSTREAM_PAT`, insufficient PAT scope, fork Actions lacks write permission, or PR creation is disabled for `upstream-sync` | Verify `UPSTREAM_PAT` secret & expiry for private upstreams; ensure workflow permissions allow `contents: write`, `pull-requests: write`, and **Allow GitHub Actions to create and approve pull requests** when using `TARGET=upstream-sync` |
| **Missing ref** (`couldn't find remote ref`) | `UPSTREAM_BRANCH` does not exist in the parent upstream repository | Confirm repository variable `UPSTREAM_BRANCH` (**Settings → Secrets and variables → Actions → Variables**, defaults to `main`) matches an existing branch in the parent repo |
| **Workflow-file refusal** (`refusing to allow a GitHub App to create or update workflow`) | Upstream commit modified `.github/workflows/*`, which `GITHUB_TOKEN` cannot push (the sync workflow never pushes with a PAT) | Run **Option 0** (`Sync fork` / `gh repo sync`) or push locally from a clone |
| **Not fast-forward** (`Cannot fast-forward ... History has diverged`) | Your fork's target branch has commits not in upstream; merge commits and force-pushes are disabled | Reconcile locally (`git fetch upstream && git rebase upstream/main`) or align `main` before re-running |
| **Schedule disabled after inactivity** | GitHub automatically disables scheduled workflows after 60 days without repository activity | Open **Actions → Sync Fork with Upstream**, click **Enable workflow**, and run once manually |

### Token Security Rules

- Store tokens **only** in GitHub Repository Secrets (`UPSTREAM_PAT`).
- **Never** paste tokens into chat messages, issues, pull requests, workflow files, or git commits.
- **Revoke immediately** if a token is ever leaked or suspected exposed, then generate a new 90-day token and update the secret.

