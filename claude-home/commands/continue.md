---
description: Resume the last app-pipeline project from its saved state - reads STATE.json and the project docs, says where it stands, and carries on with the next phase.
argument-hint: "[optional: project name or path]"
---
Invoke the `app-pipeline` skill.
1. Find the project: if "$ARGUMENTS" names a path, `node ~/.claude/tools/dev-team/project.mjs status "$ARGUMENTS"`; if it names a project, find it in `project.mjs list`; otherwise `project.mjs status` (current folder) and fall back to `project.mjs last`.
2. Read its PROJECT_SPEC.md ledger, CHANGELOG.md (last entries), TEST_PLAN.md "Last run", and `checkpoint.mjs list` in its root. Check `git status` for unsaved work.
3. Tell the owner in 3-4 lines: the project, the phase, what was last done, what is next.
4. Continue with that next phase straight away, unless it is an owner gate that is still open; then ask for that one decision.
