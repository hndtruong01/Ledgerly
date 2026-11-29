#!/usr/bin/env bash
# scripts/test-sync-identity.sh — Offline test suite for scripts/sync-merge.sh using local temp git repos (no network, no tokens).
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MERGE_SCRIPT="${REPO_ROOT}/scripts/sync-merge.sh"

if [[ ! -f "${MERGE_SCRIPT}" ]]; then
  echo "FAIL: missing ${MERGE_SCRIPT}" >&2
  exit 1
fi

TMP_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/test-sync-identity.XXXXXX")"
cleanup() {
  rm -rf "${TMP_ROOT}"
}
trap cleanup EXIT

export GIT_CONFIG_NOSYSTEM=1
export HOME="${TMP_ROOT}/home"
mkdir -p "${HOME}" "${TMP_ROOT}/bin"

OWNER_X_NAME="owner-x"
OWNER_X_EMAIL="100001+owner-x@users.noreply.github.com"
OWNER_Y_ID="200002"
OWNER_Y_NAME="owner-y"
OWNER_Y_EMAIL="${OWNER_Y_ID}+${OWNER_Y_NAME}@users.noreply.github.com"
STUB_MODE_FLAG="offline-identity-stub"

cat <<EOF > "${TMP_ROOT}/bin/gh"
#!/usr/bin/env bash
if [[ "\${1:-}" == "api" && "\${2:-}" == "/user" ]]; then
  if [[ -z "\${GH_TOKEN:-}" ]]; then
    echo "stub gh: missing GH_TOKEN" >&2
    exit 1
  fi
  printf '%s\t%s\n' "${OWNER_Y_ID}" "${OWNER_Y_NAME}"
  exit 0
fi
echo "stub gh: unexpected offline call: \$*" >&2
exit 1
EOF
chmod +x "${TMP_ROOT}/bin/gh"
export PATH="${TMP_ROOT}/bin:${PATH}"

assert_eq() {
  local label="$1"
  local actual="$2"
  local expected="$3"
  if [[ "${actual}" != "${expected}" ]]; then
    echo "FAIL [${label}]: expected '${expected}', got '${actual}'" >&2
    exit 1
  fi
}

setup_case() {
  local dir="$1"
  mkdir -p "${dir}"
  git init --bare -b main "${dir}/origin.git" >/dev/null 2>&1
  git init -b main "${dir}/upstream" >/dev/null 2>&1
  git -C "${dir}/upstream" config user.name "${OWNER_X_NAME}"
  git -C "${dir}/upstream" config user.email "${OWNER_X_EMAIL}"
  printf 'initial line\n' > "${dir}/upstream/shared.txt"
  git -C "${dir}/upstream" add shared.txt
  git -C "${dir}/upstream" commit -m "Initial upstream commit by X" >/dev/null 2>&1
  git -C "${dir}/upstream" push -q "${dir}/origin.git" main

  git clone -q "${dir}/origin.git" "${dir}/fork"
  git -C "${dir}/fork" config user.name "${OWNER_Y_NAME}"
  git -C "${dir}/fork" config user.email "${OWNER_Y_EMAIL}"
}

fetch_upstream_ref() {
  local dir="$1"
  git -C "${dir}/fork" fetch -q "${dir}/upstream" main
  git -C "${dir}/fork" update-ref refs/remotes/upstream-sync/fetched FETCH_HEAD
}

echo "=== Case 1: Identity mode leaves HEAD author and committer as Y on a merge commit ==="
C1="${TMP_ROOT}/case1"
setup_case "${C1}"
printf 'feature from X\n' >> "${C1}/upstream/shared.txt"
git -C "${C1}/upstream" commit -am "Upstream commit by X" >/dev/null 2>&1
fetch_upstream_ref "${C1}"
OUT1="${C1}/output.txt"
: > "${OUT1}"
LOG1="$(cd "${C1}/fork" && TARGET=main UPSTREAM_BRANCH=main UPSTREAM_REPO="${OWNER_X_NAME}/demo" UPSTREAM_PAT="${STUB_MODE_FLAG}" GITHUB_OUTPUT="${OUT1}" bash "${MERGE_SCRIPT}" 2>&1)"
echo "${LOG1}"
if printf '%s\n' "${LOG1}" | grep -qF "${STUB_MODE_FLAG}"; then
  echo "FAIL [case1]: stub secret value appeared in output" >&2
  exit 1
