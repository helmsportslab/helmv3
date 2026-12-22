---
description: Land a PR through the preferred landing script and report the result
---

`/land <pr>` — merge and clean up PR `<pr>` through the preferred landing script:

```bash
npm run pr:land -- <pr>
```

Who may merge: AGENTS.md "Invariants". Codex and cloud agents need Nick to ask in
that conversation.

Check the PR's head and that its required checks are green, then land it (a red
`CI aggregate` on a draft PR is expected; mark it ready first). Prefer this
script for merge, canonical sync and worktree retirement. Fix red checks
instead of bypassing them.

The script lands `agent/*` branches; pass `--any-branch` for another branch.
Merging does not deploy. If the change should be live, deploy afterwards where
AGENTS.md "Invariants" allows it; elsewhere say in the report that it still
needs a deploy.

Report the merge, sync and retirement outcomes separately. On failure, report
the exit code and keep the task's branch and files.
