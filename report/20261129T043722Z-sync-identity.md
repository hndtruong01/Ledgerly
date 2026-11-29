# Sync Identity Mode Report (`20261129T043722Z`)

## Changed Files, Line Counts, and SHA-256

```text
$ wc -l .github/workflows/sync-fork.yml scripts/sync-merge.sh; echo EXIT:$?
  151 .github/workflows/sync-fork.yml
  137 scripts/sync-merge.sh
  288 total
EXIT:0

$ sha256sum .github/workflows/sync-fork.yml scripts/sync-merge.sh; echo EXIT:$?
48b767721c2ead5a427cbc71eeb26f4a5c7f041d5165f30c110283cccd732995  .github/workflows/sync-fork.yml
5aa09def260a4e9369b4b7bc3975b4d790f2900934a6aca9736b2694a3c13810  scripts/sync-merge.sh
EXIT:0
```

## Unified Diff

```diff
--- a/.github/workflows/sync-fork.yml
+++ b/.github/workflows/sync-fork.yml
@@ -5,10 +5,12 @@
 #   - Runs ONLY on forks (`github.event.repository.fork == true`), never on the original repo.
 #   - Derives UPSTREAM_REPO from the fork's parent via `gh api` using GITHUB_TOKEN.
 #   - Syncs on a 10-minute schedule or manual workflow_dispatch.
-#   - Uses GITHUB_TOKEN by default; public upstreams are fetched without any auth header.
-#   - Fast-forward only (`git merge --ff-only`). Never creates merge commits or force-pushes.
+#   - Without UPSTREAM_PAT: uses GITHUB_TOKEN, fetches public upstreams with zero auth,
+#     and merges fast-forward only (`git merge --ff-only`). Never force-pushes.
+#   - With UPSTREAM_PAT (identity mode): resolves the PAT owner via GitHub /user API,
+#     uses UPSTREAM_PAT for checkout/fetch/push, merges with `--no-ff` authored and
+#     committed as the owner (`<id>+<login>@users.noreply.github.com`), and verifies HEAD.
 #   - If TARGET is `upstream-sync`, pushes that branch and opens a PR into `main` via `gh`.
-#   - Optional secret UPSTREAM_PAT is used ONLY to fetch a private upstream, never for pushing.
 
 name: Sync Fork with Upstream
 
@@ -31,7 +33,7 @@
     runs-on: ubuntu-latest
     env:
       UPSTREAM_BRANCH: ${{ vars.UPSTREAM_BRANCH || 'main' }}
-      # Target branch in this fork: 'main' (direct fast-forward) or 'upstream-sync' (push + PR).
+      # Target branch in this fork: 'main' (direct sync) or 'upstream-sync' (push + PR).
       TARGET: ${{ vars.TARGET || 'main' }}
     steps:
       - name: Preflight — resolve parent and compare SHAs
@@ -82,15 +84,14 @@
         with:
           ref: main
           fetch-depth: 0
-          token: ${{ secrets.GITHUB_TOKEN }}
+          token: ${{ secrets.UPSTREAM_PAT || secrets.GITHUB_TOKEN }}
 
       - name: Fetch upstream branch
         if: steps.preflight.outputs.skip != 'true'
         shell: bash
         env:
           UPSTREAM_REPO: ${{ steps.preflight.outputs.upstream_repo }}
-          # Optional: set repository secret UPSTREAM_PAT only when the parent upstream repo is private.
-          # Scoped to this fetch step only; never exposed to push or PR steps.
+          # Optional: set repository secret UPSTREAM_PAT for private upstreams and/or identity mode.
           UPSTREAM_PAT: ${{ secrets.UPSTREAM_PAT }}
         run: |
           set -euo pipefail
@@ -100,7 +101,7 @@
           if [[ -n "${UPSTREAM_PAT:-}" ]]; then
             AUTH_HEADER="$(printf 'x-access-token:%s' "${UPSTREAM_PAT}" | base64 | tr -d '\n')"
             unset UPSTREAM_PAT
-            # Reset actions/checkout's GITHUB_TOKEN extraheader before supplying UPSTREAM_PAT for fetch only.
+            # Reset actions/checkout's extraheader before supplying UPSTREAM_PAT for upstream fetch.
             git \
               -c "http.https://github.com/.extraheader=" \
               -c "http.https://github.com/.extraheader=AUTHORIZATION: basic ${AUTH_HEADER}" \
@@ -114,45 +115,14 @@
 
           git update-ref refs/remotes/upstream-sync/fetched FETCH_HEAD
 
-      - name: Fast-forward target branch and push
+      - name: Merge target branch and push
         id: sync
         if: steps.preflight.outputs.skip != 'true'
         shell: bash
         env:
           UPSTREAM_REPO: ${{ steps.preflight.outputs.upstream_repo }}
-        run: |
-          set -euo pipefail
-          UPSTREAM_SHA="$(git rev-parse refs/remotes/upstream-sync/fetched)"
-
-          if [[ "${TARGET}" == "upstream-sync" ]]; then
-            if git ls-remote --exit-code --heads origin upstream-sync >/dev/null 2>&1; then
-              git fetch --no-tags --quiet origin upstream-sync
-              git checkout -B upstream-sync FETCH_HEAD
-            else
-              git checkout -B upstream-sync main
-            fi
-          else
-            git checkout main
-          fi
-
-          BEFORE_SHA="$(git rev-parse HEAD)"
-          if ! git merge --ff-only "${UPSTREAM_SHA}"; then
-            echo "::error::Cannot fast-forward '${TARGET}' to ${UPSTREAM_REPO}@${UPSTREAM_BRANCH}." >&2
-            echo "::error::History has diverged. Merge commits and force-pushes are disabled; reconcile manually." >&2
-            exit 1
-          fi
-
-          AFTER_SHA="$(git rev-parse HEAD)"
-          if [[ "${BEFORE_SHA}" == "${AFTER_SHA}" ]]; then
-            echo "Branch '${TARGET}' is already up to date with ${UPSTREAM_REPO}@${UPSTREAM_BRANCH} (${AFTER_SHA})."
-            echo "changed=false" >> "${GITHUB_OUTPUT}"
-            exit 0
-          fi
-
-          # Push uses actions/checkout's GITHUB_TOKEN only; never force-pushes.
-          git push origin "HEAD:refs/heads/${TARGET}"
-          echo "changed=true" >> "${GITHUB_OUTPUT}"
-          echo "upstream_sha=${UPSTREAM_SHA}" >> "${GITHUB_OUTPUT}"
+          UPSTREAM_PAT: ${{ secrets.UPSTREAM_PAT }}
+        run: bash scripts/sync-merge.sh
 
       - name: Open pull request for upstream-sync
         if: steps.preflight.outputs.skip != 'true' && env.TARGET == 'upstream-sync'
@@ -178,4 +148,4 @@
             --base main \
             --head upstream-sync \
             --title "Sync upstream (${UPSTREAM_REPO}@${UPSTREAM_BRANCH})" \
-            --body "Fast-forward sync from \`${UPSTREAM_REPO}@${UPSTREAM_BRANCH}\` (${AHEAD_COUNT} commit(s) ahead of \`main\`)."
+            --body "Upstream sync from \`${UPSTREAM_REPO}@${UPSTREAM_BRANCH}\` (${AHEAD_COUNT} commit(s) ahead of \`main\`)."
--- /dev/null
+++ b/scripts/sync-merge.sh
@@ -0,0 +1,137 @@
+#!/usr/bin/env bash
+# scripts/sync-merge.sh — Merge fetched upstream ref into TARGET (identity --no-ff with UPSTREAM_PAT, or ff-only with GITHUB_TOKEN).
+set -euo pipefail
+set +x
+
+AUTH_HEADER=""
+cleanup() {
+  unset UPSTREAM_PAT AUTH_HEADER 2>/dev/null || true
+}
+trap cleanup EXIT
+
+write_output() {
+  local key="$1"
+  local value="$2"
+  if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
+    printf '%s=%s\n' "${key}" "${value}" >> "${GITHUB_OUTPUT}"
+  fi
+}
+
+TARGET="${TARGET:-main}"
+UPSTREAM_BRANCH="${UPSTREAM_BRANCH:-main}"
+UPSTREAM_REPO="${UPSTREAM_REPO:-}"
+
+if [[ "${TARGET}" != "main" && "${TARGET}" != "upstream-sync" ]]; then
+  echo "::error::Invalid TARGET '${TARGET}'. Allowed values: 'main' or 'upstream-sync'." >&2
+  exit 1
+fi
+
+if [[ -z "${UPSTREAM_REPO}" ]]; then
+  echo "::error::UPSTREAM_REPO must be set." >&2
+  exit 1
+fi
+
+UPSTREAM_SHA="$(git rev-parse refs/remotes/upstream-sync/fetched)"
+IDENTITY_MODE="false"
+OWNER_LOGIN=""
+OWNER_EMAIL=""
+
+if [[ -n "${UPSTREAM_PAT:-}" ]]; then
+  IDENTITY_MODE="true"
+  if ! OWNER_INFO="$(GH_TOKEN="${UPSTREAM_PAT}" gh api /user --jq '"\(.id)\t\(.login)"')"; then
+    echo "::error::Failed to resolve UPSTREAM_PAT owner via GitHub /user API." >&2
+    exit 1
+  fi
+  IFS=$'\t' read -r OWNER_ID OWNER_LOGIN <<< "${OWNER_INFO}"
+  if [[ ! "${OWNER_ID}" =~ ^[0-9]+$ || ! "${OWNER_LOGIN}" =~ ^[A-Za-z0-9._-]+$ ]]; then
+    echo "::error::Invalid owner identity returned by GitHub /user API." >&2
+    exit 1
+  fi
+  OWNER_EMAIL="${OWNER_ID}+${OWNER_LOGIN}@users.noreply.github.com"
+  AUTH_HEADER="$(printf 'x-access-token:%s' "${UPSTREAM_PAT}" | base64 | tr -d '\n')"
+  unset UPSTREAM_PAT
+fi
+
+git_origin() {
+  if [[ "${IDENTITY_MODE}" == "true" ]]; then
+    git \
+      -c "http.https://github.com/.extraheader=" \
+      -c "http.https://github.com/.extraheader=AUTHORIZATION: basic ${AUTH_HEADER}" \
+      "$@"
+  else
+    git "$@"
+  fi
+}
+
+if [[ "${TARGET}" == "upstream-sync" ]]; then
+  if git_origin ls-remote --exit-code --heads origin upstream-sync >/dev/null 2>&1; then
+    git_origin fetch --no-tags --quiet origin upstream-sync
+    git checkout -B upstream-sync FETCH_HEAD
+  else
+    git checkout -B upstream-sync main
+  fi
+else
+  git checkout main
+fi
+
+if [[ "${IDENTITY_MODE}" == "true" ]]; then
+  if git merge-base --is-ancestor "${UPSTREAM_SHA}" HEAD; then
+    CURRENT_SHA="$(git rev-parse HEAD)"
+    echo "Branch '${TARGET}' already contains ${UPSTREAM_REPO}@${UPSTREAM_BRANCH} (${CURRENT_SHA})."
+    write_output "changed" "false"
+    exit 0
+  fi
+
+  unset GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL GIT_COMMITTER_NAME GIT_COMMITTER_EMAIL
+  git config user.name "${OWNER_LOGIN}"
+  git config user.email "${OWNER_EMAIL}"
+
+  if ! git -c commit.gpgsign=false merge --no-ff --no-edit \
+    -m "Sync ${UPSTREAM_REPO}@${UPSTREAM_BRANCH} into ${TARGET}" \
+    "${UPSTREAM_SHA}"; then
+    echo "::error::Merge conflict while syncing ${UPSTREAM_REPO}@${UPSTREAM_BRANCH} into '${TARGET}'; aborting merge." >&2
+    git merge --abort 2>/dev/null || true
+    exit 1
+  fi
+
+  HEAD_AUTHOR_NAME="$(git log -1 --format='%an' HEAD)"
+  HEAD_AUTHOR_EMAIL="$(git log -1 --format='%ae' HEAD)"
+  HEAD_COMMITTER_NAME="$(git log -1 --format='%cn' HEAD)"
+  HEAD_COMMITTER_EMAIL="$(git log -1 --format='%ce' HEAD)"
+  echo "HEAD author: ${HEAD_AUTHOR_NAME} <${HEAD_AUTHOR_EMAIL}>"
+  echo "HEAD committer: ${HEAD_COMMITTER_NAME} <${HEAD_COMMITTER_EMAIL}>"
+
+  if [[ "${HEAD_AUTHOR_NAME}" != "${OWNER_LOGIN}" \
+     || "${HEAD_AUTHOR_EMAIL}" != "${OWNER_EMAIL}" \
+     || "${HEAD_COMMITTER_NAME}" != "${OWNER_LOGIN}" \
+     || "${HEAD_COMMITTER_EMAIL}" != "${OWNER_EMAIL}" ]]; then
+    echo "::error::HEAD author/committer mismatch; expected ${OWNER_LOGIN} <${OWNER_EMAIL}> for both." >&2
+    exit 1
+  fi
+
+  # Push using UPSTREAM_PAT identity; never force-pushes.
+  git_origin push origin "HEAD:refs/heads/${TARGET}"
+  unset AUTH_HEADER
+  write_output "changed" "true"
+  write_output "upstream_sha" "${UPSTREAM_SHA}"
+  exit 0
+fi
+
+BEFORE_SHA="$(git rev-parse HEAD)"
+if ! git merge --ff-only "${UPSTREAM_SHA}"; then
+  echo "::error::Cannot fast-forward '${TARGET}' to ${UPSTREAM_REPO}@${UPSTREAM_BRANCH}." >&2
+  echo "::error::History has diverged. Merge commits and force-pushes are disabled; reconcile manually." >&2
+  exit 1
+fi
+
+AFTER_SHA="$(git rev-parse HEAD)"
+if [[ "${BEFORE_SHA}" == "${AFTER_SHA}" ]]; then
+  echo "Branch '${TARGET}' is already up to date with ${UPSTREAM_REPO}@${UPSTREAM_BRANCH} (${AFTER_SHA})."
+  write_output "changed" "false"
+  exit 0
+fi
+
+# Push uses actions/checkout's GITHUB_TOKEN only; never force-pushes.
+git push origin "HEAD:refs/heads/${TARGET}"
+write_output "changed" "true"
+write_output "upstream_sha" "${UPSTREAM_SHA}"
```

