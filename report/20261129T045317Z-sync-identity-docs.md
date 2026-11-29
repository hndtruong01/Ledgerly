# Sync Identity Docs Report (`20261129T045317Z`)

## Changed Files & SHA-256

```text
$ sha256sum README.md docs/SETUP.md; echo EXIT:$?
a1fbfd10d65f3355dc7a4560710a6998bc0aff170d879f63d9e1eb79289349e6  README.md
3063d1d277135279c22d5b61572f502a455994a00bf188ce21cbe77a53a4e907  docs/SETUP.md
EXIT:0
```

## Unified Diff: `README.md`

```diff
--- a/README.md
+++ b/README.md
@@ -15,7 +15,7 @@
 
 ## Keep your fork in sync
 
-### Option 0 — Built-in GitHub sync (recommended for manual updates)
+### Option 0 — Built-in GitHub sync (manual updates)
 
 - **GitHub UI**: Open your fork on GitHub and click **Sync fork** → **Update branch**.
 - **GitHub CLI**:
@@ -23,52 +23,63 @@
   gh repo sync <your-user>/<your-fork> -b main
   ```
 
-### Option 1 — Automated GitHub Actions sync (`.github/workflows/sync-fork.yml`)
-
-The sync workflow is already included in the repository at `.github/workflows/sync-fork.yml`. It is guarded by `github.event.repository.fork == true` (so it runs **only** on forks, never on the original repository), automatically derives `UPSTREAM_REPO` from your fork's parent via `gh api` using `GITHUB_TOKEN`, fetches public upstreams without auth, merges strictly with `git merge --ff-only` (never creating merge commits or force-pushing), and fails cleanly if histories diverge.
-
-To activate it in your fork (no file copying needed):
+> **Vercel Hobby author note**: A fork updated with GitHub's **Sync fork** button (or synced without `UPSTREAM_PAT`) fast-forwards and **keeps the original upstream commit author** on `HEAD`. On **Vercel Hobby**, deployments are blocked if the `HEAD` commit author does not match the Vercel project's GitHub owner — use **Option 1 with Identity Sync (`UPSTREAM_PAT`)** below for automated Vercel Hobby deployments.
 
-1. Enable GitHub Actions in your fork (**Actions** tab or **Settings → Actions → General**).
-2. Under **Settings → Actions → General → Workflow permissions**, select **Read and write permissions** (`contents: write`, `pull-requests: write`). If you switch `TARGET` to `upstream-sync`, also check **Allow GitHub Actions to create and approve pull requests** so `gh pr create` can open the sync PR.
-3. Go to **Actions → Sync Fork with Upstream** and click **Run workflow** once to test manually.
-
-To switch to `upstream-sync` (or track a different `UPSTREAM_BRANCH`), set repository variables under **Settings → Secrets and variables → Actions → Variables** (`TARGET` = `upstream-sync`, `UPSTREAM_BRANCH` = `<branch>`; both default to `main` when unset). **Never edit `.github/workflows/sync-fork.yml` in a fork** — committing local workflow edits diverges your branch from upstream and breaks fast-forward sync.
+### Option 1 — Automated GitHub Actions sync (`.github/workflows/sync-fork.yml`)
 
-### Optional PAT (`UPSTREAM_PAT`)
+The sync workflow is already included in the repository at `.github/workflows/sync-fork.yml` (calling `scripts/sync-preflight.sh` and `scripts/sync-merge.sh`). It is guarded by `github.event.repository.fork == true` (so it runs **only** on forks, never on the original repository), derives `UPSTREAM_REPO` from your fork's parent via `gh api` using `GITHUB_TOKEN`, and never force-pushes:
 
