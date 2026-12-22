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
