# Ledgerly

**Ledgerly** is a cryptographic HD wallet manager, indexed address derivation explorer, and multi-chain EVM balance inspector built with Next.js 15 (App Router), TypeScript, Tailwind CSS, Zustand, WebCrypto (`PBKDF2-SHA256` + `AES-GCM`), and MongoDB.

## Core Security Architecture

1. **Strict Secret Isolation**: Mnemonics and private keys never appear in list selectors, `GET` responses, MongoDB documents, or JSON-RPC payloads.
2. **WebCrypto Vault (`lib/vault.ts`)**: Secrets are encrypted in the browser using `PBKDF2-SHA256` (150,000 iterations, random 16-byte salt) and `AES-GCM` (256-bit key, random 12-byte IV). Only ciphertext is persisted to `localStorage` (`ledgerly.wallets.v1`).
3. **Auto-Lock & 15-Second Ephemeral Reveal**: The vault auto-locks after 5 minutes of inactivity or immediately when the browser tab is hidden, wiping all decrypted secrets from volatile memory. Revealing a mnemonic requires an unlocked vault and auto-hides after 15 seconds.
4. **Write-Through MongoDB Address Sync (`app/api/addresses`)**: Public addresses (`id`, `label`, `chain`, `address`, `tracked`, `createdAt`) synchronize with MongoDB (`wallet_addresses` collection) behind an `APP_ACCESS_KEY` `httpOnly, secure, sameSite` session cookie and per-IP rate limiting, with automatic offline fallback to `localStorage`.

## Setup

First-time self-hosters and forkers should follow the step-by-step tutorial in [`docs/SETUP.md`](docs/SETUP.md) (fork & clone, environment variable names, MongoDB, Google Apps Script web app, Vercel deployment, GitHub Actions sync, and first-run checklist).

## Keep your fork in sync

### Option 0 — Built-in GitHub sync (recommended for manual updates)

- **GitHub UI**: Open your fork on GitHub and click **Sync fork** → **Update branch**.
- **GitHub CLI**:
  ```bash
  gh repo sync <your-user>/<your-fork> -b main
  ```

### Option 1 — Automated GitHub Actions sync (`docs/sync-fork.yml.example`)

By default this workflow uses `GITHUB_TOKEN` only, fetches public upstreams without authentication, merges strictly with `git merge --ff-only` (never creating merge commits or force-pushing), and fails cleanly if histories diverge.

1. Copy `docs/sync-fork.yml.example` to `.github/workflows/sync.yml` in your fork.
2. Edit the three variables at the top of `.github/workflows/sync.yml`:
   - `UPSTREAM_REPO`: upstream `<owner>/<repo>` (replace `OWNER/REPO`).
   - `UPSTREAM_BRANCH`: upstream branch to track (default: `main`).
   - `TARGET`: `main` (direct fast-forward push) or `upstream-sync` (pushes `upstream-sync` and opens a PR into `main` via `gh`).
3. Enable GitHub Actions in your fork (**Settings → Actions → General**) and ensure workflows have read/write permissions (`contents: write`, `pull-requests: write`).
4. Go to **Actions → Sync Fork with Upstream** and click **Run workflow** once to test manually.

### Optional PAT (`UPSTREAM_PAT`)

You do **not** need a Personal Access Token for a normal public upstream. Only create a PAT in two cases:

- **Private upstream repository**: needed to fetch `UPSTREAM_REPO`. In `docs/sync-fork.yml.example`, `UPSTREAM_PAT` is scoped strictly to the fetch step and is never used for pushing or printed to logs.
- **Upstream `.github/workflows/` changes**: GitHub's default `GITHUB_TOKEN` cannot push commits that touch workflow files. Either sync those commits manually with Option 0 / local push, or use a dedicated PAT with `workflow` scope.

PAT configuration guidelines:
- **Scopes**: Prefer a Fine-Grained PAT with **Contents: Read-only** on the upstream repository (or Classic PAT with `repo` read; add `workflow` only if you intentionally need automated pushes to `.github/workflows/*`).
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
| **Auth failed** (401 / 403) | Private upstream missing/expired `UPSTREAM_PAT`, insufficient PAT scope, or fork Actions lacks write permission | Verify `UPSTREAM_PAT` secret & expiry for private upstreams; ensure workflow permissions allow `contents: write` and `pull-requests: write` |
| **Missing ref** (`couldn't find remote ref`) | Typo in `UPSTREAM_REPO` or `UPSTREAM_BRANCH` does not exist upstream | Check `UPSTREAM_REPO` (`owner/repo`) and confirm the branch name exists in the upstream repo |
| **Workflow-file refusal** (`refusing to allow a GitHub App to create or update workflow`) | Upstream commit modified `.github/workflows/*`, which `GITHUB_TOKEN` cannot push | Run **Option 0** (`Sync fork` / `gh repo sync`) or push locally from a clone; only grant `workflow` scope if automation is required |
| **Not fast-forward** (`Cannot fast-forward ... History has diverged`) | Your fork's target branch has commits not in upstream; merge commits and force-pushes are disabled | Reconcile locally (`git fetch upstream && git rebase upstream/main`) or align `main` before re-running |
| **Schedule disabled after inactivity** | GitHub automatically disables scheduled workflows after 60 days without repository activity | Open **Actions → Sync Fork with Upstream**, click **Enable workflow**, and run once manually |

### Token Security Rules

- Store tokens **only** in GitHub Repository Secrets (`UPSTREAM_PAT`).
- **Never** paste tokens into chat messages, issues, pull requests, workflow files, or git commits.
- **Revoke immediately** if a token is ever leaked or suspected exposed, then generate a new 90-day token and update the secret.

