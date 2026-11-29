#!/usr/bin/env bash
# scripts/sync-preflight.sh — Resolve parent upstream repo and decide whether sync can be skipped via GitHub compare status.
set -euo pipefail
set +x

write_output() {
  local key="$1"
  local value="$2"
  if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
    printf '%s=%s\n' "${key}" "${value}" >> "${GITHUB_OUTPUT}"
  fi
}

TARGET="${TARGET:-main}"
UPSTREAM_BRANCH="${UPSTREAM_BRANCH:-main}"
GITHUB_REPOSITORY="${GITHUB_REPOSITORY:-}"

if [[ "${TARGET}" != "main" && "${TARGET}" != "upstream-sync" ]]; then
  echo "::error::Invalid TARGET '${TARGET}'. Allowed values: 'main' or 'upstream-sync'." >&2
  exit 1
fi

REPO_RE='^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$'
if [[ -z "${GITHUB_REPOSITORY}" || ! "${GITHUB_REPOSITORY}" =~ ${REPO_RE} ]]; then
  echo "::error::Invalid or missing GITHUB_REPOSITORY '${GITHUB_REPOSITORY}'." >&2
  exit 1
fi

if ! UPSTREAM_REPO="$(gh api "repos/${GITHUB_REPOSITORY}" --jq '.parent.full_name // empty')"; then
  echo "::error::Failed to query parent upstream repository for '${GITHUB_REPOSITORY}'." >&2
  exit 1
fi

if [[ -z "${UPSTREAM_REPO}" || ! "${UPSTREAM_REPO}" =~ ${REPO_RE} ]]; then
  echo "::error::Could not resolve parent upstream repository for '${GITHUB_REPOSITORY}'." >&2
  exit 1
fi
write_output "upstream_repo" "${UPSTREAM_REPO}"

UPSTREAM_OWNER="${UPSTREAM_REPO%%/*}"
COMPARE_REF="${UPSTREAM_OWNER}:${UPSTREAM_BRANCH}...${TARGET}"
COMPARE_STATUS=""
if COMPARE_STATUS="$(gh api "repos/${GITHUB_REPOSITORY}/compare/${COMPARE_REF}" --jq '.status // empty' 2>/dev/null)"; then
  :
else
  COMPARE_STATUS=""
fi

case "${COMPARE_STATUS}" in
  identical|ahead)
    SKIP="true"
    echo "Fork '${TARGET}' is ${COMPARE_STATUS} relative to ${UPSTREAM_REPO}@${UPSTREAM_BRANCH}; skipping sync."
    ;;
  behind|diverged)
    SKIP="false"
    echo "Fork '${TARGET}' is ${COMPARE_STATUS} relative to ${UPSTREAM_REPO}@${UPSTREAM_BRANCH}; continuing sync."
    ;;
  *)
    SKIP="false"
    echo "Compare status unavailable or unknown ('${COMPARE_STATUS:-none}') for ${COMPARE_REF}; continuing sync."
    ;;
esac

write_output "skip" "${SKIP}"
