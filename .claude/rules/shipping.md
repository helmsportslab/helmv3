---
paths:
  - ".github/**"
  - ".githooks/**"
  - "scripts/**"
  - "vercel.json"
---
# Shipping
- `vercel.json` turns off Git deployments: pushing or merging never deploys. Nobody deploys, preview
  included, unless Nick asks in that conversation (`docs/setup/DEPLOY.md` has the command when he does).
- PRs come from `agent/*` branches; `npm run pr:status -- <n>` shows a PR's checks. Who may merge: `AGENTS.md` "Invariants".
- Every PR's title and body follow `docs/operations/PR_FORMAT.md` (the body becomes the squash commit on main).
- Never hand-merge a generated file (`docs/generated/**`, `*.generated.ts`): run `npm run regen:resolve`.
- What hooks and CI really enforce: `docs/CONTROL_PLANE_ENFORCEMENT.md` (generated).