## YAML Parse Output

```text
$ bun -e "const d = Bun.YAML.parse(await Bun.file('.github/workflows/sync-fork.yml').text()); const j = d.jobs.sync; if (j.if !== 'github.event.repository.fork == true') throw new Error('missing fork guard'); console.log('YAML_OK bun', 'fork_guard=' + j.if, 'env=' + JSON.stringify(j.env), 'steps=' + j.steps.length); console.log('step_names=' + JSON.stringify(j.steps.map(s => s.name)));"; echo EXIT:$?
YAML_OK bun fork_guard=github.event.repository.fork == true env={"UPSTREAM_BRANCH":"${{ vars.UPSTREAM_BRANCH || 'main' }}","TARGET":"${{ vars.TARGET || 'main' }}"} steps=5
step_names=["Preflight — resolve parent and compare SHAs","Checkout fork","Fetch upstream branch","Merge target branch and push","Open pull request for upstream-sync"]
EXIT:0
```

## Bash Syntax Check

```text
$ bash -n scripts/sync-merge.sh; echo EXIT:$?
EXIT:0
```

## Grep Proof: No Token Is Echoed

Every `echo`/`printf` line matching token/secret keywords either prints a static status message (no secret interpolation) or pipes `x-access-token:%s` directly into `base64` inside a subshell (`set +x` active, captured into `AUTH_HEADER`, never written to stdout/stderr):

