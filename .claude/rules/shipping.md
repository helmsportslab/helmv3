---
paths:
  - ".github/**"
  - ".githooks/**"
  - "scripts/**"
  - "vercel.json"
---
# Shipping
- Merge and deploy rules: `AGENTS.md` "Invariants". `vercel.json` turns off Git deployments, so pushing or merging
  never deploys by itself.
- PRs come from `agent/*` branches; `npm run pr:status -- <n>` shows a PR's checks.
- Every PR's title and body follow `docs/operations/PR_FORMAT.md` (the body becomes the squash commit on main).
- Never hand-merge a generated file (`docs/generated/**`, `*.generated.ts`): run `npm run regen:resolve`.
- What hooks and CI really enforce: `docs/CONTROL_PLANE_ENFORCEMENT.md` (generated).
