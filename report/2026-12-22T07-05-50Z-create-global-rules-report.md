# Create GLOBAL-RULES.md — Report

Timestamp (UTC): `2026-12-22T07-05-50Z`

## What changed
- Created `/GLOBAL-RULES.md` at the repository root containing the exact user-provided global rules verbatim.
- Added this new run report under `/report/2026-12-22T07-05-50Z-create-global-rules-report.md` per the Reporting rule in `GLOBAL-RULES.md`.
- No application source code, dependencies, or `package.json` version were modified (documentation-only change is exempt from a patch bump per `RULES.md` §10).

## Reused (existing files used)
- `RULES.md` (checked existing structure, conduct rules, and docs-only version-bump exemption).
- `report/` (existing timestamp-first report directory).

## Changed
- None.

## New
- `GLOBAL-RULES.md`
- `report/2026-12-22T07-05-50Z-create-global-rules-report.md`

### `GLOBAL-RULES.md` contents
```markdown
# GLOBAL RULES

## Behavior
- Work autonomously. Ask only if truly blocked; otherwise pick a sensible default and
  note it in the report.
- Do exactly what the prompt asks. No extra features, no unrelated refactors.
- Find, fix and verify in the same run. Touch only the files the task needs.

## Existing code (build on the base)
- Before adding or changing anything, search the repo for related code. Reuse and extend
  it. Follow existing patterns, naming and folder structure.
- Never create a parallel duplicate of something that already exists.
- Do not rename, move or restructure unrelated code.
- When changing a behavior, find ALL usages and update every one. Show the search output
  before and after.

## Code
- Default stack: Next.js, TypeScript, Tailwind, Prisma, Supabase/PostgreSQL or MongoDB, Vercel.
- One responsibility per file. Respect the file-length limit in RULES.md.
- No hardcoded secrets. Use .env only; never commit it or print its values.
- No database yet: use JSON mock data behind a data-access interface.

## Verification
- Never claim "done" without evidence.
- Run build, lint and typecheck; include the literal output.
- Include real file contents or JSON for anything changed.
- Never write "production-ready" or "complete". List the remaining gaps instead.

## Reporting
- Never report in chat. Create a NEW file in report/ every run; never overwrite.
- Get the timestamp by running: date -u +%Y-%m-%dT%H-%M-%SZ
  Filename = that timestamp + short name + "-report.md".
- Sections: What changed, Reused (existing files used), Changed, New, Literal evidence,
  Problems, Noticed (up to 3 weaknesses or improvement ideas seen in the code; do not
  act on them), Next step.

## Project files
- Update STATE.md every run: what exists, done, next, known issues.
- Update ARCHITECTURE.md when modules, models, routes or conventions change.
- Update ROADMAP.md: tick items done. Never delete items.

## Security
- If you see a credential in code, logs or chat, stop and flag it in the report.
- Mention env variable names only, never values.
```

## Literal evidence
Command: `date -u +%Y-%m-%dT%H-%M-%SZ`
```text
2026-12-22T07-05-50Z
```

Command: `ls -la GLOBAL-RULES.md && sha256sum GLOBAL-RULES.md && git diff --stat; echo EXIT:$?`
```text
-rw-r--r-- 1 root root 2073 Dec 22 07:05 GLOBAL-RULES.md
92593aba1143e1b8f00c1e0c1cfe9cfc11d446d94fb223be821fe7070fdf2c62  GLOBAL-RULES.md
warning: Not a git repository. Use --no-index to compare two paths outside a working tree
...
EXIT:129
```

Verification checks note:
- `build`, `lint`, and `typecheck` were not run because only standalone markdown documentation files (`GLOBAL-RULES.md` and this report) were created; no code or config files were touched.

## Problems
- `git diff --stat` exited with status `129` because the workspace root is not a git repository.
- Remaining gap: `STATE.md`, `ARCHITECTURE.md`, and `ROADMAP.md` referenced in `GLOBAL-RULES.md` do not exist at the root yet, and were not created because the prompt asked only to create `GLOBAL-RULES.md`.

## Noticed
1. `STATE.md`, `ARCHITECTURE.md`, and `ROADMAP.md` are absent at the repository root, so the Project files rules cannot update them until those files are initialized.
2. No `.git` repository is present in `/app/applet`, preventing `git diff --stat` and per-task commits requested by `RULES.md`.
3. `RULES.md` §4 notes an existing boundary violation (`lib/canonical-wallet-save.ts` importing `store`).

## Next step
Create initial `STATE.md`, `ARCHITECTURE.md`, and `ROADMAP.md` files if you want those tracked on every subsequent run.
