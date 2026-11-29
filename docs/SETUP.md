# First-Time Self-Host Setup Guide

This guide walks forkers through deploying their own private instance of **Ledgerly**.

> **Security Rule**: `.env` (and `.env.local` / `.env*`) is **never committed** to Git (enforced by `.gitignore`). **Every self-host must generate and keep its own keys, passcodes, database credentials, and tokens** — never reuse or share secrets across deployments.

---

## 1. Fork and Clone

1. Fork this repository into your own GitHub account.
2. Clone your fork locally and install dependencies with `bun`:
   ```bash
   git clone <your-fork-git-remote>
   cd <your-fork-directory>
   bun install
   ```
3. Copy `.env.example` to `.env.local` for local development (leave `.env.example` empty of secrets):
   ```bash
   cp .env.example .env.local
   ```

---

## 2. Environment Variables (Names Only)

Define your own private values for the variables below. Names match `.env.example` exactly — no default or real values are included here.

### Required / Core

- `SITE_PASSCODE` — plain-string site login passcode checked on `/api/auth`.
- `MONGODB_URI` — MongoDB connection string read exclusively by `lib/db/mongo.ts`.
- `MONGODB_DB` — MongoDB database name read exclusively by `lib/db/mongo.ts`.
- `APP_URL` — origin of your hosted Ledgerly deployment.
- `LOGIN_LINK_SECRET` — separate HMAC-SHA256 secret for one-time login links (`scripts/make-login-link.ts`).

### Google Sheets Storage Backend (Optional — Server-Only)

Required only if you use **Sheet** or **Both** storage mode. Both variables live strictly in server environment variables and are never exposed to the browser:

- `SHEETS_WEBAPP_URL` — deployed Google Apps Script web app endpoint.
- `SHEETS_TOKEN` — shared authentication token attached server-side by `POST /api/sheet-store`.

### Optional APIs & Runtime Overrides

- `GEMINI_API_KEY` — optional server-side Gemini API key (`app/api/ai/route.ts` and `lib/db/alerts-digest.ts` both fall back gracefully to static/template output when unset).
- `ETHERSCAN_API_KEY` — optional Etherscan V2 API key for `app/api/explorer/route.ts`.
- `COINGECKO_API_KEY` — optional CoinGecko API key for `app/api/market/route.ts` fallback.
- `FRED_API_KEY` — optional St. Louis Fed FRED API key.
- `NEXT_BUILD_DIR` — optional custom Next.js build output directory (defaults to `.next`).
- `PREVIEW_ORIGIN` — optional iframe preview origin for `SameSite=None; Secure` session cookies.

---

## 3. Connect MongoDB

1. Provision a private MongoDB instance (for example, a dedicated MongoDB Atlas cluster in your own account).
2. Create a database user with a strong, unique password scoped to your Ledgerly database.
3. Lock down **Network Access** (IP allowlist) to your runtime environment. Keep the database strictly private — per `RULES.md`, stores holding secrets must remain private with IP allowlisting and strong credentials.
4. Set `MONGODB_URI` and `MONGODB_DB` in `.env.local` (for local runs) and in your hosting provider's environment variables.
5. Collections (`wallet_addresses`, `wallet_secrets`, `app_settings`, `rate_limits`, `vanity_presets`, `vanity_runs`, `vanity_matches`, `portfolio_daily_snapshots`, `address_book`) and startup indexes are created automatically on first request.

---

## 4. Deploy Google Apps Script Web App (Optional Sheet Storage — Needs Apps Script Source)

Skip this step if you only use MongoDB storage.

> **Status — Source Not Yet Committed**: This repository currently contains only the Next.js proxy and client (`app/api/sheet-store/route.ts`, `lib/sheets/*`) and does **not** include the Google Apps Script `.gs` source file. You must obtain or add the Apps Script `doPost` source matching `POST /api/sheet-store` before completing this step.

1. Create a **private** Google Spreadsheet in your own Google account.
2. Open **Extensions → Apps Script** from the spreadsheet menu.
3. Paste the Apps Script backend source (`doPost` handler implementing the JSON actions sent by `POST /api/sheet-store` and verifying the shared `token` field) into the script editor.
4. Configure your own strong, random token in the script (or Script Properties) and save the exact same value in your server's `SHEETS_TOKEN` environment variable.
5. **Deploy once** (initial deployment):
   - Click **Deploy → New deployment**.
   - Select type: **Web app**.
   - Set **Execute as**: `Me` and **Who has access**: `Anyone` (access is gated inside `doPost` by `SHEETS_TOKEN`).
   - Authorize the script when prompted and copy the resulting Web App deployment endpoint into your server's `SHEETS_WEBAPP_URL` environment variable.
6. **Later code updates — ALWAYS use New version, NEVER New deployment**:
   - Click **Deploy → Manage deployments** → click the **Edit** (pencil) icon on your existing deployment.
   - Change **Version** to **New version** and click **Deploy**.
   - **Never** click **New deployment** for updates: doing so creates a brand-new deployment endpoint and breaks `SHEETS_WEBAPP_URL` until you update every environment.

---

## 5. Deploy on Vercel