```text
$ grep -rnE 'echo|printf' .github/workflows/sync-fork.yml scripts/sync-merge.sh | grep -E 'PAT|TOKEN|AUTH_HEADER|secrets\.' || true; echo EXIT:$?
.github/workflows/sync-fork.yml:76:            echo "Parent commit SHA unavailable via GITHUB_TOKEN (e.g. private parent); falling through to fetch step."
.github/workflows/sync-fork.yml:102:            AUTH_HEADER="$(printf 'x-access-token:%s' "${UPSTREAM_PAT}" | base64 | tr -d '\n')"
scripts/sync-merge.sh:42:    echo "::error::Failed to resolve UPSTREAM_PAT owner via GitHub /user API." >&2
scripts/sync-merge.sh:51:  AUTH_HEADER="$(printf 'x-access-token:%s' "${UPSTREAM_PAT}" | base64 | tr -d '\n')"
EXIT:0
```

Complete audit of all token/secret references across both files:

```text
$ grep -rnE 'UPSTREAM_PAT|GITHUB_TOKEN|GH_TOKEN|AUTH_HEADER|secrets\.' .github/workflows/sync-fork.yml scripts/sync-merge.sh; echo EXIT:$?
.github/workflows/sync-fork.yml:6:#   - Derives UPSTREAM_REPO from the fork's parent via `gh api` using GITHUB_TOKEN.
.github/workflows/sync-fork.yml:8:#   - Without UPSTREAM_PAT: uses GITHUB_TOKEN, fetches public upstreams with zero auth,
.github/workflows/sync-fork.yml:10:#   - With UPSTREAM_PAT (identity mode): resolves the PAT owner via GitHub /user API,
.github/workflows/sync-fork.yml:11:#     uses UPSTREAM_PAT for checkout/fetch/push, merges with `--no-ff` authored and
.github/workflows/sync-fork.yml:43:          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
.github/workflows/sync-fork.yml:76:            echo "Parent commit SHA unavailable via GITHUB_TOKEN (e.g. private parent); falling through to fetch step."
.github/workflows/sync-fork.yml:87:          token: ${{ secrets.UPSTREAM_PAT || secrets.GITHUB_TOKEN }}
.github/workflows/sync-fork.yml:94:          # Optional: set repository secret UPSTREAM_PAT for private upstreams and/or identity mode.
.github/workflows/sync-fork.yml:95:          UPSTREAM_PAT: ${{ secrets.UPSTREAM_PAT }}
.github/workflows/sync-fork.yml:101:          if [[ -n "${UPSTREAM_PAT:-}" ]]; then
.github/workflows/sync-fork.yml:102:            AUTH_HEADER="$(printf 'x-access-token:%s' "${UPSTREAM_PAT}" | base64 | tr -d '\n')"
.github/workflows/sync-fork.yml:103:            unset UPSTREAM_PAT
.github/workflows/sync-fork.yml:104:            # Reset actions/checkout's extraheader before supplying UPSTREAM_PAT for upstream fetch.
.github/workflows/sync-fork.yml:107:              -c "http.https://github.com/.extraheader=AUTHORIZATION: basic ${AUTH_HEADER}" \
.github/workflows/sync-fork.yml:109:            unset AUTH_HEADER
.github/workflows/sync-fork.yml:124:          UPSTREAM_PAT: ${{ secrets.UPSTREAM_PAT }}
.github/workflows/sync-fork.yml:131:          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
scripts/sync-merge.sh:2:# scripts/sync-merge.sh — Merge fetched upstream ref into TARGET (identity --no-ff with UPSTREAM_PAT, or ff-only with GITHUB_TOKEN).
scripts/sync-merge.sh:6:AUTH_HEADER=""
scripts/sync-merge.sh:8:  unset UPSTREAM_PAT AUTH_HEADER 2>/dev/null || true
scripts/sync-merge.sh:39:if [[ -n "${UPSTREAM_PAT:-}" ]]; then
scripts/sync-merge.sh:41:  if ! OWNER_INFO="$(GH_TOKEN="${UPSTREAM_PAT}" gh api /user --jq '"\(.id)\t\(.login)"')"; then
scripts/sync-merge.sh:42:    echo "::error::Failed to resolve UPSTREAM_PAT owner via GitHub /user API." >&2
scripts/sync-merge.sh:51:  AUTH_HEADER="$(printf 'x-access-token:%s' "${UPSTREAM_PAT}" | base64 | tr -d '\n')"
scripts/sync-merge.sh:52:  unset UPSTREAM_PAT
scripts/sync-merge.sh:59:      -c "http.https://github.com/.extraheader=AUTHORIZATION: basic ${AUTH_HEADER}" \
scripts/sync-merge.sh:112:  # Push using UPSTREAM_PAT identity; never force-pushes.
scripts/sync-merge.sh:114:  unset AUTH_HEADER
scripts/sync-merge.sh:134:# Push uses actions/checkout's GITHUB_TOKEN only; never force-pushes.
EXIT:0
```