-You do **not** need a Personal Access Token for a normal public upstream. `UPSTREAM_PAT` is **only** for fetching a **private upstream repository**. In `.github/workflows/sync-fork.yml`, `UPSTREAM_PAT` is scoped strictly to the fetch step and is **never** used for pushing or printed to logs (pushes always use `GITHUB_TOKEN`).
+- **With `UPSTREAM_PAT` (Identity mode — required for Vercel Hobby forks)**: Resolves the PAT owner via GitHub's `/user` API, uses `UPSTREAM_PAT` for checkout, fetch, and push, sets `git user.name` and `user.email` to `<login>` and `<id>+<login>@users.noreply.github.com`, merges with `--no-ff`, prints `HEAD author` and `HEAD committer` in the run log, fails unless both equal the fork owner, and aborts cleanly on merge conflicts.
+- **Without `UPSTREAM_PAT` (Default `GITHUB_TOKEN` mode)**: Fetches public upstreams without auth, merges strictly with `git merge --ff-only`, pushes with `GITHUB_TOKEN`, and **keeps the original upstream commit author** on `HEAD` (failing cleanly if histories diverge).
 
-> **Upstream `.github/workflows/` changes**: Because `.github/workflows/sync-fork.yml` always pushes with `GITHUB_TOKEN` (never a PAT), GitHub refuses automated pushes that modify workflow files. Sync those commits manually using **Option 0** (`Sync fork` / `gh repo sync`) or push from a local clone.
+To activate it in your fork (no file copying needed):
 
