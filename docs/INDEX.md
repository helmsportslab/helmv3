# Helm knowledge index

The one starting map. Read the row for what you are touching and nothing else. Trust order:
live state and generated files, then code and tests, then the documents below, then history.

## Features
| Feature | Also called | Hub |
| --- | --- | --- |
| Clubhouse | GolfHelm UI, the dashboard | `docs/features/clubhouse/README.md` |
| CoachHelm | the AI coach, Ask, insights | `docs/features/coachhelm/README.md` |
| Rounds and shot tracking | round entry, scorecard, live rounds | `docs/features/rounds-and-shot-tracking/README.md` |
| Stats | strokes gained, scoring, trends | `docs/features/stats/README.md` |
| Calendar | events, schedule | `docs/features/calendar/README.md` |
| Qualifiers | qualifying rounds, standings | `docs/features/qualifiers/README.md` |
| Messages | chat, threads, polls | `docs/features/messages/README.md` |
| Roles and permissions | RLS, coach/player/staff/admin | `docs/features/roles-and-permissions/README.md` |
| Helm Bridge | admin spaces, ops | `docs/features/helm-bridge/README.md` |
| CRM | coach outreach, demo visits, email | `docs/features/crm/README.md` |
| iPhone app | TestFlight, App Store, the native shell | `docs/features/ios-app/README.md` |
| BaseballHelm | baseball app | `docs/features/baseballhelm/README.md` |
| Lift Lab | lifting | `docs/features/lift-lab/README.md` |

Each hub has the same sections: purpose, behavior (Nick confirms), code pointers, references, checks.

## Clubhouse pages: every feature, button and component
These are the approved behavior docs. Each page folder has PAGE, DESIGN, CONTRACT, WIRING and VERIFY;
the catalog numbers every state (`data-ch-code`); the manifest lists every action.

| Page | Behavior, design, wiring | Every state (errors, empty, loading, toasts) | Every button and action |
| --- | --- | --- | --- |
| P001 — Shell | [page docs](../docs/clubhouse/pages/P001-shell/PAGE.md) | [catalog](../docs/clubhouse/catalog/shell.md) | [manifest](../config/clubhouse/pages/P001-shell.json) (8 actions) |
| P002 — Home | [page docs](../docs/clubhouse/pages/P002-home/PAGE.md) | [catalog](../docs/clubhouse/catalog/home.md) | [manifest](../config/clubhouse/pages/P002-home.json) (22 actions) |
| P003 — Roster | [page docs](../docs/clubhouse/pages/P003-roster/PAGE.md) | [catalog](../docs/clubhouse/catalog/roster.md) | [manifest](../config/clubhouse/pages/P003-roster.json) (18 actions) |
| P004 — Stats (team) | [page docs](../docs/clubhouse/pages/P004-stats-team/PAGE.md) | [catalog](../docs/clubhouse/catalog/stats-team.md) | [manifest](../config/clubhouse/pages/P004-stats-team.json) (5 actions) |
| P005 — Stats (player) | [page docs](../docs/clubhouse/pages/P005-stats-player/PAGE.md) | [catalog](../docs/clubhouse/catalog/stats-player.md) | [manifest](../config/clubhouse/pages/P005-stats-player.json) (9 actions) |
| P006 — Calendar | [page docs](../docs/clubhouse/pages/P006-calendar/PAGE.md) | [catalog](../docs/clubhouse/catalog/calendar.md) | [manifest](../config/clubhouse/pages/P006-calendar.json) (28 actions) |
| P007 — Messages | [page docs](../docs/clubhouse/pages/P007-messages/PAGE.md) | [catalog](../docs/clubhouse/catalog/messages.md) | [manifest](../config/clubhouse/pages/P007-messages.json) (20 actions) |
| P008 — Settings | [page docs](../docs/clubhouse/pages/P008-settings/PAGE.md) | [catalog](../docs/clubhouse/catalog/settings.md) | [manifest](../config/clubhouse/pages/P008-settings.json) (29 actions) |
| P009 — Qualifiers | [page docs](../docs/clubhouse/pages/P009-qualifiers/PAGE.md) | [catalog](../docs/clubhouse/catalog/qualifiers.md) | [manifest](../config/clubhouse/pages/P009-qualifiers.json) (17 actions) |
| P010 — Team Hub | [page docs](../docs/clubhouse/pages/P010-hub/PAGE.md) | [catalog](../docs/clubhouse/catalog/hub.md) | [manifest](../config/clubhouse/pages/P010-hub.json) (14 actions) |
| P011 — Rounds | [page docs](../docs/clubhouse/pages/P011-rounds/PAGE.md) | [catalog](../docs/clubhouse/catalog/rounds.md) | [manifest](../config/clubhouse/pages/P011-rounds.json) (11 actions) |
| P012 — Classes | [page docs](../docs/clubhouse/pages/P012-classes/PAGE.md) | [catalog](../docs/clubhouse/catalog/classes.md) | [manifest](../config/clubhouse/pages/P012-classes.json) (6 actions) |
| P013 — CoachHelm | [page docs](../docs/clubhouse/pages/P013-coachhelm/PAGE.md) | [catalog](../docs/clubhouse/catalog/coachhelm.md) | [manifest](../config/clubhouse/pages/P013-coachhelm.json) (5 actions) |
| P014 — Recruiting | [page docs](../docs/clubhouse/pages/P014-recruiting/PAGE.md) | [catalog](../docs/clubhouse/catalog/recruiting.md) | [manifest](../config/clubhouse/pages/P014-recruiting.json) (9 actions) |
| P015 — Auth | [page docs](../docs/clubhouse/pages/P015-auth/PAGE.md) | [catalog](../docs/clubhouse/catalog/auth.md) | [manifest](../config/clubhouse/pages/P015-auth.json) (3 actions) |
| P016 — Tournaments | [page docs](../docs/clubhouse/pages/P016-tournaments/PAGE.md) | [catalog](../docs/clubhouse/catalog/tournaments.md) | [manifest](../config/clubhouse/pages/P016-tournaments.json) (16 actions) |
| P017 — Practice | [page docs](../docs/clubhouse/pages/P017-practice/PAGE.md) | [catalog](../docs/clubhouse/catalog/practice.md) | [manifest](../config/clubhouse/pages/P017-practice.json) (13 actions) |