## Grep Proof: Fork Guard, Vars Settings, Identity Mode, and FF-Only Path

```text
$ grep -rnE 'repository\.fork|vars\.TARGET|vars\.UPSTREAM_BRANCH|scripts/sync-merge\.sh|--no-ff|--ff-only|merge --abort|HEAD author|HEAD committer|users\.noreply\.github\.com' .github/workflows/sync-fork.yml scripts/sync-merge.sh; echo EXIT:$?
.github/workflows/sync-fork.yml:5:#   - Runs ONLY on forks (`github.event.repository.fork == true`), never on the original repo.
.github/workflows/sync-fork.yml:9:#     and merges fast-forward only (`git merge --ff-only`). Never force-pushes.
.github/workflows/sync-fork.yml:11:#     uses UPSTREAM_PAT for checkout/fetch/push, merges with `--no-ff` authored and
.github/workflows/sync-fork.yml:12:#     committed as the owner (`<id>+<login>@users.noreply.github.com`), and verifies HEAD.
.github/workflows/sync-fork.yml:32:    if: github.event.repository.fork == true
.github/workflows/sync-fork.yml:35:      UPSTREAM_BRANCH: ${{ vars.UPSTREAM_BRANCH || 'main' }}
.github/workflows/sync-fork.yml:37:      TARGET: ${{ vars.TARGET || 'main' }}
.github/workflows/sync-fork.yml:125:        run: bash scripts/sync-merge.sh
scripts/sync-merge.sh:2:# scripts/sync-merge.sh — Merge fetched upstream ref into TARGET (identity --no-ff with UPSTREAM_PAT, or ff-only with GITHUB_TOKEN).
scripts/sync-merge.sh:50:  OWNER_EMAIL="${OWNER_ID}+${OWNER_LOGIN}@users.noreply.github.com"
scripts/sync-merge.sh:89:  if ! git -c commit.gpgsign=false merge --no-ff --no-edit \
scripts/sync-merge.sh:93:    git merge --abort 2>/dev/null || true
scripts/sync-merge.sh:101:  echo "HEAD author: ${HEAD_AUTHOR_NAME} <${HEAD_AUTHOR_EMAIL}>"
scripts/sync-merge.sh:102:  echo "HEAD committer: ${HEAD_COMMITTER_NAME} <${HEAD_COMMITTER_EMAIL}>"
scripts/sync-merge.sh:108:    echo "::error::HEAD author/committer mismatch; expected ${OWNER_LOGIN} <${OWNER_EMAIL}> for both." >&2
scripts/sync-merge.sh:121:if ! git merge --ff-only "${UPSTREAM_SHA}"; then
EXIT:0
```

