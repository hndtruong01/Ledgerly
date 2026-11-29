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

### Option 0 — Built-in GitHub sync (manual updates)

- **GitHub UI**: Open your fork on GitHub and click **Sync fork** → **Update branch**.
- **GitHub CLI**:
  ```bash
  gh repo sync <your-user>/<your-fork> -b main
  ```

> **Vercel Hobby author note**: A fork updated with GitHub's **Sync fork** button (or synced without `UPSTREAM_PAT`) fast-forwards and **keeps the original upstream commit author** on `HEAD`. On **Vercel Hobby**, deployments are blocked if the `HEAD` commit author does not match the Vercel project's GitHub owner — use **Option 1 with Identity Sync (`UPSTREAM_PAT`)** below for automated Vercel Hobby deployments.

### Option 1 — Automated GitHub Actions sync (`.github/workflows/sync-fork.yml`)

The sync workflow is already included in the repository at `.github/workflows/sync-fork.yml` (calling `scripts/sync-preflight.sh` and `scripts/sync-merge.sh`). It is guarded by `github.event.repository.fork == true` (so it runs **only** on forks, never on the original repository), derives `UPSTREAM_REPO` from your fork's parent via `gh api` using `GITHUB_TOKEN`, and never force-pushes:

- **With `UPSTREAM_PAT` (Identity mode — required for Vercel Hobby forks)**: Resolves the PAT owner via GitHub's `/user` API, uses `UPSTREAM_PAT` for checkout, fetch, and push, sets `git user.name` and `user.email` to `<login>` and `<id>+<login>@users.noreply.github.com`, merges with `--no-ff`, prints `HEAD author` and `HEAD committer` in the run log, fails unless both equal the fork owner, and aborts cleanly on merge conflicts.
- **Without `UPSTREAM_PAT` (Default `GITHUB_TOKEN` mode)**: Fetches public upstreams without auth, merges strictly with `git merge --ff-only`, pushes with `GITHUB_TOKEN`, and **keeps the original upstream commit author** on `HEAD` (failing cleanly if histories diverge).

To activate it in your fork (no file copying needed):

1. **First run after workflow updates**: Press **Sync fork** once manually on GitHub (Option 0) whenever `.github/workflows/sync-fork.yml` changes upstream (including the first run after adopting identity sync) so your fork receives the updated workflow file and scripts.
2. Enable GitHub Actions in your fork (**Actions** tab or **Settings → Actions → General**).
3. Under **Settings → Actions → General → Workflow permissions**, select **Read and write permissions** (`contents: write`, `pull-requests: write`). If you switch `TARGET` to `upstream-sync`, also check **Allow GitHub Actions to create and approve pull requests** so `gh pr create` can open the sync PR.
4. For **Vercel Hobby** deployments (or private upstreams), configure secret `UPSTREAM_PAT` as described in **Identity Sync & `UPSTREAM_PAT`** below.
5. Go to **Actions → Sync Fork with Upstream** and click **Run workflow** once to test manually. In identity mode, confirm the job log prints your GitHub login and noreply email as both `HEAD author` and `HEAD committer`.

To switch to `upstream-sync` (or track a different `UPSTREAM_BRANCH`), set repository variables under **Settings → Secrets and variables → Actions → Variables** (`TARGET` = `upstream-sync`, `UPSTREAM_BRANCH` = `<branch>`; both default to `main` when unset). **Never edit `.github/workflows/sync-fork.yml` in a fork** — keep upstream workflow files untouched so sync stays conflict-free.

### Identity Sync for Vercel Hobby & `UPSTREAM_PAT`

On **Vercel Hobby**, Vercel blocks automatic deployments whenever the pushed `HEAD` commit is authored by a different GitHub account (such as the upstream repository owner). Because a fork without `UPSTREAM_PAT` — or one updated with GitHub's **Sync fork** button — preserves the original upstream commit author, Vercel Hobby skips or blocks the deploy.

