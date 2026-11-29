# Sync Preflight Report (`20261129T044444Z`)

## Summary of Preflight Verification & Fixes

- Extracted the preflight parent-resolution and skip logic from `.github/workflows/sync-fork.yml` into `scripts/sync-preflight.sh` (64 lines).
- Fixed the compare target branch to use `${TARGET}` (`${UPSTREAM_OWNER}:${UPSTREAM_BRANCH}...${TARGET}`) rather than hardcoding `main`, and simplified to a single GitHub Compare API call.
- Mapped compare status explicitly:
  - `identical` or `ahead` -> `skip=true` (skip)
  - `behind` or `diverged` -> `skip=false` (continue; required for `--no-ff` identity forks, which are `diverged` whenever upstream adds new commits after the first merge)
  - API failure or unknown/empty status -> `skip=false` (continue)
- Added a minimal single-file sparse checkout (`fetch-depth: 1`, `sparse-checkout: scripts/sync-preflight.sh`) before the Preflight step so `scripts/sync-preflight.sh` is present on the runner before the full conditional `fetch-depth: 0` checkout runs.
- Added offline mocked-`gh` test suite `scripts/test-sync-preflight.sh` (112 lines) with no network and no tokens.

## File Line Counts, Syntax Check, and SHA-256

```text
$ wc -l .github/workflows/sync-fork.yml scripts/sync-preflight.sh scripts/test-sync-preflight.sh; echo EXIT:$?
  125 .github/workflows/sync-fork.yml
   64 scripts/sync-preflight.sh
  112 scripts/test-sync-preflight.sh
  301 total
EXIT:0

$ sha256sum .github/workflows/sync-fork.yml scripts/sync-preflight.sh scripts/test-sync-preflight.sh; echo EXIT:$?
f45155e86031285c5bec7d368a8b6ce91d613adc4093aa13f8a9f93cbb4188e7  .github/workflows/sync-fork.yml
c912a0914f1e58b67d392beb56766ffaa23c42d9633a0206b4d0ae7c42f87a9e  scripts/sync-preflight.sh
689f205ef4850564fe3be61f14a13069b722f6729cf71c4b6e05073b35d61065  scripts/test-sync-preflight.sh
EXIT:0

$ bash -n scripts/sync-preflight.sh scripts/test-sync-preflight.sh; echo EXIT:$?
EXIT:0
```

## Unified Diff