## Cross-cutting
| Topic | Start here |
| --- | --- |
| Is it live? | `npm run release:status`: what the site serves and what is merged but not deployed |
| The database: which project, what is applied, how to change it | `docs/database/README.md` |
| Clubhouse design | `design/refresh/DESIGN_LANGUAGE.md`, `src/clubhouse/styles/tokens.css` |
| Fairway design (baseball, Lift Lab and the older admin screens) | `src/styles/design-tokens.css` |
| Checks and CI | `docs/operations/GATES.md`, `docs/operations/CI_RUNBOOK.md` |
| Pull requests (title, body, handoff) | `docs/operations/PR_FORMAT.md`, `docs/operations/PR_PIPELINE.md` |
| Deploy and rollback (who may: `AGENTS.md` "Invariants") | `docs/setup/DEPLOY.md` |
| Decisions: what Nick decided, when, and what it replaced | `docs/decisions/README.md` |
| Handoffs: work that is not finished | `node scripts/handoffs.mjs --open` |
| Pictures of screens, and evidence from past work | "Pictures and past evidence" below |
| Environment and services | `docs/setup/ENVIRONMENT_VARIABLES.md`, the `helm-tools` skill |
| Errors and monitoring | `docs/operations/SENTRY_MONITORS.md`, the `helm-sentry` skill |
| Worktrees and disk | `docs/operations/WORKSPACES.md` |
| How the agent layer works | `docs/agents/README.md` |

## Pictures and past evidence

- **A picture of a screen:** `npm run screens:find -- calendar player phone`
  prints its path and says whether it is live. The set is in
  `~/helm-audit-runs/gallery/` on Nick's Mac; `npm run screens:gallery` takes a
  new one.
- **A screen as it looks now:** take it yourself with the `ux-check` skill. The pictures that CI compares against, and
  how to renew them, are under "Pixel regression" in `docs/clubhouse/QUALITY_TOOLING.md`.
- **Evidence from past work** (audits, before-and-after pictures, logs) is on Nick's Mac, one folder per task:
  `~/helm-audit-runs/<date>-<task>/`. `~/helm-audit-runs/INDEX.md` lists every folder; `node scripts/handoffs.mjs`
  writes it.
- **Design pictures from the autumn redesigns** are on the same Mac in `~/helm-archive/design-screenshots/`, under the
  path they had in this repo.

## History (read only when asking why)
Incidents and old plans: `memory/incidents/`, `docs/archive/`,
dated files in `docs/operations/` and `docs/clubhouse/`, and merged PRs. They explain the past; they
do not override code, tests or a hub. The previous agent instructions are in
`docs/archive/agent-layer-2026-12/`.
