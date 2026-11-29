#!/usr/bin/env bash
# scripts/test-sync-preflight.sh — Offline test suite for scripts/sync-preflight.sh using a mocked gh (no network, no tokens).
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PREFLIGHT_SCRIPT="${REPO_ROOT}/scripts/sync-preflight.sh"

if [[ ! -f "${PREFLIGHT_SCRIPT}" ]]; then
  echo "FAIL: missing ${PREFLIGHT_SCRIPT}" >&2
  exit 1
fi

TMP_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/test-sync-preflight.XXXXXX")"
cleanup() {
  rm -rf "${TMP_ROOT}"
}
trap cleanup EXIT

mkdir -p "${TMP_ROOT}/bin"

cat <<'EOF' > "${TMP_ROOT}/bin/gh"
#!/usr/bin/env bash
set -euo pipefail
if [[ "${1:-}" != "api" ]]; then
  echo "mock gh: unexpected subcommand: $*" >&2
  exit 1
fi
ENDPOINT="${2:-}"
if [[ -n "${MOCK_GH_LOG:-}" ]]; then
  printf '%s\n' "${ENDPOINT}" >> "${MOCK_GH_LOG}"
fi

case "${ENDPOINT}" in
  "repos/owner-y/demo")
    printf 'owner-x/demo\n'
    exit 0
    ;;
  "repos/owner-y/demo/compare/"*)
    if [[ "${MOCK_COMPARE_FAIL:-false}" == "true" ]]; then
      echo "gh: Not Found (HTTP 404)" >&2
      exit 1
    fi
    printf '%s\n' "${MOCK_COMPARE_STATUS:-}"
    exit 0
    ;;
  *)
    echo "mock gh: unexpected endpoint: ${ENDPOINT}" >&2
    exit 1
    ;;
esac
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

run_case() {
  local name="$1"
  local target="$2"
  local mock_status="$3"
  local mock_fail="$4"
  local expected_skip="$5"
  local expected_compare="repos/owner-y/demo/compare/owner-x:main...${target}"

  local out_file="${TMP_ROOT}/${name}.out"
  local log_file="${TMP_ROOT}/${name}.gh.log"
  : > "${out_file}"
  : > "${log_file}"

  echo "=== Case: ${name} (target=${target}, status=${mock_status:-<empty>}, fail=${mock_fail}) ==="
  local output
  output="$(
    env -u GH_TOKEN -u GITHUB_TOKEN -u UPSTREAM_PAT \
      GITHUB_REPOSITORY="owner-y/demo" \
      UPSTREAM_BRANCH="main" \
      TARGET="${target}" \
      GITHUB_OUTPUT="${out_file}" \
      MOCK_COMPARE_STATUS="${mock_status}" \
      MOCK_COMPARE_FAIL="${mock_fail}" \
      MOCK_GH_LOG="${log_file}" \
      bash "${PREFLIGHT_SCRIPT}" 2>&1
  )"
  echo "${output}"

  local actual_repo actual_skip actual_compare
  actual_repo="$(grep '^upstream_repo=' "${out_file}" | cut -d= -f2-)"
  actual_skip="$(grep '^skip=' "${out_file}" | cut -d= -f2-)"
  actual_compare="$(tail -n 1 "${log_file}")"

  assert_eq "${name} upstream_repo" "${actual_repo}" "owner-x/demo"
  assert_eq "${name} skip" "${actual_skip}" "${expected_skip}"
  assert_eq "${name} compare_endpoint" "${actual_compare}" "${expected_compare}"
  echo "PASS ${name}: upstream_repo=${actual_repo} skip=${actual_skip} endpoint=${actual_compare}"
}

run_case "identical" "main" "identical" "false" "true"
run_case "ahead" "main" "ahead" "false" "true"
run_case "behind" "main" "behind" "false" "false"
run_case "diverged" "main" "diverged" "false" "false"
run_case "api_failure" "main" "" "true" "false"
run_case "unknown_status" "main" "unexpected-status" "false" "false"
run_case "target_upstream_sync" "upstream-sync" "diverged" "false" "false"

echo "ALL 7 SYNC PREFLIGHT TESTS PASSED"