```diff
--- a/.github/workflows/sync-fork.yml
+++ b/.github/workflows/sync-fork.yml
@@ -36,47 +36,21 @@
       # Target branch in this fork: 'main' (direct sync) or 'upstream-sync' (push + PR).
       TARGET: ${{ vars.TARGET || 'main' }}
     steps:
-      - name: Preflight — resolve parent and compare SHAs
+      - name: Checkout preflight script
+        uses: actions/checkout@v4
+        with:
+          ref: main
+          fetch-depth: 1
+          sparse-checkout: scripts/sync-preflight.sh
+          sparse-checkout-cone-mode: false
+          token: ${{ secrets.GITHUB_TOKEN }}
+
+      - name: Preflight — resolve parent and compare status
         id: preflight
         shell: bash
         env:
           GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
-        run: |
-          set -euo pipefail
-          if [[ "${TARGET}" != "main" && "${TARGET}" != "upstream-sync" ]]; then
-            echo "::error::Invalid TARGET '${TARGET}'. Allowed values: 'main' or 'upstream-sync'." >&2
-            exit 1
-          fi
-
-          UPSTREAM_REPO="$(gh api "repos/${GITHUB_REPOSITORY}" --jq '.parent.full_name // empty')"
-          REPO_RE='^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$'
-          if [[ -z "${UPSTREAM_REPO}" || ! "${UPSTREAM_REPO}" =~ ${REPO_RE} ]]; then
-            echo "::error::Could not resolve parent upstream repository for '${GITHUB_REPOSITORY}'." >&2
-            exit 1
-          fi
-          echo "upstream_repo=${UPSTREAM_REPO}" >> "${GITHUB_OUTPUT}"
-
-          SKIP="false"
-          PARENT_SHA="$(gh api "repos/${UPSTREAM_REPO}/commits/${UPSTREAM_BRANCH}" --jq '.sha // empty' 2>/dev/null || true)"
-          FORK_SHA="$(gh api "repos/${GITHUB_REPOSITORY}/commits/main" --jq '.sha // empty' 2>/dev/null || true)"
-
-          if [[ -n "${PARENT_SHA}" && -n "${FORK_SHA}" ]]; then
-            if [[ "${PARENT_SHA}" == "${FORK_SHA}" ]]; then
-              SKIP="true"
-              echo "Fork main matches parent ${UPSTREAM_REPO}@${UPSTREAM_BRANCH} (${FORK_SHA}); skipping sync."
-            else
-              UPSTREAM_OWNER="${UPSTREAM_REPO%%/*}"
-              COMPARE_STATUS="$(gh api "repos/${GITHUB_REPOSITORY}/compare/${UPSTREAM_OWNER}:${UPSTREAM_BRANCH}...main" --jq '.status // empty' 2>/dev/null || true)"
-              if [[ "${COMPARE_STATUS}" == "identical" || "${COMPARE_STATUS}" == "ahead" ]]; then
-                SKIP="true"
-                echo "Fork main (${FORK_SHA}) is ${COMPARE_STATUS} relative to ${UPSTREAM_REPO}@${UPSTREAM_BRANCH} (${PARENT_SHA}); skipping sync."
-              fi
-            fi
-          else
-            echo "Parent commit SHA unavailable via GITHUB_TOKEN (e.g. private parent); falling through to fetch step."
-          fi
-
-          echo "skip=${SKIP}" >> "${GITHUB_OUTPUT}"
+        run: bash scripts/sync-preflight.sh
 
       - name: Checkout fork
         if: steps.preflight.outputs.skip != 'true'
--- /dev/null
+++ b/scripts/sync-preflight.sh
@@ -0,0 +1,64 @@
+#!/usr/bin/env bash
+# scripts/sync-preflight.sh — Resolve parent upstream repo and decide whether sync can be skipped via GitHub compare status.
+set -euo pipefail
+set +x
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
+GITHUB_REPOSITORY="${GITHUB_REPOSITORY:-}"
+
+if [[ "${TARGET}" != "main" && "${TARGET}" != "upstream-sync" ]]; then
+  echo "::error::Invalid TARGET '${TARGET}'. Allowed values: 'main' or 'upstream-sync'." >&2
+  exit 1
+fi
+
+REPO_RE='^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$'
+if [[ -z "${GITHUB_REPOSITORY}" || ! "${GITHUB_REPOSITORY}" =~ ${REPO_RE} ]]; then
+  echo "::error::Invalid or missing GITHUB_REPOSITORY '${GITHUB_REPOSITORY}'." >&2
+  exit 1
+fi
+
+if ! UPSTREAM_REPO="$(gh api "repos/${GITHUB_REPOSITORY}" --jq '.parent.full_name // empty')"; then
+  echo "::error::Failed to query parent upstream repository for '${GITHUB_REPOSITORY}'." >&2
+  exit 1
+fi
+
+if [[ -z "${UPSTREAM_REPO}" || ! "${UPSTREAM_REPO}" =~ ${REPO_RE} ]]; then
+  echo "::error::Could not resolve parent upstream repository for '${GITHUB_REPOSITORY}'." >&2
+  exit 1
+fi
+write_output "upstream_repo" "${UPSTREAM_REPO}"
+
+UPSTREAM_OWNER="${UPSTREAM_REPO%%/*}"
+COMPARE_REF="${UPSTREAM_OWNER}:${UPSTREAM_BRANCH}...${TARGET}"
+COMPARE_STATUS=""
+if COMPARE_STATUS="$(gh api "repos/${GITHUB_REPOSITORY}/compare/${COMPARE_REF}" --jq '.status // empty' 2>/dev/null)"; then
+  :
+else
+  COMPARE_STATUS=""
+fi
+
+case "${COMPARE_STATUS}" in
+  identical|ahead)
+    SKIP="true"
+    echo "Fork '${TARGET}' is ${COMPARE_STATUS} relative to ${UPSTREAM_REPO}@${UPSTREAM_BRANCH}; skipping sync."
+    ;;
+  behind|diverged)
+    SKIP="false"
+    echo "Fork '${TARGET}' is ${COMPARE_STATUS} relative to ${UPSTREAM_REPO}@${UPSTREAM_BRANCH}; continuing sync."
+    ;;
+  *)
+    SKIP="false"
+    echo "Compare status unavailable or unknown ('${COMPARE_STATUS:-none}') for ${COMPARE_REF}; continuing sync."
+    ;;
+esac
+
+write_output "skip" "${SKIP}"
--- /dev/null
+++ b/scripts/test-sync-preflight.sh
@@ -0,0 +1,112 @@
+#!/usr/bin/env bash
+# scripts/test-sync-preflight.sh — Offline test suite for scripts/sync-preflight.sh using a mocked gh (no network, no tokens).
+set -euo pipefail
+
+REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
+PREFLIGHT_SCRIPT="${REPO_ROOT}/scripts/sync-preflight.sh"
+
+if [[ ! -f "${PREFLIGHT_SCRIPT}" ]]; then
+  echo "FAIL: missing ${PREFLIGHT_SCRIPT}" >&2
+  exit 1
+fi
+
+TMP_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/test-sync-preflight.XXXXXX")"
+cleanup() {
+  rm -rf "${TMP_ROOT}"
+}
+trap cleanup EXIT
+
+mkdir -p "${TMP_ROOT}/bin"
+
+cat <<'EOF' > "${TMP_ROOT}/bin/gh"
+#!/usr/bin/env bash
+set -euo pipefail
+if [[ "${1:-}" != "api" ]]; then
+  echo "mock gh: unexpected subcommand: $*" >&2
+  exit 1
+fi
+ENDPOINT="${2:-}"
+if [[ -n "${MOCK_GH_LOG:-}" ]]; then
+  printf '%s\n' "${ENDPOINT}" >> "${MOCK_GH_LOG}"
+fi
+
+case "${ENDPOINT}" in
+  "repos/owner-y/demo")
+    printf 'owner-x/demo\n'
+    exit 0
+    ;;
+  "repos/owner-y/demo/compare/"*)
+    if [[ "${MOCK_COMPARE_FAIL:-false}" == "true" ]]; then
+      echo "gh: Not Found (HTTP 404)" >&2
+      exit 1
+    fi
+    printf '%s\n' "${MOCK_COMPARE_STATUS:-}"
+    exit 0
+    ;;
+  *)
+    echo "mock gh: unexpected endpoint: ${ENDPOINT}" >&2
+    exit 1
+    ;;
+esac
+EOF
+chmod +x "${TMP_ROOT}/bin/gh"
+export PATH="${TMP_ROOT}/bin:${PATH}"
+
+assert_eq() {
+  local label="$1"
+  local actual="$2"
+  local expected="$3"
+  if [[ "${actual}" != "${expected}" ]]; then
+    echo "FAIL [${label}]: expected '${expected}', got '${actual}'" >&2
+    exit 1
+  fi
+}
+
+run_case() {
+  local name="$1"
+  local target="$2"
+  local mock_status="$3"
+  local mock_fail="$4"
+  local expected_skip="$5"
+  local expected_compare="repos/owner-y/demo/compare/owner-x:main...${target}"
+
+  local out_file="${TMP_ROOT}/${name}.out"
+  local log_file="${TMP_ROOT}/${name}.gh.log"
+  : > "${out_file}"
+  : > "${log_file}"
+
+  echo "=== Case: ${name} (target=${target}, status=${mock_status:-<empty>}, fail=${mock_fail}) ==="
+  local output
+  output="$(
+    env -u GH_TOKEN -u GITHUB_TOKEN -u UPSTREAM_PAT \
+      GITHUB_REPOSITORY="owner-y/demo" \
+      UPSTREAM_BRANCH="main" \
+      TARGET="${target}" \
+      GITHUB_OUTPUT="${out_file}" \
+      MOCK_COMPARE_STATUS="${mock_status}" \
+      MOCK_COMPARE_FAIL="${mock_fail}" \
+      MOCK_GH_LOG="${log_file}" \
+      bash "${PREFLIGHT_SCRIPT}" 2>&1
+  )"
+  echo "${output}"
+
+  local actual_repo actual_skip actual_compare
+  actual_repo="$(grep '^upstream_repo=' "${out_file}" | cut -d= -f2-)"
+  actual_skip="$(grep '^skip=' "${out_file}" | cut -d= -f2-)"
+  actual_compare="$(tail -n 1 "${log_file}")"
+
+  assert_eq "${name} upstream_repo" "${actual_repo}" "owner-x/demo"
+  assert_eq "${name} skip" "${actual_skip}" "${expected_skip}"
+  assert_eq "${name} compare_endpoint" "${actual_compare}" "${expected_compare}"
+  echo "PASS ${name}: upstream_repo=${actual_repo} skip=${actual_skip} endpoint=${actual_compare}"
+}
+
+run_case "identical" "main" "identical" "false" "true"
+run_case "ahead" "main" "ahead" "false" "true"
+run_case "behind" "main" "behind" "false" "false"
+run_case "diverged" "main" "diverged" "false" "false"
+run_case "api_failure" "main" "" "true" "false"
+run_case "unknown_status" "main" "unexpected-status" "false" "false"
+run_case "target_upstream_sync" "upstream-sync" "diverged" "false" "false"
+
+echo "ALL 7 SYNC PREFLIGHT TESTS PASSED"
```

