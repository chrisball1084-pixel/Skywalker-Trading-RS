# Claude Code Instructions — Skywalker Trading RS

Read `docs/PROJECT.md` before making changes.

GitHub is the technical source of truth. The linked Notion Product Hub is the product source of truth for new ideas, bugs, open requirements, decisions and current product status.

## Standard command

When the user says **`Notion Sync durchführen`**:

1. Read this file and `docs/PROJECT.md`.
2. Read only the relevant Notion sections first: `CURRENT STATE`, `INBOX`, `OPEN`, and relevant `PRODUCT DECISIONS` when needed.
3. Do not read the full historical changelog unless necessary.
4. Verify each request against the current code before changing anything.
5. Classify items as bug, feature, improvement, question, or user decision.
6. Implement clear items with minimal, isolated changes.
7. Validate RS/ranking logic and mobile UI where relevant.
8. Never change validated RS methodology casually; require evidence or an explicit requirement.
9. Never store secrets or API keys in Git or Notion.
10. Update `docs/PROJECT.md` only for durable technical changes.
11. Update Notion after successful work: current state, open items, waiting-for-user decisions, compact changelog.
12. Give a concise completion report with changes, validation, and remaining decisions.

## Working style

- Respect the existing single-file architecture unless a refactor is explicitly justified.
- Avoid unrelated cleanup.
- Preserve mobile readability and existing user data/cache behavior.
- Treat iOS background execution constraints as platform limits, not bugs to paper over.
- Ask only when a genuine product decision cannot be resolved from code or existing documentation.
- Answer in German unless the user asks otherwise.
