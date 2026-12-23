# Cost controls — Vercel, GitHub Actions, and preview CI

Helm Sports Labs policies to prevent runaway billing from preview deployments,
AI-agent branches, and expensive browser CI on every pull request.

Last updated: 2026-07-04

---

## Vercel deployment policy

### Automatic builds

**No git push auto-deploys — production is deployed intentionally, not on every merge.**

| Branch | Vercel git auto-deploy |
|--------|------------------------|
| `main` | **No** — deploy manually when you ship a milestone |
| All other branches | **No** — skipped |

Production is updated on demand only: `./node_modules/.bin/vercel deploy --prod` from the linked checkout (`docs/setup/DEPLOY.md`), or promote an existing deployment in the Vercel dashboard. Cron jobs keep running against the current production deployment regardless. To go back to auto-deploying `main` on every push, add `"main": true` under `git.deploymentEnabled` in `vercel.json`.

### How it is enforced (defense in depth)

1. **`vercel.json` → `git.deploymentEnabled: { "*": false }`** — no branch (main included) triggers an automatic git deployment. Manual/CLI deploys and promotes are unaffected.
2. **`vercel.json` → `ignoreCommand`** — `scripts/vercel-ignore-build.sh` is a secondary guard (skips non-`main`, builds `main`) that only takes effect if git deploys are ever re-enabled above.
   - exit **1** → build proceeds
   - exit **0** → skip build
3. **Dashboard fallback** — if the project was linked before `ignoreCommand` synced, set **Project → Settings → Git → Ignored Build Step** to:

   ```bash
   bash scripts/vercel-ignore-build.sh
   ```

### Manual previews

Preview deployments for feature branches must be **intentionally triggered** (Vercel dashboard → Deploy, or `vercel deploy` from a trusted shell). Do not re-enable automatic preview builds for `*` in the dashboard.

### Vercel Spend Management (dashboard)

Enable in **Vercel → Settings → Billing → Spend Management**:

| Alert threshold | Purpose |
|-----------------|---------|
| **$50** | Early warning — agent branch flood detected |
| **$100** | Investigate preview/build volume |
| **$200** | Hard review before costs compound |

Also review **Usage** weekly for deployment count spikes from branches like `fix/coderabbit-*`, `chore/coderabbit-*`, `cursor/*`, `test-hardening/*`.

### AI / CodeRabbit / Cursor branches

These branches must **not** trigger automatic Vercel preview builds. With the policy above, pushes to those branches are ignored unless someone manually deploys.

---

## GitHub Actions policy

### Pull requests → `main`

| Workflow | Runs when | What it does |
|----------|-----------|--------------|
| **`CI`** (`.github/workflows/ci.yml`) | Every PR | typecheck, lint, unit tests, build, RLS tests |
| **`Playwright PR smoke (a11y)`** (`pr-smoke-a11y` job in `.github/workflows/nightly.yml`, folded in from the now-deleted `pr-smoke.yml` on 2026-09-06, moved out of `ci.yml` 2026-10-07) | Nightly and `workflow_dispatch` (push to `main`, dispatch or a `ci:e2e` PR from 2026-09-23; every code PR before) | Public **accessibility** Playwright (~12 min max); downloads the nightly workflow's own `next-build` artifact instead of rebuilding |
| **`Review Gate`** | Every PR | Static analyzers (fast) |
| **`Playwright E2E`** (`.github/workflows/playwright.yml`) | Manual only (since 2026-09-02) | Full Chromium suite on `workflow_dispatch`. The **Smoke checks** build job it carried on every PR was a duplicate of CI's `Next build` and is gone; the job now downloads `ci.yml`'s `next-build` artifact for the same commit when one exists, building only as a fallback. |

**PR a11y path filter**: docs-only PRs skip the accessibility job (`detect-changes`'s `code`/`frontend` outputs both false); the build verdict comes from CI's `Next build` (inside `CI aggregate`).

### `main` branch pushes

| Workflow | Jobs |
|----------|------|
| **`CI`** | Full fast path (unchanged) |
| **`Playwright E2E`** | Smoke build, full Chromium suite, BaseballHelm mandatory smoke, advisory baseball-stats smoke |

### Scheduled browser jobs

- **`Clubhouse journeys`** (`.github/workflows/clubhouse-journeys.yml`, added
  2026-10-16) runs nightly at 09:47 UTC and on `workflow_dispatch`; never on a
  PR or a push. It costs one runner for up to 80 minutes: a local Supabase
  stack, one `next build --webpack` plus `next start` for the write journeys
  and the round spec in Chromium and WebKit, then `next dev` for the Clubhouse
  accessibility scan in light and dark. Reports are kept 7 days.

### Manual full browser CI

**Actions → Playwright E2E → Run workflow** with inputs:

| Input | When to use |
|-------|-------------|
| `full_e2e: true` | Full Chromium suite + BaseballHelm seed/smoke |
| `screenshots: true` | Course picker screenshot capture (`course-library.spec.ts`) |
| `baseball_seeded: true` | Advisory `baseball-stats-smoke.spec.ts` only |

Defaults are `false` — no expensive jobs run unless explicitly selected.

### Artifact retention

Playwright workflows retain reports **3 days** (was 14).

### GitHub Actions billing alerts

If the org uses GitHub Actions metered billing, set budget alerts in **Organization → Settings → Billing** (or personal account equivalent). Watch for:

- Playwright browser install + 75-minute jobs on every PR (now disabled)
- Duplicate `npm run build` across workflows (PR smoke and the Sentry snapshot capture job both reuse `ci.yml`'s single `next-build` artifact now; manual `playwright.yml` reuses it too when one exists for the commit, falling back to its own build)

---

## Quick reference — what runs where

```
PR (paths: src/e2e/…)
  └─ (no a11y job on PRs since 2026-10-07; nightly.yml's pr-smoke-a11y job runs nightly)

main push
  └─ ci.yml → typecheck, lint, test, build
  └─ playwright.yml → smoke + full e2e + baseball seeded smoke

manual (workflow_dispatch)
  └─ playwright.yml → pick full_e2e / screenshots / baseball_seeded

Vercel
  └─ main only (production)
  └─ all other branches → ignored
```

---

## Related docs

- `docs/operations/VERCEL_ADMIN_DEPLOYS_RUNBOOK.md` — admin panel + API tokens
- `docs/operations/CI_RUNBOOK.md` — required checks and rerun commands
- `scripts/vercel-ignore-build.sh` — ignored build step script