## YAML Parse Output

```text
$ bun -e "const d = Bun.YAML.parse(await Bun.file('.github/workflows/sync-fork.yml').text()); const j = d.jobs.sync; if (j.if !== 'github.event.repository.fork == true') throw new Error('missing fork guard'); const postSteps = j.steps.slice(2); for (const s of postSteps) { if (!String(s.if || '').includes(\"steps.preflight.outputs.skip != 'true'\")) throw new Error('missing skip guard on ' + s.name); } console.log('YAML_OK bun', 'fork_guard=' + j.if, 'env=' + JSON.stringify(j.env), 'steps=' + j.steps.length); console.log('step_names=' + JSON.stringify(j.steps.map(s => s.name)));"; echo EXIT:$?
YAML_OK bun fork_guard=github.event.repository.fork == true env={"UPSTREAM_BRANCH":"${{ vars.UPSTREAM_BRANCH || 'main' }}","TARGET":"${{ vars.TARGET || 'main' }}"} steps=6
step_names=["Checkout preflight script","Preflight — resolve parent and compare status","Checkout fork","Fetch upstream branch","Merge target branch and push","Open pull request for upstream-sync"]
EXIT:0
```

## Literal Test Output

```text
$ bash scripts/test-sync-preflight.sh; echo EXIT:$?
=== Case: identical (target=main, status=identical, fail=false) ===
Fork 'main' is identical relative to owner-x/demo@main; skipping sync.
PASS identical: upstream_repo=owner-x/demo skip=true endpoint=repos/owner-y/demo/compare/owner-x:main...main
=== Case: ahead (target=main, status=ahead, fail=false) ===
Fork 'main' is ahead relative to owner-x/demo@main; skipping sync.
PASS ahead: upstream_repo=owner-x/demo skip=true endpoint=repos/owner-y/demo/compare/owner-x:main...main
=== Case: behind (target=main, status=behind, fail=false) ===
Fork 'main' is behind relative to owner-x/demo@main; continuing sync.
PASS behind: upstream_repo=owner-x/demo skip=false endpoint=repos/owner-y/demo/compare/owner-x:main...main
=== Case: diverged (target=main, status=diverged, fail=false) ===
Fork 'main' is diverged relative to owner-x/demo@main; continuing sync.
PASS diverged: upstream_repo=owner-x/demo skip=false endpoint=repos/owner-y/demo/compare/owner-x:main...main
=== Case: api_failure (target=main, status=<empty>, fail=true) ===
Compare status unavailable or unknown ('none') for owner-x:main...main; continuing sync.
PASS api_failure: upstream_repo=owner-x/demo skip=false endpoint=repos/owner-y/demo/compare/owner-x:main...main
=== Case: unknown_status (target=main, status=unexpected-status, fail=false) ===
Compare status unavailable or unknown ('unexpected-status') for owner-x:main...main; continuing sync.
PASS unknown_status: upstream_repo=owner-x/demo skip=false endpoint=repos/owner-y/demo/compare/owner-x:main...main
=== Case: target_upstream_sync (target=upstream-sync, status=diverged, fail=false) ===
Fork 'upstream-sync' is diverged relative to owner-x/demo@main; continuing sync.
PASS target_upstream_sync: upstream_repo=owner-x/demo skip=false endpoint=repos/owner-y/demo/compare/owner-x:main...upstream-sync
ALL 7 SYNC PREFLIGHT TESTS PASSED
EXIT:0
```
