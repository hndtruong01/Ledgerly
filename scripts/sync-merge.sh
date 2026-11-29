#!/usr/bin/env bash
# scripts/sync-merge.sh — Merge fetched upstream ref into TARGET (identity --no-ff with UPSTREAM_PAT, or ff-only with GITHUB_TOKEN).
set -euo pipefail
set +x

AUTH_HEADER=""
cleanup() {
  unset UPSTREAM_PAT AUTH_HEADER 2>/dev/null || true
}
trap cleanup EXIT

write_output() {
  local key="$1"
  local value="$2"
  if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
    printf '%s=%s\n' "${key}" "${value}" >> "${GITHUB_OUTPUT}"
  fi
}

TARGET="${TARGET:-main}"
UPSTREAM_BRANCH="${UPSTREAM_BRANCH:-main}"
UPSTREAM_REPO="${UPSTREAM_REPO:-}"

if [[ "${TARGET}" != "main" && "${TARGET}" != "upstream-sync" ]]; then
  echo "::error::Invalid TARGET '${TARGET}'. Allowed values: 'main' or 'upstream-sync'." >&2
  exit 1
fi

if [[ -z "${UPSTREAM_REPO}" ]]; then
  echo "::error::UPSTREAM_REPO must be set." >&2
  exit 1
fi

UPSTREAM_SHA="$(git rev-parse refs/remotes/upstream-sync/fetched)"
IDENTITY_MODE="false"
OWNER_LOGIN=""
OWNER_EMAIL=""

if [[ -n "${UPSTREAM_PAT:-}" ]]; then
  IDENTITY_MODE="true"
  if ! OWNER_INFO="$(GH_TOKEN="${UPSTREAM_PAT}" gh api /user --jq '"\(.id)\t\(.login)"')"; then
    echo "::error::Failed to resolve UPSTREAM_PAT owner via GitHub /user API." >&2
    exit 1
  fi
  IFS=$'\t' read -r OWNER_ID OWNER_LOGIN <<< "${OWNER_INFO}"
  if [[ ! "${OWNER_ID}" =~ ^[0-9]+$ || ! "${OWNER_LOGIN}" =~ ^[A-Za-z0-9._-]+$ ]]; then
    echo "::error::Invalid owner identity returned by GitHub /user API." >&2
    exit 1
  fi
  OWNER_EMAIL="${OWNER_ID}+${OWNER_LOGIN}@users.noreply.github.com"
  AUTH_HEADER="$(printf 'x-access-token:%s' "${UPSTREAM_PAT}" | base64 | tr -d '\n')"
  unset UPSTREAM_PAT
fi

git_origin() {
  if [[ "${IDENTITY_MODE}" == "true" ]]; then
    git \
      -c "http.https://github.com/.extraheader=" \
      -c "http.https://github.com/.extraheader=AUTHORIZATION: basic ${AUTH_HEADER}" \
      "$@"
  else
    git "$@"
  fi
}

if [[ "${TARGET}" == "upstream-sync" ]]; then
  if git_origin ls-remote --exit-code --heads origin upstream-sync >/dev/null 2>&1; then
    git_origin fetch --no-tags --quiet origin upstream-sync
    git checkout -B upstream-sync FETCH_HEAD
  else
    git checkout -B upstream-sync main
  fi
else
  git checkout main
fi

if [[ "${IDENTITY_MODE}" == "true" ]]; then
  if git merge-base --is-ancestor "${UPSTREAM_SHA}" HEAD; then
    CURRENT_SHA="$(git rev-parse HEAD)"
    echo "Branch '${TARGET}' already contains ${UPSTREAM_REPO}@${UPSTREAM_BRANCH} (${CURRENT_SHA})."
    write_output "changed" "false"
    exit 0
  fi

  unset GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL GIT_COMMITTER_NAME GIT_COMMITTER_EMAIL
  git config user.name "${OWNER_LOGIN}"
  git config user.email "${OWNER_EMAIL}"

  if ! git -c commit.gpgsign=false merge --no-ff --no-edit \
    -m "Sync ${UPSTREAM_REPO}@${UPSTREAM_BRANCH} into ${TARGET}" \
    "${UPSTREAM_SHA}"; then
    echo "::error::Merge conflict while syncing ${UPSTREAM_REPO}@${UPSTREAM_BRANCH} into '${TARGET}'; aborting merge." >&2
    git merge --abort 2>/dev/null || true
    exit 1
  fi

  HEAD_AUTHOR_NAME="$(git log -1 --format='%an' HEAD)"
  HEAD_AUTHOR_EMAIL="$(git log -1 --format='%ae' HEAD)"
  HEAD_COMMITTER_NAME="$(git log -1 --format='%cn' HEAD)"
  HEAD_COMMITTER_EMAIL="$(git log -1 --format='%ce' HEAD)"
  echo "HEAD author: ${HEAD_AUTHOR_NAME} <${HEAD_AUTHOR_EMAIL}>"
  echo "HEAD committer: ${HEAD_COMMITTER_NAME} <${HEAD_COMMITTER_EMAIL}>"

  if [[ "${HEAD_AUTHOR_NAME}" != "${OWNER_LOGIN}" \
     || "${HEAD_AUTHOR_EMAIL}" != "${OWNER_EMAIL}" \
     || "${HEAD_COMMITTER_NAME}" != "${OWNER_LOGIN}" \
     || "${HEAD_COMMITTER_EMAIL}" != "${OWNER_EMAIL}" ]]; then
    echo "::error::HEAD author/committer mismatch; expected ${OWNER_LOGIN} <${OWNER_EMAIL}> for both." >&2
    exit 1
  fi

  # Push using UPSTREAM_PAT identity; never force-pushes.
  git_origin push origin "HEAD:refs/heads/${TARGET}"
  unset AUTH_HEADER
  write_output "changed" "true"
  write_output "upstream_sha" "${UPSTREAM_SHA}"
  exit 0
fi

BEFORE_SHA="$(git rev-parse HEAD)"
if ! git merge --ff-only "${UPSTREAM_SHA}"; then
  echo "::error::Cannot fast-forward '${TARGET}' to ${UPSTREAM_REPO}@${UPSTREAM_BRANCH}." >&2
  echo "::error::History has diverged. Merge commits and force-pushes are disabled; reconcile manually." >&2
  exit 1
fi

AFTER_SHA="$(git rev-parse HEAD)"
if [[ "${BEFORE_SHA}" == "${AFTER_SHA}" ]]; then
  echo "Branch '${TARGET}' is already up to date with ${UPSTREAM_REPO}@${UPSTREAM_BRANCH} (${AFTER_SHA})."
  write_output "changed" "false"
  exit 0
fi

# Push uses actions/checkout's GITHUB_TOKEN only; never force-pushes.
git push origin "HEAD:refs/heads/${TARGET}"
write_output "changed" "true"
write_output "upstream_sha" "${UPSTREAM_SHA}"