-PAT configuration guidelines (private upstream fetch only):
-- **Private personal upstream (user-owned repo)**: Create a **Classic PAT** with **`repo` scope** on the **forker's own GitHub account**, and make sure the forker is an **accepted collaborator** on the private upstream repository. *(GitHub fine-grained tokens cannot select another user's personal repository.)*
-- **Organization-owned private upstream**: You may use a **Fine-Grained PAT** with **Contents: Read-only** on the upstream organization repository (or a Classic PAT with `repo` scope).
-- **Expiry**: Set a **90-day** expiration and rotate before it expires.
-- **Storage**: Save **only** as repository secret `UPSTREAM_PAT` in the fork (**Settings → Secrets and variables → Actions → New repository secret**).
-- **Failure symptom**: `"could not read Username"` with **exit code 128** during fetch means `UPSTREAM_PAT` is missing, expired, invalid, lacks collaborator/`repo` access on the private upstream.
+1. **First run after workflow updates**: Press **Sync fork** once manually on GitHub (Option 0) whenever `.github/workflows/sync-fork.yml` changes upstream (including the first run after adopting identity sync) so your fork receives the updated workflow file and scripts.
+2. Enable GitHub Actions in your fork (**Actions** tab or **Settings → Actions → General**).
+3. Under **Settings → Actions → General → Workflow permissions**, select **Read and write permissions** (`contents: write`, `pull-requests: write`). If you switch `TARGET` to `upstream-sync`, also check **Allow GitHub Actions to create and approve pull requests** so `gh pr create` can open the sync PR.
+4. For **Vercel Hobby** deployments (or private upstreams), configure secret `UPSTREAM_PAT` as described in **Identity Sync & `UPSTREAM_PAT`** below.
+5. Go to **Actions → Sync Fork with Upstream** and click **Run workflow** once to test manually. In identity mode, confirm the job log prints your GitHub login and noreply email as both `HEAD author` and `HEAD committer`.
+
+To switch to `upstream-sync` (or track a different `UPSTREAM_BRANCH`), set repository variables under **Settings → Secrets and variables → Actions → Variables** (`TARGET` = `upstream-sync`, `UPSTREAM_BRANCH` = `<branch>`; both default to `main` when unset). **Never edit `.github/workflows/sync-fork.yml` in a fork** — keep upstream workflow files untouched so sync stays conflict-free.
+
+### Identity Sync for Vercel Hobby & `UPSTREAM_PAT`
+
+On **Vercel Hobby**, Vercel blocks automatic deployments whenever the pushed `HEAD` commit is authored by a different GitHub account (such as the upstream repository owner). Because a fork without `UPSTREAM_PAT` — or one updated with GitHub's **Sync fork** button — preserves the original upstream commit author, Vercel Hobby skips or blocks the deploy.
+
+- **One GitHub account per Vercel account**: Each Vercel Hobby account needs its own GitHub account that owns its own fork and its own `UPSTREAM_PAT`.
+- **Create a Classic PAT on the fork owner's own GitHub account**:
+  - **Token type**: Classic Personal Access Token *(GitHub fine-grained tokens cannot select another user's personal repository for private upstreams)*.
+  - **Scopes**: **`repo`** and **`workflow`** (`repo` enables fork checkout/push and private upstream fetch; `workflow` allows syncing upstream commits that modify `.github/workflows/*`).
+  - **Expiry**: **90 days** (rotate before it expires).
+  - **Private personal upstream**: Make sure the fork owner is an **accepted collaborator** on the private upstream repository.
+  - **Storage**: Save **only** as repository secret `UPSTREAM_PAT` in the fork (**Settings → Secrets and variables → Actions → New repository secret**).
+- **How it runs**: `UPSTREAM_PAT` is used for checkout, upstream fetch, and fork push, and is never echoed or printed to logs. The merge commit log outputs `HEAD author: <login> <<id>+<login>@users.noreply.github.com>` and `HEAD committer: <login> <<id>+<login>@users.noreply.github.com>`, verifying both equal the fork owner before pushing.
+- **First run after adopting this change**: Press **Sync fork** once manually on GitHub because `.github/workflows/sync-fork.yml` changed upstream.
+- **Without `UPSTREAM_PAT`**: Public upstreams still sync automatically via `GITHUB_TOKEN` (`--ff-only`), but `HEAD` keeps the original upstream author (not suitable for Vercel Hobby auto-deploys), and upstream `.github/workflows/*` changes require pressing **Sync fork** manually (Option 0).
+- **Failure symptom**: `"could not read Username"` with **exit code 128** during fetch means `UPSTREAM_PAT` is missing, expired, invalid, or lacks collaborator/`repo` access on a private upstream.
 
 ### Cron Schedule Reference (UTC)
 
-GitHub Actions `schedule` triggers run in **UTC** (workflow defaults to every 10 minutes with a fast preflight SHA check that exits in seconds when no new upstream commits exist):
+GitHub Actions `schedule` triggers run in **UTC** (workflow defaults to every 10 minutes with a fast `scripts/sync-preflight.sh` compare check that skips in seconds when `identical` or `ahead` and continues when `behind`, `diverged`, or on API failure):
 
 | Frequency | Cron Expression | Notes |
 | --- | --- | --- |
-| Every 10 minutes (default) | `*/10 * * * *` | Runs every 10 minutes (`preflight` skips in seconds if up to date) |
+| Every 10 minutes (default) | `*/10 * * * *` | Runs every 10 minutes (`preflight` skips in seconds if `identical` or `ahead`) |
 | Hourly | `0 * * * *` | Runs at minute 0 every hour |
 | Every 6 hours | `0 */6 * * *` | Runs at 00:00, 06:00, 12:00, 18:00 UTC |
 | Daily 02:00 VN (UTC+7) | `0 19 * * *` | 19:00 UTC = 02:00 Asia/Ho_Chi_Minh |
 
-> **Schedule updates require one manual sync**: Because GitHub Actions only applies a new `cron` schedule after `.github/workflows/sync-fork.yml` is updated on the fork's default branch (and `GITHUB_TOKEN` cannot push workflow-file changes), changing the schedule upstream requires forkers to press **Sync fork** once manually (Option 0).
+> **Schedule & workflow updates**: GitHub Actions only applies a new `cron` schedule after `.github/workflows/sync-fork.yml` is updated on the fork's default branch. Forks without `UPSTREAM_PAT` (with `workflow` scope) — and any fork pulling this workflow update for the first time — must press **Sync fork** once manually (Option 0).
 
 ### Common Errors & Fixes
 
 | Error | Cause | Fix |
 | --- | --- | --- |
-| **Auth failed** (401 / 403, or `"could not read Username"` with exit code `128`) | Private upstream missing/expired `UPSTREAM_PAT`, forker is not an accepted collaborator, fine-grained PAT used against another user's personal repo, insufficient scope, fork Actions lacks write permission, or PR creation is disabled for `upstream-sync` | For a personal private upstream, confirm the forker is an accepted collaborator and save a **Classic PAT (`repo` scope, 90-day expiry)** on the forker's account as secret `UPSTREAM_PAT` (use a Fine-Grained PAT `Contents: Read-only` only for org-owned upstreams). Ensure Actions workflow permissions allow `contents: write`, `pull-requests: write`, and **Allow GitHub Actions to create and approve pull requests** when using `TARGET=upstream-sync` |
+| **Vercel Hobby deploy blocked (commit author mismatch)** | Fork synced without `UPSTREAM_PAT` or via GitHub's **Sync fork** button, keeping the upstream author on `HEAD`, or the Vercel account is linked to a different GitHub account | Ensure each Vercel Hobby account uses its own GitHub account, save a **Classic PAT (`repo` and `workflow` scopes, 90-day expiry)** from the fork owner's account as secret `UPSTREAM_PAT`, and verify the run log shows the fork owner as both `HEAD author` and `HEAD committer` |
+| **Auth failed** (401 / 403, or `"could not read Username"` with exit code `128`) | Missing/expired `UPSTREAM_PAT`, fork owner is not an accepted collaborator on a private upstream, insufficient scopes, fork Actions lacks write permission, or PR creation is disabled for `upstream-sync` | Save a **Classic PAT (`repo` and `workflow` scopes, 90-day expiry)** from the fork owner's account as secret `UPSTREAM_PAT` (and confirm collaborator acceptance on private upstreams). Ensure Actions workflow permissions allow `contents: write`, `pull-requests: write`, and **Allow GitHub Actions to create and approve pull requests** when using `TARGET=upstream-sync` |
 | **Missing ref** (`couldn't find remote ref`) | `UPSTREAM_BRANCH` does not exist in the parent upstream repository | Confirm repository variable `UPSTREAM_BRANCH` (**Settings → Secrets and variables → Actions → Variables**, defaults to `main`) matches an existing branch in the parent repo |
-| **Workflow-file refusal** (`refusing to allow a GitHub App to create or update workflow`) | Upstream commit modified `.github/workflows/*`, which `GITHUB_TOKEN` cannot push (the sync workflow never pushes with a PAT) | Run **Option 0** (`Sync fork` / `gh repo sync`) or push locally from a clone |
-| **Not fast-forward** (`Cannot fast-forward ... History has diverged`) | Your fork's target branch has commits not in upstream; merge commits and force-pushes are disabled | Reconcile locally (`git fetch upstream && git rebase upstream/main`) or align `main` before re-running |
+| **Workflow-file refusal** (`refusing to allow a GitHub App to create or update workflow` or PAT missing `workflow` scope) | Upstream commit modified `.github/workflows/*` while syncing with `GITHUB_TOKEN` or a PAT without `workflow` scope | Press **Sync fork** once (Option 0), and if using identity mode ensure your Classic `UPSTREAM_PAT` includes both `repo` and `workflow` scopes |
+| **Not fast-forward** (`Cannot fast-forward ... History has diverged`) or **Merge conflict** | In default mode (`--ff-only`) histories diverged, or in identity mode (`--no-ff`) upstream and fork edited the same lines (aborted cleanly) | Reconcile locally (`git fetch upstream && git rebase upstream/main` or resolve the conflict) and push before re-running |
 | **Schedule disabled after inactivity** | GitHub automatically disables scheduled workflows after 60 days without repository activity | Open **Actions → Sync Fork with Upstream**, click **Enable workflow**, and run once manually |
 
 ### Token Security Rules
```

## Unified Diff: `docs/SETUP.md`

```diff
--- a/docs/SETUP.md
+++ b/docs/SETUP.md
@@ -86,7 +86,9 @@
 
 ## 5. Deploy on Vercel
 
-1. In the Vercel dashboard, click **Add New → Project** and import your forked GitHub repository.
+> **Vercel Hobby account rule**: Each Vercel Hobby account needs its own GitHub account owning its own fork. Vercel Hobby blocks automatic deployments when the pushed `HEAD` commit is authored by someone other than that fork owner (see **Step 6 — Identity Sync** below).
+
+1. In the Vercel dashboard (connected to your own GitHub account), click **Add New → Project** and import your forked GitHub repository.
 2. Confirm Framework Preset is **Next.js** and install/build commands use `bun`.
 3. Open **Project Settings → Environment Variables** and enter your own private values for each required variable from Step 2 (select **Production** and **Preview** scopes as appropriate).
 4. Trigger your initial deployment.
@@ -94,16 +96,28 @@
 
 ---
 
-## 6. Enable GitHub Actions for Fork Sync
+## 6. Enable GitHub Actions for Fork Sync (and Vercel Hobby Identity Sync)
+
+The sync workflow is already included at `.github/workflows/sync-fork.yml` (runs only on forks via `github.event.repository.fork == true`, derives the parent upstream repository automatically, and never force-pushes):
+
+- **Why Vercel Hobby needs Identity Sync**: Vercel Hobby only auto-deploys pushes whose `HEAD` commit author matches the fork owner's GitHub account. A fork synced **without `UPSTREAM_PAT`**, or updated with GitHub's **Sync fork** button, fast-forwards and **keeps the original upstream commit author** — which causes Vercel Hobby to block the deployment.
+- **One GitHub account per Vercel account**: Each Vercel Hobby account must use its own GitHub account, its own fork, and its own `UPSTREAM_PAT`.
 
-The fast-forward-only sync workflow is already included at `.github/workflows/sync-fork.yml` (runs only on forks via `github.event.repository.fork == true` and derives the parent upstream repository automatically):
+Setup steps:
 
-1. Enable GitHub Actions in your fork (**Actions** tab or **Settings → Actions → General**).
-2. Open **Settings → Actions → General → Workflow permissions**, enable **Read and write permissions** (`contents: write`, `pull-requests: write`), and if you switch `TARGET` to `upstream-sync`, also check **Allow GitHub Actions to create and approve pull requests** so `gh pr create` can open the sync PR.
-3. *(Optional)* To switch `TARGET` to `upstream-sync` or change `UPSTREAM_BRANCH` (both default to `main`), set them under **Settings → Secrets and variables → Actions → Variables**. **Never edit `.github/workflows/sync-fork.yml` in a fork** (local edits diverge history and break fast-forward sync).
-4. *(Private upstream only)* Public upstreams need no token. If the parent upstream is a **private personal repository**, ensure the forker is an **accepted collaborator**, create a **Classic PAT** with **`repo` scope** and a **90-day** expiry on the **forker's account** (fine-grained tokens cannot select another user's personal repo), and save it **only** as repository secret `UPSTREAM_PAT` (**Settings → Secrets and variables → Actions → Secrets**). For an **organization-owned** private upstream, a **Fine-Grained PAT** (`Contents: Read-only`, 90-day expiry) also works. If fetch fails with `"could not read Username"` and **exit code 128**, `UPSTREAM_PAT` is missing, invalid, or lacks private upstream access.
-5. Open **Actions → Sync Fork with Upstream** and click **Run workflow** once manually. *(Note: whenever upstream changes the workflow `cron` schedule, press **Sync fork** once manually in GitHub because `GITHUB_TOKEN` cannot push workflow-file updates.)*
-6. See **Keep your fork in sync** in [`README.md`](../README.md#keep-your-fork-in-sync) for cron schedules and troubleshooting.
+1. **First run after workflow changes**: Press **Sync fork** once manually on GitHub whenever `.github/workflows/sync-fork.yml` changes upstream (including right after adopting identity sync) so your fork receives the updated workflow file and scripts (`scripts/sync-preflight.sh`, `scripts/sync-merge.sh`).
+2. Enable GitHub Actions in your fork (**Actions** tab or **Settings → Actions → General**).
+3. Open **Settings → Actions → General → Workflow permissions**, enable **Read and write permissions** (`contents: write`, `pull-requests: write`), and if you switch `TARGET` to `upstream-sync`, also check **Allow GitHub Actions to create and approve pull requests** so `gh pr create` can open the sync PR.
+4. *(Optional)* To switch `TARGET` to `upstream-sync` or change `UPSTREAM_BRANCH` (both default to `main`), set them under **Settings → Secrets and variables → Actions → Variables**. **Never edit `.github/workflows/sync-fork.yml` in a fork**.
+5. **Configure Identity Sync (`UPSTREAM_PAT`)** *(required for Vercel Hobby forks and for private upstreams)*:
+   - Create a **Classic Personal Access Token (PAT)** on the **fork owner's own GitHub account** with **`repo`** and **`workflow`** scopes and a **90-day** expiration (rotate before expiry).
+   - If the parent upstream is a **private personal repository**, ensure the fork owner is an **accepted collaborator** on the upstream repo *(fine-grained tokens cannot select another user's personal repo)*.
+   - Save the token **only** as repository secret `UPSTREAM_PAT` (**Settings → Secrets and variables → Actions → Secrets**).
+   - When `UPSTREAM_PAT` is set, the workflow uses it for checkout, fetch, and push (never printing it to logs), resolves the owner via GitHub's `/user` API, merges with `--no-ff` under `<login>` and `<id>+<login>@users.noreply.github.com`, and aborts cleanly on conflicts.
+   - Without `UPSTREAM_PAT`, the workflow falls back to `GITHUB_TOKEN` fast-forward-only sync (which keeps the original upstream author and cannot push workflow-file changes).
+   - If fetch fails with `"could not read Username"` and **exit code 128**, `UPSTREAM_PAT` is missing, expired, invalid, or lacks collaborator/`repo` access on a private upstream.
+6. Open **Actions → Sync Fork with Upstream** and click **Run workflow** once manually. When `UPSTREAM_PAT` is set and new upstream commits are merged, confirm the job log prints your GitHub login and noreply email as both **`HEAD author`** and **`HEAD committer`**.
+7. See **Keep your fork in sync** in [`README.md`](../README.md#keep-your-fork-in-sync) for cron schedules and troubleshooting.
 
 ---
 
@@ -115,4 +129,4 @@
 - [ ] Adding a test watch-only wallet persists across a full page reload (MongoDB connected).
 - [ ] *(If Sheet storage is configured)* Opening the **Storage** popover and running **Sheet self-test** completes with **PASS** across all steps.
 - [ ] MongoDB network access / IP allowlist and Google Spreadsheet sharing are set to private.
-- [ ] The **Sync Fork with Upstream** workflow ran successfully once via manual dispatch.
+- [ ] The **Sync Fork with Upstream** workflow ran successfully once via manual dispatch (and for Vercel Hobby forks with `UPSTREAM_PAT`, the log shows the fork owner as both `HEAD author` and `HEAD committer`).
```

## Grep Proof: No Token Strings & No Stale Claims

`grep` exit code `1` confirms zero matches in both files:

```text
$ grep -rnE 'ghp_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+|gh[ousr]_[A-Za-z0-9_]+|AIza[0-9A-Za-z_-]{20,}|AKIA[0-9A-Z]{16}|mongodb\+srv://|script\.google\.com/macros/s/' README.md docs/SETUP.md; echo EXIT:$?
EXIT:1

$ grep -rniE 'never\*\*? used for pushing|never pushes with a PAT|scoped strictly to the fetch|pushes always use `GITHUB_TOKEN`|always pushes with `GITHUB_TOKEN`' README.md docs/SETUP.md; echo EXIT:$?
EXIT:1
```
