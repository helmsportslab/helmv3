# Branch protection on `main`

This describes what GitHub enforces. It was read from the API on 2026-12-24. The
API is the truth, so read it again before relying on this file:

```bash
gh api repos/helmsportslab/helmv3/branches/main/protection
gh api repos/helmsportslab/helmv3/rulesets
```

## Required status checks (six)

| Context | Comes from |
| --- | --- |
| `CI aggregate` | `ci.yml`: static checks, World Model, TypeScript, lint, unit tests, Next build, Supabase lint and RLS tests |
| `Review Gate aggregate` | `review-gate.yml`: the review linters and the custom semgrep rules |
| `Analyze (actions)` | `codeql.yml` |
| `Analyze (javascript-typescript)` | `codeql.yml` |
| `Analyze (python)` | `codeql.yml` |
| `block-historical-edits` | `migration-lockdown.yml` |

## Other settings

| Setting | State |
| --- | --- |
| Require branches to be up to date (`strict`) | Off (owner decision, 2026-08-20) |
| Merge queue | None. Add `merge_group` triggers to the workflows before enabling one |
| Required approving reviews | 0 (stale approvals are dismissed) |
| Require conversation resolution | Off |
| Require linear history | On |
| Allow force pushes and deletions | Off |
| Enforce for administrators | **Off**: an admin can merge past the required checks (see `config/control-plane-gaps.json`) |

## What green does not prove

GitHub enforces nothing below. `npm run pr:land` does, so use it to merge.

- **Other bases.** Only `main` is protected. A PR into any other branch has no
  required check, and CodeQL does not run on it.
- **Follow-up pushes.** To save runner time, a push to an open PR runs only the
  related tests, skips Next build and Supabase/RLS, and skips the CodeQL scan,
  while all six contexts can still be green. `pr:land` refuses such a head and
  starts the full runs.
- **A moving `main`.** With `strict` off and no merge queue, checks ran against
  the main of that moment. `pr:land` tries the merge against current main for
  conflicts and duplicate Bridge IDs or CH codes; it does not re-run the tests.

## Before changing the required list

A required context is matched by name against what actually posts. A name that
nothing posts blocks every PR, and a check that skips a whole class of PR waves
that class through. List the names that really post first:

```bash
gh api "repos/helmsportslab/helmv3/commits/<sha>/check-runs?per_page=100" --jq '.check_runs[].name'
```

`CodeQL` is not one of them: the workflow posts the three `Analyze (...)` names.
`Smoke checks` was removed on 2026-09-02 because it repeated Next build.
