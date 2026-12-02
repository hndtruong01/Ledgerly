# Remove Fork-Sync GitHub Actions Report (`20261202T061342Z`)

## Summary

- **Files deleted in this run**: None — all fork-sync workflows, helper scripts, tests, and example YAML files were already removed in an earlier cleanup (`report/20261129T051655Z-remove-actions.md`).
- **Previously deleted fork-sync files (confirmed absent)**:
  - `.github/workflows/sync-fork.yml`
  - `.github/workflows/`
  - `scripts/sync-merge.sh`
  - `scripts/sync-preflight.sh`
  - `scripts/test-sync-identity.sh`
  - `scripts/test-sync-preflight.sh`
  - `docs/sync-fork.yml.example`
- **Other workflows kept**: None (`.github/workflows` does not exist and no `.yml`/`.yaml` files remain in the repo).
- **Documentation state**: No existing docs needed modification in this run — `README.md` already contains the `## Updating your fork manually` note (lines 16–27) and `docs/SETUP.md` already has all fork-sync sections and checklist items removed.
- **Files edited/created in this run**: Created `report/20261202T061342Z-remove-sync-actions.md` only. No build was run.

## `.github/workflows` Listing & File Absence Verification

```text
$ ls -la .github/workflows 2>&1 ; echo EXIT:$?
ls: cannot access '.github/workflows': No such file or directory
EXIT:2

$ find . -maxdepth 4 \( -path './node_modules' -o -path './.next' -o -path './.next-verify' -o -path './.git' -o -path './report' \) -prune -o \( -name '*.yml' -o -name '*.yaml' -o -name 'sync-*.sh' -o -name 'test-sync-*.sh' -o -name 'sync-fork*' \) -print ; echo EXIT:$?
EXIT:0

$ for p in .github/workflows .github/workflows/sync-fork.yml scripts/sync-merge.sh scripts/sync-preflight.sh scripts/test-sync-identity.sh scripts/test-sync-preflight.sh docs/sync-fork.yml.example; do if [ -e "$p" ]; then echo "EXISTS: $p"; else echo "ABSENT: $p"; fi; done ; echo EXIT:$?
ABSENT: .github/workflows
ABSENT: .github/workflows/sync-fork.yml
ABSENT: scripts/sync-merge.sh
ABSENT: scripts/sync-preflight.sh
ABSENT: scripts/test-sync-identity.sh
ABSENT: scripts/test-sync-preflight.sh
ABSENT: docs/sync-fork.yml.example
EXIT:0
```

## `git status`

```text
$ git status 2>&1 ; echo EXIT:$?
fatal: not a git repository (or any of the parent directories): .git
EXIT:128
```

## Grep Proof: Zero Leftover References

`grep` exit code `1` confirms zero matches across the live repository (excluding historical `report/` archives, `node_modules`, `.next`, `.next-verify`, and `.git`):

```text
$ grep -rnE 'sync-fork|UPSTREAM_PAT|sync-merge|sync-preflight|test-sync-identity|test-sync-preflight|sync\.yml|\.github/workflows' . --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=.next-verify --exclude-dir=.git --exclude-dir=report ; echo EXIT:$?
EXIT:1

$ grep -rniE 'github actions|sync-fork|sync-merge|sync-preflight|test-sync-|UPSTREAM_PAT|sync\.yml|workflow' README.md docs/SETUP.md ; echo EXIT:$?
EXIT:1
```

Remaining `upstream` occurrences in the repository (HTTP proxy code and the manual git note in `README.md` only):

```text
$ grep -rnE 'upstream' . --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=.next-verify --exclude-dir=.git --exclude-dir=report ; echo EXIT:$?
./components/vault/chain-explorer-settings-panel.tsx:107:            Configure upstream explorer endpoints and server key environment variables for transaction history lookups.
./lib/sheets/runs-proxy.ts:85:      const upstream = await fetch(webappUrl, {
./lib/sheets/runs-proxy.ts:92:      const parsed: unknown = await upstream.json().catch(() => null)
./lib/sheets/runs-proxy.ts:93:      const rec: Record<string, unknown> = isRecord(parsed) ? parsed : { ok: upstream.ok }
./lib/sheets/runs-proxy.ts:94:      const busy = isSheetBusyResponse(rec, upstream.status)
./lib/sheets/runs-proxy.ts:100:        status: upstream.ok && !busy ? 200 : upstream.status || 502,
./app/api/explorer/route.ts:62:        const upstreamRes = await enqueueExplorerCall(() =>
./app/api/explorer/route.ts:65:        const json: unknown = await upstreamRes.json().catch(() => null)
./app/api/explorer/route.ts:66:        if (upstreamRes.ok && isRecord(json) && Array.isArray(json.result)) {
./README.md:19:- **Local alternative (under your own git identity)**: If you want the resulting merge commit authored and committed by your own GitHub account (for example, to keep commit authorship aligned with your fork owner identity on Vercel Hobby), pull from upstream locally with `--no-ff`:
./README.md:21:  git remote add upstream <upstream-repo-url>   # once
./README.md:22:  git fetch upstream
./README.md:24:  git merge --no-ff upstream/main
EXIT:0
```
