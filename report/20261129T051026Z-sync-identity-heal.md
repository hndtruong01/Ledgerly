# Sync Identity Healing Report (`20261129T051026Z`)

## Changed Files, Line Counts, Syntax Check, and SHA-256

```text
$ wc -l .github/workflows/sync-fork.yml scripts/sync-preflight.sh scripts/sync-merge.sh scripts/test-sync-preflight.sh scripts/test-sync-identity.sh README.md docs/SETUP.md; echo EXIT:$?
  134 .github/workflows/sync-fork.yml
  101 scripts/sync-preflight.sh
  174 scripts/sync-merge.sh
  119 scripts/test-sync-preflight.sh
  187 scripts/test-sync-identity.sh
   91 README.md
  133 docs/SETUP.md
  939 total
EXIT:0

$ sha256sum .github/workflows/sync-fork.yml scripts/sync-preflight.sh scripts/sync-merge.sh scripts/test-sync-preflight.sh scripts/test-sync-identity.sh README.md docs/SETUP.md; echo EXIT:$?
b52292d885b20eeb54ebc6de0af6c7227c97f884a3a7701cf9cf3eae5dfc19b1  .github/workflows/sync-fork.yml
894beb1fadc7cfa66a665c8e45db97a3227eb946ce29c09d49c2d0dbc1152742  scripts/sync-preflight.sh
a73d767de9beb7811f88d221c137f8e77a6488e9b486c86bdaaccc4dfe4a5992  scripts/sync-merge.sh
a36f3b6947966158b89a1731f5fa361b12e369ca42d947f00886dff3cc83b1a5  scripts/test-sync-preflight.sh
56b691b4a914200cd7e0491003563675a6bef1688f46655ef76baed533e33411  scripts/test-sync-identity.sh
89c0708e0d14143d63c58e49b90c1502bfa0ed946507e55c377b1faa6fcbcfaf  README.md
071db2f15946481805d0951329a9de84be05354d2ed587f7d171996e371775fd  docs/SETUP.md
EXIT:0

$ bash -n scripts/sync-preflight.sh scripts/sync-merge.sh scripts/test-sync-preflight.sh scripts/test-sync-identity.sh; echo EXIT:$?
EXIT:0
```

## YAML Parse Output

```text
$ bun -e "const d = Bun.YAML.parse(await Bun.file('.github/workflows/sync-fork.yml').text()); const heal = d.on.workflow_dispatch.inputs.heal; if (heal.type !== 'boolean' || heal.default !== false) throw new Error('bad heal input'); const j = d.jobs.sync; if (j.if !== 'github.event.repository.fork == true') throw new Error('missing fork guard'); for (const s of j.steps.slice(2)) { if (!String(s.if || '').includes(\"steps.preflight.outputs.skip != 'true'\")) throw new Error('missing skip guard on ' + s.name); } console.log('YAML_OK bun', 'heal_input=' + JSON.stringify(heal), 'fork_guard=' + j.if, 'env=' + JSON.stringify(j.env), 'steps=' + j.steps.length);"; echo EXIT:$?
YAML_OK bun heal_input={"description":"Bypass preflight skip to heal HEAD commit authorship (requires UPSTREAM_PAT)","type":"boolean","required":false,"default":false} fork_guard=github.event.repository.fork == true env={"UPSTREAM_BRANCH":"${{ vars.UPSTREAM_BRANCH || 'main' }}","TARGET":"${{ vars.TARGET || 'main' }}"} steps=6
EXIT:0
```

## Offline Test Output 1: `scripts/test-sync-preflight.sh`

```text
$ bash scripts/test-sync-preflight.sh; echo EXIT:$?
=== Case: identical (target=main, status=identical, pat=false, author=<none>, heal=false) ===
Fork 'main' is identical relative to owner-x/demo@main; skipping sync.
PASS identical: upstream_repo=owner-x/demo skip=true
=== Case: ahead (target=main, status=ahead, pat=false, author=<none>, heal=false) ===
Fork 'main' is ahead relative to owner-x/demo@main; skipping sync.
PASS ahead: upstream_repo=owner-x/demo skip=true
=== Case: behind (target=main, status=behind, pat=false, author=<none>, heal=false) ===
Fork 'main' is behind relative to owner-x/demo@main; continuing sync.
PASS behind: upstream_repo=owner-x/demo skip=false
=== Case: diverged (target=main, status=diverged, pat=false, author=<none>, heal=false) ===
Fork 'main' is diverged relative to owner-x/demo@main; continuing sync.
PASS diverged: upstream_repo=owner-x/demo skip=false
=== Case: api_failure (target=main, status=<empty>, pat=false, author=<none>, heal=false) ===
Compare status unavailable or unknown ('none') for owner-x:main...main; continuing sync.
PASS api_failure: upstream_repo=owner-x/demo skip=false
=== Case: unknown_status (target=main, status=unexpected-status, pat=false, author=<none>, heal=false) ===
Compare status unavailable or unknown ('unexpected-status') for owner-x:main...main; continuing sync.
PASS unknown_status: upstream_repo=owner-x/demo skip=false
=== Case: target_upstream_sync (target=upstream-sync, status=diverged, pat=false, author=<none>, heal=false) ===
Fork 'upstream-sync' is diverged relative to owner-x/demo@main; continuing sync.
PASS target_upstream_sync: upstream_repo=owner-x/demo skip=false
=== Case: identity_identical_diff_author (target=main, status=identical, pat=true, author=owner-x, heal=false) ===
Fork 'main' is identical but HEAD author ('owner-x') differs from PAT owner ('owner-y'); continuing for identity heal.
PASS identity_identical_diff_author: upstream_repo=owner-x/demo skip=false
=== Case: identity_ahead_same_author (target=main, status=ahead, pat=true, author=owner-y, heal=false) ===
Fork 'main' is ahead and HEAD author (owner-y) matches PAT owner; skipping sync.
PASS identity_ahead_same_author: upstream_repo=owner-x/demo skip=true
=== Case: identity_identical_same_author (target=main, status=identical, pat=true, author=owner-y, heal=false) ===
Fork 'main' is identical and HEAD author (owner-y) matches PAT owner; skipping sync.
PASS identity_identical_same_author: upstream_repo=owner-x/demo skip=true
=== Case: manual_heal_bypass (target=main, status=identical, pat=true, author=owner-y, heal=true) ===
Manual heal requested (heal=true); bypassing preflight skip.
PASS manual_heal_bypass: upstream_repo=owner-x/demo skip=false
ALL 11 SYNC PREFLIGHT TESTS PASSED
EXIT:0
```

## Offline Test Output 2: `scripts/test-sync-identity.sh`