fi
C1_PARENTS=$(( $(git -C "${C1}/fork" rev-list --parents -n 1 HEAD | wc -w) - 1 ))
assert_eq "case1 parents_count" "${C1_PARENTS}" "2"
assert_eq "case1 author_name" "$(git -C "${C1}/fork" log -1 --format='%an' HEAD)" "${OWNER_Y_NAME}"
assert_eq "case1 author_email" "$(git -C "${C1}/fork" log -1 --format='%ae' HEAD)" "${OWNER_Y_EMAIL}"
assert_eq "case1 committer_name" "$(git -C "${C1}/fork" log -1 --format='%cn' HEAD)" "${OWNER_Y_NAME}"
assert_eq "case1 committer_email" "$(git -C "${C1}/fork" log -1 --format='%ce' HEAD)" "${OWNER_Y_EMAIL}"
assert_eq "case1 origin_matches_head" "$(git -C "${C1}/origin.git" rev-parse main)" "$(git -C "${C1}/fork" rev-parse HEAD)"
grep -qx 'changed=true' "${OUT1}"
echo "PASS Case 1: merge commit (parents=${C1_PARENTS}), author & committer = ${OWNER_Y_NAME} <${OWNER_Y_EMAIL}>"

echo "=== Case 2: ff-only mode leaves HEAD authored by X (cause of Vercel block) ==="
C2="${TMP_ROOT}/case2"
setup_case "${C2}"
printf 'ff feature from X\n' >> "${C2}/upstream/shared.txt"
git -C "${C2}/upstream" commit -am "Upstream ff commit by X" >/dev/null 2>&1
C2_UP_SHA="$(git -C "${C2}/upstream" rev-parse HEAD)"
fetch_upstream_ref "${C2}"
OUT2="${C2}/output.txt"
: > "${OUT2}"
LOG2="$(cd "${C2}/fork" && env -u UPSTREAM_PAT TARGET=main UPSTREAM_BRANCH=main UPSTREAM_REPO="${OWNER_X_NAME}/demo" GITHUB_OUTPUT="${OUT2}" bash "${MERGE_SCRIPT}" 2>&1)"
echo "${LOG2}"
C2_PARENTS=$(( $(git -C "${C2}/fork" rev-list --parents -n 1 HEAD | wc -w) - 1 ))
assert_eq "case2 parents_count" "${C2_PARENTS}" "1"
assert_eq "case2 head_equals_upstream" "$(git -C "${C2}/fork" rev-parse HEAD)" "${C2_UP_SHA}"
assert_eq "case2 author_name" "$(git -C "${C2}/fork" log -1 --format='%an' HEAD)" "${OWNER_X_NAME}"
assert_eq "case2 author_email" "$(git -C "${C2}/fork" log -1 --format='%ae' HEAD)" "${OWNER_X_EMAIL}"
assert_eq "case2 origin_matches_head" "$(git -C "${C2}/origin.git" rev-parse main)" "${C2_UP_SHA}"
grep -qx 'changed=true' "${OUT2}"
echo "PASS Case 2: fast-forward (parents=${C2_PARENTS}), HEAD author = ${OWNER_X_NAME} <${OWNER_X_EMAIL}>"

echo "=== Case 3: Up-to-date fork makes no commit (identity and ff-only modes) ==="
C1_HEAD_BEFORE="$(git -C "${C1}/fork" rev-parse HEAD)"
C1_COUNT_BEFORE="$(git -C "${C1}/fork" rev-list --count HEAD)"
OUT3A="${C1}/output_noop.txt"
: > "${OUT3A}"
LOG3A="$(cd "${C1}/fork" && TARGET=main UPSTREAM_BRANCH=main UPSTREAM_REPO="${OWNER_X_NAME}/demo" UPSTREAM_PAT="${STUB_MODE_FLAG}" GITHUB_OUTPUT="${OUT3A}" bash "${MERGE_SCRIPT}" 2>&1)"
echo "${LOG3A}"
assert_eq "case3 identity head unchanged" "$(git -C "${C1}/fork" rev-parse HEAD)" "${C1_HEAD_BEFORE}"
assert_eq "case3 identity count unchanged" "$(git -C "${C1}/fork" rev-list --count HEAD)" "${C1_COUNT_BEFORE}"
grep -qx 'changed=false' "${OUT3A}"