> **Vercel Hobby account rule**: Each Vercel Hobby account needs its own GitHub account owning its own fork. Vercel Hobby blocks automatic deployments when the pushed `HEAD` commit is authored by someone other than that fork owner (see **Step 6 — Identity Sync** below).

1. In the Vercel dashboard (connected to your own GitHub account), click **Add New → Project** and import your forked GitHub repository.
2. Confirm Framework Preset is **Next.js** and install/build commands use `bun`.
3. Open **Project Settings → Environment Variables** and enter your own private values for each required variable from Step 2 (select **Production** and **Preview** scopes as appropriate).
4. Trigger your initial deployment.
5. Once Vercel assigns your deployment domain, set `APP_URL` in **Environment Variables** to your deployment origin and redeploy so auth links and redirects match your host.

---

## 6. Enable GitHub Actions for Fork Sync (and Vercel Hobby Identity Sync)

The sync workflow is already included at `.github/workflows/sync-fork.yml` (runs only on forks via `github.event.repository.fork == true`, derives the parent upstream repository automatically, and never force-pushes):

- **Why Vercel Hobby needs Identity Sync**: Vercel Hobby only auto-deploys pushes whose `HEAD` commit author matches the fork owner's GitHub account. A fork synced **without `UPSTREAM_PAT`**, or updated with GitHub's **Sync fork** button, fast-forwards and **keeps the original upstream commit author** — which causes Vercel Hobby to block the deployment.
- **One GitHub account per Vercel account**: Each Vercel Hobby account must use its own GitHub account, its own fork, and its own `UPSTREAM_PAT`.

Setup steps:

1. **First run after workflow changes**: Press **Sync fork** once manually on GitHub whenever `.github/workflows/sync-fork.yml` changes upstream (including right after adopting identity sync) so your fork receives the updated workflow file and scripts (`scripts/sync-preflight.sh`, `scripts/sync-merge.sh`).
2. Enable GitHub Actions in your fork (**Actions** tab or **Settings → Actions → General**).
3. Open **Settings → Actions → General → Workflow permissions**, enable **Read and write permissions** (`contents: write`, `pull-requests: write`), and if you switch `TARGET` to `upstream-sync`, also check **Allow GitHub Actions to create and approve pull requests** so `gh pr create` can open the sync PR.
4. *(Optional)* To switch `TARGET` to `upstream-sync` or change `UPSTREAM_BRANCH` (both default to `main`), set them under **Settings → Secrets and variables → Actions → Variables**. **Never edit `.github/workflows/sync-fork.yml` in a fork**.
5. **Configure Identity Sync (`UPSTREAM_PAT`)** *(required for Vercel Hobby forks and for private upstreams)*:
   - Create a **Classic Personal Access Token (PAT)** on the **fork owner's own GitHub account** with **`repo`** and **`workflow`** scopes and a **90-day** expiration (rotate before expiry).
   - If the parent upstream is a **private personal repository**, ensure the fork owner is an **accepted collaborator** on the upstream repo *(fine-grained tokens cannot select another user's personal repo)*.
   - Save the token **only** as repository secret `UPSTREAM_PAT` (**Settings → Secrets and variables → Actions → Secrets**).
   - When `UPSTREAM_PAT` is set, the workflow uses it for checkout, fetch, and push (never printing it to logs), resolves the owner via GitHub's `/user` API, merges with `--no-ff` under `<login>` and `<id>+<login>@users.noreply.github.com`, and aborts cleanly on conflicts.
   - Without `UPSTREAM_PAT`, the workflow falls back to `GITHUB_TOKEN` fast-forward-only sync (which keeps the original upstream author and cannot push workflow-file changes).
   - If fetch fails with `"could not read Username"` and **exit code 128**, `UPSTREAM_PAT` is missing, expired, invalid, or lacks collaborator/`repo` access on a private upstream.
6. Open **Actions → Sync Fork with Upstream** and click **Run workflow** once manually. When `UPSTREAM_PAT` is set and new upstream commits are merged, confirm the job log prints your GitHub login and noreply email as both **`HEAD author`** and **`HEAD committer`**.
7. See **Keep your fork in sync** in [`README.md`](../README.md#keep-your-fork-in-sync) for cron schedules and troubleshooting.

---

## 7. First-Run Checklist

- [ ] `git status` confirms no `.env` or `.env.local` file is tracked or staged.
- [ ] Every secret (`SITE_PASSCODE`, `LOGIN_LINK_SECRET`, `MONGODB_URI`, `SHEETS_TOKEN`, API keys) was generated freshly for this self-host.
- [ ] Opening your deployed app redirects to `/login` and unlocks with your `SITE_PASSCODE`.
- [ ] Adding a test watch-only wallet persists across a full page reload (MongoDB connected).
- [ ] *(If Sheet storage is configured)* Opening the **Storage** popover and running **Sheet self-test** completes with **PASS** across all steps.
- [ ] MongoDB network access / IP allowlist and Google Spreadsheet sharing are set to private.
- [ ] The **Sync Fork with Upstream** workflow ran successfully once via manual dispatch (and for Vercel Hobby forks with `UPSTREAM_PAT`, the log shows the fork owner as both `HEAD author` and `HEAD committer`).