## Isolated Local Test Output (`/tmp/test-sync-merge`, Mock `gh`, No Real Data)

```text
=== TEST 1: Identity mode (--no-ff, owner author/committer, push, no token echo) ===
Already on 'main'
Your branch is up to date with 'origin/main'.
Merge made by the 'ort' strategy.
 file.txt | 1 +
 1 file changed, 1 insertion(+)
HEAD author: octofork <123456+octofork@users.noreply.github.com>
HEAD committer: octofork <123456+octofork@users.noreply.github.com>
To /tmp/test-sync-merge/t1/origin.git
   c5000b7..06375b8  HEAD -> main
parents_count=2 origin_matches_head=true output=changed=true upstream_sha=671afaa2d05f62ef68f6b289eca93217bc69e1b2 
TEST1_EXIT:0

=== TEST 2: Identity mode already up-to-date ===
Already on 'main'
Your branch is up to date with 'origin/main'.
Branch 'main' already contains upstream-org/app@main (06375b839678506a200a8a6d9160752e3db3bfd5).
TEST2_EXIT:0

=== TEST 3: Identity mode conflict aborts cleanly ===
Already on 'main'
Your branch is up to date with 'origin/main'.
Auto-merging file.txt
CONFLICT (content): Merge conflict in file.txt
Automatic merge failed; fix conflicts and then commit the result.
::error::Merge conflict while syncing upstream-org/app@main into 'main'; aborting merge.
conflict_rc=1 merge_head_exists=false worktree_clean=true
TEST3_EXIT:0

=== TEST 4: Default mode (no UPSTREAM_PAT, ff-only success + diverged failure) ===
Already on 'main'
Your branch is up to date with 'origin/main'.
Updating 24fb001..d635d5d
Fast-forward
 file.txt | 1 +
 1 file changed, 1 insertion(+)
To /tmp/test-sync-merge/t4/origin.git
   24fb001..d635d5d  HEAD -> main
ff_head_matches_upstream=true output=changed=true upstream_sha=d635d5dfb62d9361216f0d5e8870dde578200e81 
Already on 'main'
Your branch is ahead of 'origin/main' by 1 commit.
  (use "git push" to publish your local commits)
fatal: Not possible to fast-forward, aborting.
::error::Cannot fast-forward 'main' to upstream-org/app@main.
::error::History has diverged. Merge commits and force-pushes are disabled; reconcile manually.
diverged_ff_only_rc=1
TEST4_EXIT:0
EXIT:0
```