C2_HEAD_BEFORE="$(git -C "${C2}/fork" rev-parse HEAD)"
C2_COUNT_BEFORE="$(git -C "${C2}/fork" rev-list --count HEAD)"
OUT3B="${C2}/output_noop.txt"
: > "${OUT3B}"
LOG3B="$(cd "${C2}/fork" && env -u UPSTREAM_PAT TARGET=main UPSTREAM_BRANCH=main UPSTREAM_REPO="${OWNER_X_NAME}/demo" GITHUB_OUTPUT="${OUT3B}" bash "${MERGE_SCRIPT}" 2>&1)"
echo "${LOG3B}"
assert_eq "case3 ff-only head unchanged" "$(git -C "${C2}/fork" rev-parse HEAD)" "${C2_HEAD_BEFORE}"
assert_eq "case3 ff-only count unchanged" "$(git -C "${C2}/fork" rev-list --count HEAD)" "${C2_COUNT_BEFORE}"
grep -qx 'changed=false' "${OUT3B}"
echo "PASS Case 3: up-to-date fork created zero commits in both identity and ff-only modes"

echo "=== Case 4: Conflict aborts cleanly without changes ==="
C4="${TMP_ROOT}/case4"
setup_case "${C4}"
printf 'upstream conflicting line\n' > "${C4}/upstream/shared.txt"
git -C "${C4}/upstream" commit -am "Upstream conflicting edit by X" >/dev/null 2>&1
printf 'fork conflicting line\n' > "${C4}/fork/shared.txt"
git -C "${C4}/fork" commit -am "Fork conflicting edit by Y" >/dev/null 2>&1
git -C "${C4}/fork" push -q origin main
fetch_upstream_ref "${C4}"

C4_HEAD_BEFORE="$(git -C "${C4}/fork" rev-parse HEAD)"
C4_ORIGIN_BEFORE="$(git -C "${C4}/origin.git" rev-parse main)"
C4_CONTENT_BEFORE="$(cat "${C4}/fork/shared.txt")"

set +e
LOG4="$(cd "${C4}/fork" && TARGET=main UPSTREAM_BRANCH=main UPSTREAM_REPO="${OWNER_X_NAME}/demo" UPSTREAM_PAT="${STUB_MODE_FLAG}" bash "${MERGE_SCRIPT}" 2>&1)"
RC4=$?
set -e
echo "${LOG4}"
if [[ "${RC4}" -eq 0 ]]; then
  echo "FAIL [case4]: expected non-zero exit on conflict" >&2
  exit 1
fi
if printf '%s\n' "${LOG4}" | grep -qF "${STUB_MODE_FLAG}"; then
  echo "FAIL [case4]: stub secret value appeared in output" >&2
  exit 1
fi
if [[ -f "${C4}/fork/.git/MERGE_HEAD" ]]; then
  echo "FAIL [case4]: MERGE_HEAD still exists after conflict abort" >&2
  exit 1
fi
assert_eq "case4 worktree clean" "$(git -C "${C4}/fork" status --porcelain)" ""
assert_eq "case4 head unchanged" "$(git -C "${C4}/fork" rev-parse HEAD)" "${C4_HEAD_BEFORE}"
assert_eq "case4 origin unchanged" "$(git -C "${C4}/origin.git" rev-parse main)" "${C4_ORIGIN_BEFORE}"
assert_eq "case4 file content unchanged" "$(cat "${C4}/fork/shared.txt")" "${C4_CONTENT_BEFORE}"
echo "PASS Case 4: conflict exited ${RC4}, aborted cleanly with zero worktree/HEAD/origin changes"

echo "ALL 4 SYNC IDENTITY TESTS PASSED"