```text
$ bash scripts/test-sync-identity.sh; echo EXIT:$?
=== Case 1: Identity mode leaves HEAD author and committer as Y on a merge commit ===
Already on 'main'
Your branch is up to date with 'origin/main'.
Merge made by the 'ort' strategy.
 shared.txt | 1 +
 1 file changed, 1 insertion(+)
HEAD author: owner-y <200002+owner-y@users.noreply.github.com>
HEAD committer: owner-y <200002+owner-y@users.noreply.github.com>
To /tmp/test-sync-identity.INjSxt/case1/origin.git
   9446ed2..be6f5b7  HEAD -> main
PASS Case 1: merge commit (parents=2), author & committer = owner-y <200002+owner-y@users.noreply.github.com>
=== Case 2: ff-only mode leaves HEAD authored by X (cause of Vercel block) ===
Already on 'main'
Your branch is up to date with 'origin/main'.
Updating 78c6b97..2215270
Fast-forward
 shared.txt | 1 +
 1 file changed, 1 insertion(+)
To /tmp/test-sync-identity.INjSxt/case2/origin.git
   78c6b97..2215270  HEAD -> main
PASS Case 2: fast-forward (parents=1), HEAD author = owner-x <100001+owner-x@users.noreply.github.com>
=== Case 3: Up-to-date fork makes no commit when HEAD already belongs to owner ===
Already on 'main'
Your branch is up to date with 'origin/main'.
Branch 'main' already contains owner-x/demo@main (be6f5b736c9ebbb543c4806df2eccd9afa2e5e4d) and HEAD belongs to owner-y.
Already on 'main'
Your branch is up to date with 'origin/main'.
Already up to date.
Branch 'main' is already up to date with owner-x/demo@main (22152704103a51b0b3694922bbdf1efccb8b6692).
PASS Case 3: up-to-date fork created zero commits in both identity and ff-only modes
=== Case 4: Conflict aborts cleanly without changes ===
Already on 'main'
Your branch is up to date with 'origin/main'.
Auto-merging shared.txt
CONFLICT (content): Merge conflict in shared.txt
Automatic merge failed; fix conflicts and then commit the result.
::error::Merge conflict while syncing owner-x/demo@main into 'main'; aborting merge.
PASS Case 4: conflict exited 1, aborted cleanly with zero worktree/HEAD/origin changes
=== Case 5: Identity healing creates exactly one empty owner commit, then none on re-run ===
Already on 'main'
Your branch is up to date with 'origin/main'.
Healing HEAD commit authorship on 'main' to owner-y <200002+owner-y@users.noreply.github.com>.
[main e8b7f84] chore: identity sync
HEAD author: owner-y <200002+owner-y@users.noreply.github.com>
HEAD committer: owner-y <200002+owner-y@users.noreply.github.com>
To /tmp/test-sync-identity.INjSxt/case5/origin.git
   4b32be1..e8b7f84  HEAD -> main
Already on 'main'
Your branch is up to date with 'origin/main'.
Branch 'main' already contains owner-x/demo@main (e8b7f84db120369fde1b338944308cf322f73297) and HEAD belongs to owner-y.
PASS Case 5: healed with 1 empty commit ('chore: identity sync') as Y, and 0 commits on re-run
ALL 5 SYNC IDENTITY TESTS PASSED
EXIT:0
```

## Unified Diff

