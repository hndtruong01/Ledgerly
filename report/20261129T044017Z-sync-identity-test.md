# Offline Sync Identity Test Report (`20261129T044017Z`)

## File Info & SHA-256

```text
$ wc -l scripts/test-sync-identity.sh; echo EXIT:$?
182 scripts/test-sync-identity.sh
EXIT:0

$ sha256sum scripts/test-sync-identity.sh; echo EXIT:$?
37b4262296c3eb5e96d1b627477d99b6b337b8a496ccb2fe6e1d8d0f72da559b  scripts/test-sync-identity.sh
EXIT:0

$ bash -n scripts/test-sync-identity.sh; echo EXIT:$?
EXIT:0
```

## Literal Test Run Output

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
To /tmp/test-sync-identity.3cXtXN/case1/origin.git
   78b7d7a..bbb7a4f  HEAD -> main
PASS Case 1: merge commit (parents=2), author & committer = owner-y <200002+owner-y@users.noreply.github.com>
=== Case 2: ff-only mode leaves HEAD authored by X (cause of Vercel block) ===
Already on 'main'
Your branch is up to date with 'origin/main'.
Updating 6140aeb..1c990f5
Fast-forward
 shared.txt | 1 +
 1 file changed, 1 insertion(+)
To /tmp/test-sync-identity.3cXtXN/case2/origin.git
   6140aeb..1c990f5  HEAD -> main
PASS Case 2: fast-forward (parents=1), HEAD author = owner-x <100001+owner-x@users.noreply.github.com>
=== Case 3: Up-to-date fork makes no commit (identity and ff-only modes) ===
Already on 'main'
Your branch is up to date with 'origin/main'.
Branch 'main' already contains owner-x/demo@main (bbb7a4fcf59beadffaf302206f4cde7638462186).
Already on 'main'
Your branch is up to date with 'origin/main'.
Already up to date.
Branch 'main' is already up to date with owner-x/demo@main (1c990f5a9a0015d9f94f0ca40f20159794234d27).
PASS Case 3: up-to-date fork created zero commits in both identity and ff-only modes
=== Case 4: Conflict aborts cleanly without changes ===
Already on 'main'
Your branch is up to date with 'origin/main'.
Auto-merging shared.txt
CONFLICT (content): Merge conflict in shared.txt
Automatic merge failed; fix conflicts and then commit the result.
::error::Merge conflict while syncing owner-x/demo@main into 'main'; aborting merge.
PASS Case 4: conflict exited 1, aborted cleanly with zero worktree/HEAD/origin changes
ALL 4 SYNC IDENTITY TESTS PASSED
EXIT:0
```