- **One GitHub account per Vercel account**: Each Vercel Hobby account needs its own GitHub account that owns its own fork and its own `UPSTREAM_PAT`.
- **Create a Classic PAT on the fork owner's own GitHub account**:
  - **Token type**: Classic Personal Access Token *(GitHub fine-grained tokens cannot select another user's personal repository for private upstreams)*.
  - **Scopes**: **`repo`** and **`workflow`** (`repo` enables fork checkout/push and private upstream fetch; `workflow` allows syncing upstream commits that modify `.github/workflows/*`).
  - **Expiry**: **90 days** (rotate before it expires).
  - **Private personal upstream**: Make sure the fork owner is an **accepted collaborator** on the private upstream repository.
  - **Storage**: Save **only** as repository secret `UPSTREAM_PAT` in the fork (**Settings → Secrets and variables → Actions → New repository secret**).
- **How it runs**: `UPSTREAM_PAT` is used for checkout, upstream fetch, and fork push, and is never echoed or printed to logs. The merge commit log outputs `HEAD author: <login> <<id>+<login>@users.noreply.github.com>` and `HEAD committer: <login> <<id>+<login>@users.noreply.github.com>`, verifying both equal the fork owner before pushing.
- **First run after adopting this change**: Press **Sync fork** once manually on GitHub because `.github/workflows/sync-fork.yml` changed upstream.
- **Without `UPSTREAM_PAT`**: Public upstreams still sync automatically via `GITHUB_TOKEN` (`--ff-only`), but `HEAD` keeps the original upstream author (not suitable for Vercel Hobby auto-deploys), and upstream `.github/workflows/*` changes require pressing **Sync fork** manually (Option 0).
- **Failure symptom**: `"could not read Username"` with **exit code 128** during fetch means `UPSTREAM_PAT` is missing, expired, invalid, or lacks collaborator/`repo` access on a private upstream.

### Cron Schedule Reference (UTC)

GitHub Actions `schedule` triggers run in **UTC** (workflow defaults to every 10 minutes with a fast `scripts/sync-preflight.sh` compare check that skips in seconds when `identical` or `ahead` and continues when `behind`, `diverged`, or on API failure):

| Frequency | Cron Expression | Notes |
| --- | --- | --- |
| Every 10 minutes (default) | `*/10 * * * *` | Runs every 10 minutes (`preflight` skips in seconds if `identical` or `ahead`) |
| Hourly | `0 * * * *` | Runs at minute 0 every hour |
| Every 6 hours | `0 */6 * * *` | Runs at 00:00, 06:00, 12:00, 18:00 UTC |
| Daily 02:00 VN (UTC+7) | `0 19 * * *` | 19:00 UTC = 02:00 Asia/Ho_Chi_Minh |

> **Schedule & workflow updates**: GitHub Actions only applies a new `cron` schedule after `.github/workflows/sync-fork.yml` is updated on the fork's default branch. Forks without `UPSTREAM_PAT` (with `workflow` scope) — and any fork pulling this workflow update for the first time — must press **Sync fork** once manually (Option 0).

### Common Errors & Fixes

| Error | Cause | Fix |
| --- | --- | --- |
| **Vercel Hobby deploy blocked (commit author mismatch)** | Fork synced without `UPSTREAM_PAT` or via GitHub's **Sync fork** button, keeping the upstream author on `HEAD`, or the Vercel account is linked to a different GitHub account | Ensure each Vercel Hobby account uses its own GitHub account, save a **Classic PAT (`repo` and `workflow` scopes, 90-day expiry)** from the fork owner's account as secret `UPSTREAM_PAT`, and verify the run log shows the fork owner as both `HEAD author` and `HEAD committer` |
| **Auth failed** (401 / 403, or `"could not read Username"` with exit code `128`) | Missing/expired `UPSTREAM_PAT`, fork owner is not an accepted collaborator on a private upstream, insufficient scopes, fork Actions lacks write permission, or PR creation is disabled for `upstream-sync` | Save a **Classic PAT (`repo` and `workflow` scopes, 90-day expiry)** from the fork owner's account as secret `UPSTREAM_PAT` (and confirm collaborator acceptance on private upstreams). Ensure Actions workflow permissions allow `contents: write`, `pull-requests: write`, and **Allow GitHub Actions to create and approve pull requests** when using `TARGET=upstream-sync` |
| **Missing ref** (`couldn't find remote ref`) | `UPSTREAM_BRANCH` does not exist in the parent upstream repository | Confirm repository variable `UPSTREAM_BRANCH` (**Settings → Secrets and variables → Actions → Variables**, defaults to `main`) matches an existing branch in the parent repo |
| **Workflow-file refusal** (`refusing to allow a GitHub App to create or update workflow` or PAT missing `workflow` scope) | Upstream commit modified `.github/workflows/*` while syncing with `GITHUB_TOKEN` or a PAT without `workflow` scope | Press **Sync fork** once (Option 0), and if using identity mode ensure your Classic `UPSTREAM_PAT` includes both `repo` and `workflow` scopes |
| **Not fast-forward** (`Cannot fast-forward ... History has diverged`) or **Merge conflict** | In default mode (`--ff-only`) histories diverged, or in identity mode (`--no-ff`) upstream and fork edited the same lines (aborted cleanly) | Reconcile locally (`git fetch upstream && git rebase upstream/main` or resolve the conflict) and push before re-running |
| **Schedule disabled after inactivity** | GitHub automatically disables scheduled workflows after 60 days without repository activity | Open **Actions → Sync Fork with Upstream**, click **Enable workflow**, and run once manually |

### Token Security Rules

- Store tokens **only** in GitHub Repository Secrets (`UPSTREAM_PAT`).
- **Never** paste tokens into chat messages, issues, pull requests, workflow files, or git commits.
- **Revoke immediately** if a token is ever leaked or suspected exposed, then generate a new 90-day token and update the secret.