```diff
--- a/.github/workflows/sync-fork.yml
+++ b/.github/workflows/sync-fork.yml
@@ -18,6 +18,12 @@
   schedule:
     - cron: '*/10 * * * *'
   workflow_dispatch:
+    inputs:
+      heal:
+        description: 'Bypass preflight skip to heal HEAD commit authorship (requires UPSTREAM_PAT)'
+        type: boolean
+        required: false
+        default: false
 
 permissions:
   contents: write
@@ -50,6 +56,8 @@
         shell: bash
         env:
           GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
+          UPSTREAM_PAT: ${{ secrets.UPSTREAM_PAT }}
+          HEAL: ${{ inputs.heal || 'false' }}
         run: bash scripts/sync-preflight.sh
 
       - name: Checkout fork
@@ -94,6 +102,7 @@
         if: steps.preflight.outputs.skip != 'true'
         shell: bash
         env:
+          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
           UPSTREAM_REPO: ${{ steps.preflight.outputs.upstream_repo }}
           UPSTREAM_PAT: ${{ secrets.UPSTREAM_PAT }}
         run: bash scripts/sync-merge.sh
--- a/scripts/sync-preflight.sh
+++ b/scripts/sync-preflight.sh
@@ -1,8 +1,13 @@
 #!/usr/bin/env bash
-# scripts/sync-preflight.sh — Resolve parent upstream repo and decide whether sync can be skipped via GitHub compare status.
+# scripts/sync-preflight.sh — Resolve parent repo and decide whether sync can skip (including identity-heal checks).
 set -euo pipefail
 set +x
 
+cleanup() {
+  unset UPSTREAM_PAT 2>/dev/null || true
+}
+trap cleanup EXIT
+
 write_output() {
   local key="$1"
   local value="$2"
@@ -14,6 +19,7 @@
 TARGET="${TARGET:-main}"
 UPSTREAM_BRANCH="${UPSTREAM_BRANCH:-main}"
 GITHUB_REPOSITORY="${GITHUB_REPOSITORY:-}"
+HEAL="${HEAL:-false}"
 
 if [[ "${TARGET}" != "main" && "${TARGET}" != "upstream-sync" ]]; then
   echo "::error::Invalid TARGET '${TARGET}'. Allowed values: 'main' or 'upstream-sync'." >&2
@@ -37,6 +43,21 @@
 fi
 write_output "upstream_repo" "${UPSTREAM_REPO}"
 
+if [[ "${HEAL}" == "true" ]]; then
+  unset UPSTREAM_PAT
+  echo "Manual heal requested (heal=true); bypassing preflight skip."
+  write_output "skip" "false"
+  exit 0
+fi
+
+OWNER_LOGIN=""
+IDENTITY_MODE="false"
+if [[ -n "${UPSTREAM_PAT:-}" ]]; then
+  IDENTITY_MODE="true"
+  OWNER_LOGIN="$(GH_TOKEN="${UPSTREAM_PAT}" gh api /user --jq '.login // empty' 2>/dev/null || true)"
+  unset UPSTREAM_PAT
+fi
+
 UPSTREAM_OWNER="${UPSTREAM_REPO%%/*}"
 COMPARE_REF="${UPSTREAM_OWNER}:${UPSTREAM_BRANCH}...${TARGET}"
 COMPARE_STATUS=""
@@ -48,8 +69,24 @@
 
 case "${COMPARE_STATUS}" in
   identical|ahead)
-    SKIP="true"
-    echo "Fork '${TARGET}' is ${COMPARE_STATUS} relative to ${UPSTREAM_REPO}@${UPSTREAM_BRANCH}; skipping sync."
+    if [[ "${IDENTITY_MODE}" == "true" ]]; then
+      if [[ -z "${OWNER_LOGIN}" || ! "${OWNER_LOGIN}" =~ ^[A-Za-z0-9._-]+$ ]]; then
+        SKIP="false"
+        echo "PAT owner login unavailable; continuing sync to verify identity."
+      else
+        HEAD_AUTHOR_LOGIN="$(gh api "repos/${GITHUB_REPOSITORY}/commits/${TARGET}" --jq '.author.login // empty' 2>/dev/null || true)"
+        if [[ -n "${HEAD_AUTHOR_LOGIN}" && "${HEAD_AUTHOR_LOGIN}" == "${OWNER_LOGIN}" ]]; then
+          SKIP="true"
+          echo "Fork '${TARGET}' is ${COMPARE_STATUS} and HEAD author (${HEAD_AUTHOR_LOGIN}) matches PAT owner; skipping sync."
+        else
+          SKIP="false"
+          echo "Fork '${TARGET}' is ${COMPARE_STATUS} but HEAD author ('${HEAD_AUTHOR_LOGIN:-unknown}') differs from PAT owner ('${OWNER_LOGIN}'); continuing for identity heal."
+        fi
+      fi
+    else
+      SKIP="true"
+      echo "Fork '${TARGET}' is ${COMPARE_STATUS} relative to ${UPSTREAM_REPO}@${UPSTREAM_BRANCH}; skipping sync."
+    fi
     ;;
   behind|diverged)
     SKIP="false"
--- a/scripts/sync-merge.sh
+++ b/scripts/sync-merge.sh
@@ -1,5 +1,5 @@
 #!/usr/bin/env bash
-# scripts/sync-merge.sh — Merge fetched upstream ref into TARGET (identity --no-ff with UPSTREAM_PAT, or ff-only with GITHUB_TOKEN).
+# scripts/sync-merge.sh — Merge fetched upstream ref into TARGET (identity --no-ff + heal with UPSTREAM_PAT, or ff-only with GITHUB_TOKEN).
 set -euo pipefail
 set +x
 
@@ -63,6 +63,47 @@
   fi
 }
 
+configure_owner_git_identity() {
+  unset GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL GIT_COMMITTER_NAME GIT_COMMITTER_EMAIL
+  git config user.name "${OWNER_LOGIN}"
+  git config user.email "${OWNER_EMAIL}"
+}
+
+verify_head_identity() {
+  local an ae cn ce
+  an="$(git log -1 --format='%an' HEAD)"
+  ae="$(git log -1 --format='%ae' HEAD)"
+  cn="$(git log -1 --format='%cn' HEAD)"
+  ce="$(git log -1 --format='%ce' HEAD)"
+  echo "HEAD author: ${an} <${ae}>"
+  echo "HEAD committer: ${cn} <${ce}>"
+  if [[ "${an}" != "${OWNER_LOGIN}" || "${ae}" != "${OWNER_EMAIL}" \
+     || "${cn}" != "${OWNER_LOGIN}" || "${ce}" != "${OWNER_EMAIL}" ]]; then
+    echo "::error::HEAD author/committer mismatch; expected ${OWNER_LOGIN} <${OWNER_EMAIL}> for both." >&2
+    exit 1
+  fi
+}
+
+head_belongs_to_owner() {
+  local current_sha="$1"
+  local an ae cn ce api_login
+  an="$(git log -1 --format='%an' HEAD)"
+  ae="$(git log -1 --format='%ae' HEAD)"
+  cn="$(git log -1 --format='%cn' HEAD)"
+  ce="$(git log -1 --format='%ce' HEAD)"
+  if [[ "${an}" == "${OWNER_LOGIN}" && "${ae}" == "${OWNER_EMAIL}" \
+     && "${cn}" == "${OWNER_LOGIN}" && "${ce}" == "${OWNER_EMAIL}" ]]; then
+    return 0
+  fi
+  if [[ -n "${GITHUB_REPOSITORY:-}" ]]; then
+    api_login="$(gh api "repos/${GITHUB_REPOSITORY}/commits/${current_sha}" --jq '.author.login // empty' 2>/dev/null || true)"
+    if [[ -n "${api_login}" && "${api_login}" == "${OWNER_LOGIN}" ]]; then
+      return 0
+    fi
+  fi
+  return 1
+}
+
 if [[ "${TARGET}" == "upstream-sync" ]]; then
   if git_origin ls-remote --exit-code --heads origin upstream-sync >/dev/null 2>&1; then
     git_origin fetch --no-tags --quiet origin upstream-sync
@@ -77,15 +118,25 @@
 if [[ "${IDENTITY_MODE}" == "true" ]]; then
   if git merge-base --is-ancestor "${UPSTREAM_SHA}" HEAD; then
     CURRENT_SHA="$(git rev-parse HEAD)"
-    echo "Branch '${TARGET}' already contains ${UPSTREAM_REPO}@${UPSTREAM_BRANCH} (${CURRENT_SHA})."
-    write_output "changed" "false"
+    if head_belongs_to_owner "${CURRENT_SHA}"; then
+      echo "Branch '${TARGET}' already contains ${UPSTREAM_REPO}@${UPSTREAM_BRANCH} (${CURRENT_SHA}) and HEAD belongs to ${OWNER_LOGIN}."
+      write_output "changed" "false"
+      exit 0
+    fi
+
+    echo "Healing HEAD commit authorship on '${TARGET}' to ${OWNER_LOGIN} <${OWNER_EMAIL}>."
+    configure_owner_git_identity
+    git -c commit.gpgsign=false commit --allow-empty -m "chore: identity sync"
+    verify_head_identity
+    # Push heal commit using UPSTREAM_PAT identity; never force-pushes.
+    git_origin push origin "HEAD:refs/heads/${TARGET}"
+    unset AUTH_HEADER
+    write_output "changed" "true"
+    write_output "upstream_sha" "${UPSTREAM_SHA}"
     exit 0
   fi
 
-  unset GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL GIT_COMMITTER_NAME GIT_COMMITTER_EMAIL
-  git config user.name "${OWNER_LOGIN}"
-  git config user.email "${OWNER_EMAIL}"
-
+  configure_owner_git_identity
   if ! git -c commit.gpgsign=false merge --no-ff --no-edit \
     -m "Sync ${UPSTREAM_REPO}@${UPSTREAM_BRANCH} into ${TARGET}" \
     "${UPSTREAM_SHA}"; then
@@ -94,21 +145,7 @@
     exit 1
   fi
 
-  HEAD_AUTHOR_NAME="$(git log -1 --format='%an' HEAD)"
-  HEAD_AUTHOR_EMAIL="$(git log -1 --format='%ae' HEAD)"
-  HEAD_COMMITTER_NAME="$(git log -1 --format='%cn' HEAD)"
-  HEAD_COMMITTER_EMAIL="$(git log -1 --format='%ce' HEAD)"
-  echo "HEAD author: ${HEAD_AUTHOR_NAME} <${HEAD_AUTHOR_EMAIL}>"
-  echo "HEAD committer: ${HEAD_COMMITTER_NAME} <${HEAD_COMMITTER_EMAIL}>"
-
-  if [[ "${HEAD_AUTHOR_NAME}" != "${OWNER_LOGIN}" \
-     || "${HEAD_AUTHOR_EMAIL}" != "${OWNER_EMAIL}" \
-     || "${HEAD_COMMITTER_NAME}" != "${OWNER_LOGIN}" \
-     || "${HEAD_COMMITTER_EMAIL}" != "${OWNER_EMAIL}" ]]; then
-    echo "::error::HEAD author/committer mismatch; expected ${OWNER_LOGIN} <${OWNER_EMAIL}> for both." >&2
-    exit 1
-  fi
-
+  verify_head_identity
   # Push using UPSTREAM_PAT identity; never force-pushes.
   git_origin push origin "HEAD:refs/heads/${TARGET}"
   unset AUTH_HEADER
--- a/scripts/test-sync-preflight.sh
+++ b/scripts/test-sync-preflight.sh
@@ -4,58 +4,51 @@
 
 REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
 PREFLIGHT_SCRIPT="${REPO_ROOT}/scripts/sync-preflight.sh"
-
-if [[ ! -f "${PREFLIGHT_SCRIPT}" ]]; then
-  echo "FAIL: missing ${PREFLIGHT_SCRIPT}" >&2
-  exit 1
-fi
+[[ -f "${PREFLIGHT_SCRIPT}" ]] || { echo "FAIL: missing ${PREFLIGHT_SCRIPT}" >&2; exit 1; }
 
 TMP_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/test-sync-preflight.XXXXXX")"
-cleanup() {
-  rm -rf "${TMP_ROOT}"
-}
-trap cleanup EXIT
-
+trap 'rm -rf "${TMP_ROOT}"' EXIT
 mkdir -p "${TMP_ROOT}/bin"
 
 cat <<'EOF' > "${TMP_ROOT}/bin/gh"
 #!/usr/bin/env bash
 set -euo pipefail
-if [[ "${1:-}" != "api" ]]; then
-  echo "mock gh: unexpected subcommand: $*" >&2
-  exit 1
-fi
+[[ "${1:-}" == "api" ]] || { echo "mock gh: unexpected subcommand: $*" >&2; exit 1; }
 ENDPOINT="${2:-}"
-if [[ -n "${MOCK_GH_LOG:-}" ]]; then
-  printf '%s\n' "${ENDPOINT}" >> "${MOCK_GH_LOG}"
-fi
+[[ -n "${MOCK_GH_LOG:-}" ]] && printf '%s\n' "${ENDPOINT}" >> "${MOCK_GH_LOG}"
 
 case "${ENDPOINT}" in
+  "/user")
+    [[ -n "${GH_TOKEN:-}" ]] || { echo "mock gh: missing GH_TOKEN" >&2; exit 1; }
+    printf '%s\n' "${MOCK_PAT_OWNER:-owner-y}"
+    ;;
   "repos/owner-y/demo")
     printf 'owner-x/demo\n'
-    exit 0
+    ;;
+  "repos/owner-y/demo/commits/"*)
+    if [[ "${MOCK_COMMIT_FAIL:-false}" == "true" ]]; then
+      echo "gh: Not Found (HTTP 404)" >&2; exit 1
+    fi
+    printf '%s\n' "${MOCK_HEAD_AUTHOR:-}"
     ;;
   "repos/owner-y/demo/compare/"*)
     if [[ "${MOCK_COMPARE_FAIL:-false}" == "true" ]]; then
-      echo "gh: Not Found (HTTP 404)" >&2
-      exit 1
+      echo "gh: Not Found (HTTP 404)" >&2; exit 1
     fi
     printf '%s\n' "${MOCK_COMPARE_STATUS:-}"
-    exit 0
     ;;
   *)
-    echo "mock gh: unexpected endpoint: ${ENDPOINT}" >&2
-    exit 1
+    echo "mock gh: unexpected endpoint: ${ENDPOINT}" >&2; exit 1
     ;;
 esac
 EOF
 chmod +x "${TMP_ROOT}/bin/gh"
 export PATH="${TMP_ROOT}/bin:${PATH}"
 
+STUB_PAT_FLAG="offline-identity-stub"
+
 assert_eq() {
-  local label="$1"
-  local actual="$2"
-  local expected="$3"
+  local label="$1" actual="$2" expected="$3"
   if [[ "${actual}" != "${expected}" ]]; then
     echo "FAIL [${label}]: expected '${expected}', got '${actual}'" >&2
     exit 1
@@ -63,42 +56,52 @@
 }
 
 run_case() {
-  local name="$1"
-  local target="$2"
-  local mock_status="$3"
-  local mock_fail="$4"
-  local expected_skip="$5"
+  local name="$1" target="$2" mock_status="$3" mock_fail="$4" expected_skip="$5"
+  local use_pat="${6:-false}" head_author="${7:-}" heal_flag="${8:-false}"
   local expected_compare="repos/owner-y/demo/compare/owner-x:main...${target}"
-
   local out_file="${TMP_ROOT}/${name}.out"
   local log_file="${TMP_ROOT}/${name}.gh.log"
   : > "${out_file}"
   : > "${log_file}"
 
-  echo "=== Case: ${name} (target=${target}, status=${mock_status:-<empty>}, fail=${mock_fail}) ==="
+  echo "=== Case: ${name} (target=${target}, status=${mock_status:-<empty>}, pat=${use_pat}, author=${head_author:-<none>}, heal=${heal_flag}) ==="
+  local pat_val=""
+  [[ "${use_pat}" == "true" ]] && pat_val="${STUB_PAT_FLAG}"
+
   local output
   output="$(
     env -u GH_TOKEN -u GITHUB_TOKEN -u UPSTREAM_PAT \
       GITHUB_REPOSITORY="owner-y/demo" \
       UPSTREAM_BRANCH="main" \
       TARGET="${target}" \
+      HEAL="${heal_flag}" \
+      UPSTREAM_PAT="${pat_val}" \
       GITHUB_OUTPUT="${out_file}" \
       MOCK_COMPARE_STATUS="${mock_status}" \
       MOCK_COMPARE_FAIL="${mock_fail}" \
+      MOCK_HEAD_AUTHOR="${head_author}" \
       MOCK_GH_LOG="${log_file}" \
       bash "${PREFLIGHT_SCRIPT}" 2>&1
   )"
   echo "${output}"
 
-  local actual_repo actual_skip actual_compare
+  if [[ "${use_pat}" == "true" ]] && printf '%s\n' "${output}" | grep -qF "${STUB_PAT_FLAG}"; then
+    echo "FAIL [${name}]: stub PAT value appeared in output" >&2
+    exit 1
+  fi
+
+  local actual_repo actual_skip
   actual_repo="$(grep '^upstream_repo=' "${out_file}" | cut -d= -f2-)"
   actual_skip="$(grep '^skip=' "${out_file}" | cut -d= -f2-)"
-  actual_compare="$(tail -n 1 "${log_file}")"
-
   assert_eq "${name} upstream_repo" "${actual_repo}" "owner-x/demo"
   assert_eq "${name} skip" "${actual_skip}" "${expected_skip}"
-  assert_eq "${name} compare_endpoint" "${actual_compare}" "${expected_compare}"
-  echo "PASS ${name}: upstream_repo=${actual_repo} skip=${actual_skip} endpoint=${actual_compare}"
+
+  if [[ "${heal_flag}" != "true" ]]; then
+    grep -qxF "${expected_compare}" "${log_file}" || {
+      echo "FAIL [${name}]: missing compare call ${expected_compare}" >&2; exit 1
+    }
+  fi
+  echo "PASS ${name}: upstream_repo=${actual_repo} skip=${actual_skip}"
 }
 
 run_case "identical" "main" "identical" "false" "true"
@@ -108,5 +111,9 @@
 run_case "api_failure" "main" "" "true" "false"
 run_case "unknown_status" "main" "unexpected-status" "false" "false"
 run_case "target_upstream_sync" "upstream-sync" "diverged" "false" "false"
+run_case "identity_identical_diff_author" "main" "identical" "false" "false" "true" "owner-x"
+run_case "identity_ahead_same_author" "main" "ahead" "false" "true" "true" "owner-y"
+run_case "identity_identical_same_author" "main" "identical" "false" "true" "true" "owner-y"
+run_case "manual_heal_bypass" "main" "identical" "false" "false" "true" "owner-y" "true"
 
-echo "ALL 7 SYNC PREFLIGHT TESTS PASSED"
+echo "ALL 11 SYNC PREFLIGHT TESTS PASSED"
--- a/scripts/test-sync-identity.sh
+++ b/scripts/test-sync-identity.sh
@@ -4,17 +4,10 @@
 
 REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
 MERGE_SCRIPT="${REPO_ROOT}/scripts/sync-merge.sh"
-
-if [[ ! -f "${MERGE_SCRIPT}" ]]; then
-  echo "FAIL: missing ${MERGE_SCRIPT}" >&2
-  exit 1
-fi
+[[ -f "${MERGE_SCRIPT}" ]] || { echo "FAIL: missing ${MERGE_SCRIPT}" >&2; exit 1; }
 
 TMP_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/test-sync-identity.XXXXXX")"
-cleanup() {
-  rm -rf "${TMP_ROOT}"
-}
-trap cleanup EXIT
+trap 'rm -rf "${TMP_ROOT}"' EXIT
 
 export GIT_CONFIG_NOSYSTEM=1
 export HOME="${TMP_ROOT}/home"
@@ -30,10 +23,7 @@
 cat <<EOF > "${TMP_ROOT}/bin/gh"
 #!/usr/bin/env bash
 if [[ "\${1:-}" == "api" && "\${2:-}" == "/user" ]]; then
-  if [[ -z "\${GH_TOKEN:-}" ]]; then
-    echo "stub gh: missing GH_TOKEN" >&2
-    exit 1
-  fi
+  [[ -n "\${GH_TOKEN:-}" ]] || { echo "stub gh: missing GH_TOKEN" >&2; exit 1; }
   printf '%s\t%s\n' "${OWNER_Y_ID}" "${OWNER_Y_NAME}"
   exit 0
 fi
@@ -44,15 +34,29 @@
 export PATH="${TMP_ROOT}/bin:${PATH}"
 
 assert_eq() {
-  local label="$1"
-  local actual="$2"
-  local expected="$3"
+  local label="$1" actual="$2" expected="$3"
   if [[ "${actual}" != "${expected}" ]]; then
     echo "FAIL [${label}]: expected '${expected}', got '${actual}'" >&2
     exit 1
   fi
 }
 
+assert_no_stub_leak() {
+  local label="$1" text="$2"
+  if printf '%s\n' "${text}" | grep -qF "${STUB_MODE_FLAG}"; then
+    echo "FAIL [${label}]: stub secret value appeared in output" >&2
+    exit 1
+  fi
+}
+
+assert_owner_y_head() {
+  local label="$1" repo="$2"
+  assert_eq "${label} author_name" "$(git -C "${repo}" log -1 --format='%an' HEAD)" "${OWNER_Y_NAME}"
+  assert_eq "${label} author_email" "$(git -C "${repo}" log -1 --format='%ae' HEAD)" "${OWNER_Y_EMAIL}"
+  assert_eq "${label} committer_name" "$(git -C "${repo}" log -1 --format='%cn' HEAD)" "${OWNER_Y_NAME}"
+  assert_eq "${label} committer_email" "$(git -C "${repo}" log -1 --format='%ce' HEAD)" "${OWNER_Y_EMAIL}"
+}
+
 setup_case() {
   local dir="$1"
   mkdir -p "${dir}"
@@ -64,16 +68,14 @@
   git -C "${dir}/upstream" add shared.txt
   git -C "${dir}/upstream" commit -m "Initial upstream commit by X" >/dev/null 2>&1
   git -C "${dir}/upstream" push -q "${dir}/origin.git" main
-
   git clone -q "${dir}/origin.git" "${dir}/fork"
   git -C "${dir}/fork" config user.name "${OWNER_Y_NAME}"
   git -C "${dir}/fork" config user.email "${OWNER_Y_EMAIL}"
 }
 
 fetch_upstream_ref() {
-  local dir="$1"
-  git -C "${dir}/fork" fetch -q "${dir}/upstream" main
-  git -C "${dir}/fork" update-ref refs/remotes/upstream-sync/fetched FETCH_HEAD
+  git -C "$1/fork" fetch -q "$1/upstream" main
+  git -C "$1/fork" update-ref refs/remotes/upstream-sync/fetched FETCH_HEAD
 }
 
 echo "=== Case 1: Identity mode leaves HEAD author and committer as Y on a merge commit ==="
@@ -82,20 +84,12 @@
 printf 'feature from X\n' >> "${C1}/upstream/shared.txt"
 git -C "${C1}/upstream" commit -am "Upstream commit by X" >/dev/null 2>&1
 fetch_upstream_ref "${C1}"
-OUT1="${C1}/output.txt"
-: > "${OUT1}"
+OUT1="${C1}/output.txt"; : > "${OUT1}"
 LOG1="$(cd "${C1}/fork" && TARGET=main UPSTREAM_BRANCH=main UPSTREAM_REPO="${OWNER_X_NAME}/demo" UPSTREAM_PAT="${STUB_MODE_FLAG}" GITHUB_OUTPUT="${OUT1}" bash "${MERGE_SCRIPT}" 2>&1)"
-echo "${LOG1}"
-if printf '%s\n' "${LOG1}" | grep -qF "${STUB_MODE_FLAG}"; then
-  echo "FAIL [case1]: stub secret value appeared in output" >&2
-  exit 1
-fi
+echo "${LOG1}"; assert_no_stub_leak "case1" "${LOG1}"
 C1_PARENTS=$(( $(git -C "${C1}/fork" rev-list --parents -n 1 HEAD | wc -w) - 1 ))
 assert_eq "case1 parents_count" "${C1_PARENTS}" "2"
-assert_eq "case1 author_name" "$(git -C "${C1}/fork" log -1 --format='%an' HEAD)" "${OWNER_Y_NAME}"
-assert_eq "case1 author_email" "$(git -C "${C1}/fork" log -1 --format='%ae' HEAD)" "${OWNER_Y_EMAIL}"
-assert_eq "case1 committer_name" "$(git -C "${C1}/fork" log -1 --format='%cn' HEAD)" "${OWNER_Y_NAME}"
-assert_eq "case1 committer_email" "$(git -C "${C1}/fork" log -1 --format='%ce' HEAD)" "${OWNER_Y_EMAIL}"
+assert_owner_y_head "case1" "${C1}/fork"
 assert_eq "case1 origin_matches_head" "$(git -C "${C1}/origin.git" rev-parse main)" "$(git -C "${C1}/fork" rev-parse HEAD)"
 grep -qx 'changed=true' "${OUT1}"
 echo "PASS Case 1: merge commit (parents=${C1_PARENTS}), author & committer = ${OWNER_Y_NAME} <${OWNER_Y_EMAIL}>"
@@ -107,8 +101,7 @@
 git -C "${C2}/upstream" commit -am "Upstream ff commit by X" >/dev/null 2>&1
 C2_UP_SHA="$(git -C "${C2}/upstream" rev-parse HEAD)"
 fetch_upstream_ref "${C2}"
-OUT2="${C2}/output.txt"
-: > "${OUT2}"
+OUT2="${C2}/output.txt"; : > "${OUT2}"
 LOG2="$(cd "${C2}/fork" && env -u UPSTREAM_PAT TARGET=main UPSTREAM_BRANCH=main UPSTREAM_REPO="${OWNER_X_NAME}/demo" GITHUB_OUTPUT="${OUT2}" bash "${MERGE_SCRIPT}" 2>&1)"
 echo "${LOG2}"
 C2_PARENTS=$(( $(git -C "${C2}/fork" rev-list --parents -n 1 HEAD | wc -w) - 1 ))
@@ -120,11 +113,10 @@
 grep -qx 'changed=true' "${OUT2}"
 echo "PASS Case 2: fast-forward (parents=${C2_PARENTS}), HEAD author = ${OWNER_X_NAME} <${OWNER_X_EMAIL}>"
 
-echo "=== Case 3: Up-to-date fork makes no commit (identity and ff-only modes) ==="
+echo "=== Case 3: Up-to-date fork makes no commit when HEAD already belongs to owner ==="
 C1_HEAD_BEFORE="$(git -C "${C1}/fork" rev-parse HEAD)"
 C1_COUNT_BEFORE="$(git -C "${C1}/fork" rev-list --count HEAD)"
-OUT3A="${C1}/output_noop.txt"
-: > "${OUT3A}"
+OUT3A="${C1}/output_noop.txt"; : > "${OUT3A}"
 LOG3A="$(cd "${C1}/fork" && TARGET=main UPSTREAM_BRANCH=main UPSTREAM_REPO="${OWNER_X_NAME}/demo" UPSTREAM_PAT="${STUB_MODE_FLAG}" GITHUB_OUTPUT="${OUT3A}" bash "${MERGE_SCRIPT}" 2>&1)"
 echo "${LOG3A}"
 assert_eq "case3 identity head unchanged" "$(git -C "${C1}/fork" rev-parse HEAD)" "${C1_HEAD_BEFORE}"
@@ -133,8 +125,7 @@
 
 C2_HEAD_BEFORE="$(git -C "${C2}/fork" rev-parse HEAD)"
 C2_COUNT_BEFORE="$(git -C "${C2}/fork" rev-list --count HEAD)"
-OUT3B="${C2}/output_noop.txt"
-: > "${OUT3B}"
+OUT3B="${C2}/output_noop.txt"; : > "${OUT3B}"
 LOG3B="$(cd "${C2}/fork" && env -u UPSTREAM_PAT TARGET=main UPSTREAM_BRANCH=main UPSTREAM_REPO="${OWNER_X_NAME}/demo" GITHUB_OUTPUT="${OUT3B}" bash "${MERGE_SCRIPT}" 2>&1)"
 echo "${LOG3B}"
 assert_eq "case3 ff-only head unchanged" "$(git -C "${C2}/fork" rev-parse HEAD)" "${C2_HEAD_BEFORE}"
@@ -151,32 +142,46 @@
 git -C "${C4}/fork" commit -am "Fork conflicting edit by Y" >/dev/null 2>&1
 git -C "${C4}/fork" push -q origin main
 fetch_upstream_ref "${C4}"
-
 C4_HEAD_BEFORE="$(git -C "${C4}/fork" rev-parse HEAD)"
 C4_ORIGIN_BEFORE="$(git -C "${C4}/origin.git" rev-parse main)"
 C4_CONTENT_BEFORE="$(cat "${C4}/fork/shared.txt")"
-
 set +e
 LOG4="$(cd "${C4}/fork" && TARGET=main UPSTREAM_BRANCH=main UPSTREAM_REPO="${OWNER_X_NAME}/demo" UPSTREAM_PAT="${STUB_MODE_FLAG}" bash "${MERGE_SCRIPT}" 2>&1)"
 RC4=$?
 set -e
-echo "${LOG4}"
-if [[ "${RC4}" -eq 0 ]]; then
-  echo "FAIL [case4]: expected non-zero exit on conflict" >&2
-  exit 1
-fi
-if printf '%s\n' "${LOG4}" | grep -qF "${STUB_MODE_FLAG}"; then
-  echo "FAIL [case4]: stub secret value appeared in output" >&2
-  exit 1
-fi
-if [[ -f "${C4}/fork/.git/MERGE_HEAD" ]]; then
-  echo "FAIL [case4]: MERGE_HEAD still exists after conflict abort" >&2
-  exit 1
-fi
+echo "${LOG4}"; assert_no_stub_leak "case4" "${LOG4}"
+[[ "${RC4}" -ne 0 ]] || { echo "FAIL [case4]: expected non-zero exit" >&2; exit 1; }
+[[ ! -f "${C4}/fork/.git/MERGE_HEAD" ]] || { echo "FAIL [case4]: MERGE_HEAD still exists" >&2; exit 1; }
 assert_eq "case4 worktree clean" "$(git -C "${C4}/fork" status --porcelain)" ""
 assert_eq "case4 head unchanged" "$(git -C "${C4}/fork" rev-parse HEAD)" "${C4_HEAD_BEFORE}"
 assert_eq "case4 origin unchanged" "$(git -C "${C4}/origin.git" rev-parse main)" "${C4_ORIGIN_BEFORE}"
 assert_eq "case4 file content unchanged" "$(cat "${C4}/fork/shared.txt")" "${C4_CONTENT_BEFORE}"
 echo "PASS Case 4: conflict exited ${RC4}, aborted cleanly with zero worktree/HEAD/origin changes"
 
-echo "ALL 4 SYNC IDENTITY TESTS PASSED"
+echo "=== Case 5: Identity healing creates exactly one empty owner commit, then none on re-run ==="
+C5="${TMP_ROOT}/case5"
+setup_case "${C5}"
+# Fork starts identical to upstream (simulating manual Sync fork; HEAD authored by owner X).
+fetch_upstream_ref "${C5}"
+C5_COUNT_BEFORE="$(git -C "${C5}/fork" rev-list --count HEAD)"
+OUT5A="${C5}/output_heal.txt"; : > "${OUT5A}"
+LOG5A="$(cd "${C5}/fork" && TARGET=main UPSTREAM_BRANCH=main UPSTREAM_REPO="${OWNER_X_NAME}/demo" UPSTREAM_PAT="${STUB_MODE_FLAG}" GITHUB_OUTPUT="${OUT5A}" bash "${MERGE_SCRIPT}" 2>&1)"
+echo "${LOG5A}"; assert_no_stub_leak "case5a" "${LOG5A}"
+assert_eq "case5a commit count +1" "$(git -C "${C5}/fork" rev-list --count HEAD)" "$((C5_COUNT_BEFORE + 1))"
+assert_eq "case5a empty commit tree" "$(git -C "${C5}/fork" rev-parse 'HEAD^{tree}')" "$(git -C "${C5}/fork" rev-parse 'HEAD~1^{tree}')"
+assert_eq "case5a commit subject" "$(git -C "${C5}/fork" log -1 --format='%s' HEAD)" "chore: identity sync"
+assert_owner_y_head "case5a" "${C5}/fork"
+assert_eq "case5a origin_matches_head" "$(git -C "${C5}/origin.git" rev-parse main)" "$(git -C "${C5}/fork" rev-parse HEAD)"
+grep -qx 'changed=true' "${OUT5A}"
+
+C5_HEALED_HEAD="$(git -C "${C5}/fork" rev-parse HEAD)"
+C5_HEALED_COUNT="$(git -C "${C5}/fork" rev-list --count HEAD)"
+OUT5B="${C5}/output_after_heal.txt"; : > "${OUT5B}"
+LOG5B="$(cd "${C5}/fork" && TARGET=main UPSTREAM_BRANCH=main UPSTREAM_REPO="${OWNER_X_NAME}/demo" UPSTREAM_PAT="${STUB_MODE_FLAG}" GITHUB_OUTPUT="${OUT5B}" bash "${MERGE_SCRIPT}" 2>&1)"
+echo "${LOG5B}"
+assert_eq "case5b head unchanged" "$(git -C "${C5}/fork" rev-parse HEAD)" "${C5_HEALED_HEAD}"
+assert_eq "case5b count unchanged" "$(git -C "${C5}/fork" rev-list --count HEAD)" "${C5_HEALED_COUNT}"
+grep -qx 'changed=false' "${OUT5B}"
+echo "PASS Case 5: healed with 1 empty commit ('chore: identity sync') as Y, and 0 commits on re-run"
+
+echo "ALL 5 SYNC IDENTITY TESTS PASSED"
--- a/README.md
+++ b/README.md
@@ -29,7 +29,7 @@
 
 The sync workflow is already included in the repository at `.github/workflows/sync-fork.yml` (calling `scripts/sync-preflight.sh` and `scripts/sync-merge.sh`). It is guarded by `github.event.repository.fork == true` (so it runs **only** on forks, never on the original repository), derives `UPSTREAM_REPO` from your fork's parent via `gh api` using `GITHUB_TOKEN`, and never force-pushes:
 
-- **With `UPSTREAM_PAT` (Identity mode — required for Vercel Hobby forks)**: Resolves the PAT owner via GitHub's `/user` API, uses `UPSTREAM_PAT` for checkout, fetch, and push, sets `git user.name` and `user.email` to `<login>` and `<id>+<login>@users.noreply.github.com`, merges with `--no-ff`, prints `HEAD author` and `HEAD committer` in the run log, fails unless both equal the fork owner, and aborts cleanly on merge conflicts.
+- **With `UPSTREAM_PAT` (Identity mode — required for Vercel Hobby forks)**: Resolves the PAT owner via GitHub's `/user` API, uses `UPSTREAM_PAT` for checkout, fetch, and push, sets `git user.name` and `user.email` to `<login>` and `<id>+<login>@users.noreply.github.com`, merges with `--no-ff`, prints `HEAD author` and `HEAD committer` in the run log, fails unless both equal the fork owner, and aborts cleanly on merge conflicts. If the fork is already up to date with upstream (for example right after a manual **Sync fork**) but `HEAD` is still authored by someone else, **identity healing** runs automatically and pushes one empty owner commit (`chore: identity sync`) so Vercel Hobby unblocks immediately without waiting for upstream to commit again.
 - **Without `UPSTREAM_PAT` (Default `GITHUB_TOKEN` mode)**: Fetches public upstreams without auth, merges strictly with `git merge --ff-only`, pushes with `GITHUB_TOKEN`, and **keeps the original upstream commit author** on `HEAD` (failing cleanly if histories diverge).
 
 To activate it in your fork (no file copying needed):
@@ -38,7 +38,7 @@
 2. Enable GitHub Actions in your fork (**Actions** tab or **Settings → Actions → General**).
 3. Under **Settings → Actions → General → Workflow permissions**, select **Read and write permissions** (`contents: write`, `pull-requests: write`). If you switch `TARGET` to `upstream-sync`, also check **Allow GitHub Actions to create and approve pull requests** so `gh pr create` can open the sync PR.
 4. For **Vercel Hobby** deployments (or private upstreams), configure secret `UPSTREAM_PAT` as described in **Identity Sync & `UPSTREAM_PAT`** below.
-5. Go to **Actions → Sync Fork with Upstream** and click **Run workflow** once to test manually. In identity mode, confirm the job log prints your GitHub login and noreply email as both `HEAD author` and `HEAD committer`.
+5. Go to **Actions → Sync Fork with Upstream** and click **Run workflow** once to test manually (you can also toggle the **`heal`** boolean input to bypass the preflight skip and force an authorship check/heal). In identity mode, confirm the job log prints your GitHub login and noreply email as both `HEAD author` and `HEAD committer`.
 
 To switch to `upstream-sync` (or track a different `UPSTREAM_BRANCH`), set repository variables under **Settings → Secrets and variables → Actions → Variables** (`TARGET` = `upstream-sync`, `UPSTREAM_BRANCH` = `<branch>`; both default to `main` when unset). **Never edit `.github/workflows/sync-fork.yml` in a fork** — keep upstream workflow files untouched so sync stays conflict-free.
 
@@ -54,13 +54,14 @@
   - **Private personal upstream**: Make sure the fork owner is an **accepted collaborator** on the private upstream repository.
   - **Storage**: Save **only** as repository secret `UPSTREAM_PAT` in the fork (**Settings → Secrets and variables → Actions → New repository secret**).
 - **How it runs**: `UPSTREAM_PAT` is used for checkout, upstream fetch, and fork push, and is never echoed or printed to logs. The merge commit log outputs `HEAD author: <login> <<id>+<login>@users.noreply.github.com>` and `HEAD committer: <login> <<id>+<login>@users.noreply.github.com>`, verifying both equal the fork owner before pushing.
-- **First run after adopting this change**: Press **Sync fork** once manually on GitHub because `.github/workflows/sync-fork.yml` changed upstream.
+- **Identity healing after a manual Sync fork**: When `UPSTREAM_PAT` is set and the target branch is `identical` or `ahead` of upstream, preflight checks the target's `HEAD` author login against the PAT owner. If they differ (such as right after pressing **Sync fork**), preflight does not skip and `scripts/sync-merge.sh` creates exactly one empty commit (`chore: identity sync`) authored and committed by the fork owner, verifies both identities, and pushes with `UPSTREAM_PAT` (never force-pushing). If `HEAD` already belongs to the owner, no commit is created. You can also trigger this manually via **Run workflow** with the **`heal`** boolean input checked to bypass preflight skip.
+- **First run after adopting this change**: Press **Sync fork** once manually on GitHub because `.github/workflows/sync-fork.yml` changed upstream, then run **Sync Fork with Upstream** (or wait for the next 10-minute schedule) to heal `HEAD` authorship automatically.
 - **Without `UPSTREAM_PAT`**: Public upstreams still sync automatically via `GITHUB_TOKEN` (`--ff-only`), but `HEAD` keeps the original upstream author (not suitable for Vercel Hobby auto-deploys), and upstream `.github/workflows/*` changes require pressing **Sync fork** manually (Option 0).
 - **Failure symptom**: `"could not read Username"` with **exit code 128** during fetch means `UPSTREAM_PAT` is missing, expired, invalid, or lacks collaborator/`repo` access on a private upstream.
 
 ### Cron Schedule Reference (UTC)
 
-GitHub Actions `schedule` triggers run in **UTC** (workflow defaults to every 10 minutes with a fast `scripts/sync-preflight.sh` compare check that skips in seconds when `identical` or `ahead` and continues when `behind`, `diverged`, or on API failure):
+GitHub Actions `schedule` triggers run in **UTC** (workflow defaults to every 10 minutes with a fast `scripts/sync-preflight.sh` compare check that skips in seconds when `identical` or `ahead` — unless `UPSTREAM_PAT` is set and `HEAD` authorship needs healing, or `heal` is checked — and continues when `behind`, `diverged`, or on API failure):
 
 | Frequency | Cron Expression | Notes |
 | --- | --- | --- |
--- a/docs/SETUP.md
+++ b/docs/SETUP.md
@@ -114,9 +114,10 @@
    - If the parent upstream is a **private personal repository**, ensure the fork owner is an **accepted collaborator** on the upstream repo *(fine-grained tokens cannot select another user's personal repo)*.
    - Save the token **only** as repository secret `UPSTREAM_PAT` (**Settings → Secrets and variables → Actions → Secrets**).
    - When `UPSTREAM_PAT` is set, the workflow uses it for checkout, fetch, and push (never printing it to logs), resolves the owner via GitHub's `/user` API, merges with `--no-ff` under `<login>` and `<id>+<login>@users.noreply.github.com`, and aborts cleanly on conflicts.
+   - **Automatic identity healing**: If your fork is already `identical` to upstream (for example right after a manual **Sync fork**) and `HEAD` is still authored by the upstream owner, preflight detects the mismatch and does not skip; `scripts/sync-merge.sh` pushes one empty owner commit (`chore: identity sync`), verifies both `HEAD author` and `HEAD committer` match the fork owner, and unblocks Vercel Hobby without waiting for upstream to commit again (if `HEAD` already belongs to the owner, no commit is created).
    - Without `UPSTREAM_PAT`, the workflow falls back to `GITHUB_TOKEN` fast-forward-only sync (which keeps the original upstream author and cannot push workflow-file changes).
    - If fetch fails with `"could not read Username"` and **exit code 128**, `UPSTREAM_PAT` is missing, expired, invalid, or lacks collaborator/`repo` access on a private upstream.
-6. Open **Actions → Sync Fork with Upstream** and click **Run workflow** once manually. When `UPSTREAM_PAT` is set and new upstream commits are merged, confirm the job log prints your GitHub login and noreply email as both **`HEAD author`** and **`HEAD committer`**.
+6. Open **Actions → Sync Fork with Upstream** and click **Run workflow** once manually (check the **`heal`** boolean input if you want to bypass preflight skip explicitly). When `UPSTREAM_PAT` is set and a merge or heal commit is created, confirm the job log prints your GitHub login and noreply email as both **`HEAD author`** and **`HEAD committer`**.
 7. See **Keep your fork in sync** in [`README.md`](../README.md#keep-your-fork-in-sync) for cron schedules and troubleshooting.
 
 ---
```
