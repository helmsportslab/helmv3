# Clubhouse: adding a new design

**Current state, rollout, rollback and what is left: [STATUS.md](STATUS.md).**
Read it first; it is the single source of truth for where Clubhouse stands.

## October 6 all-page audit (historical)

[ALL_PAGE_AUDIT.md](ALL_PAGE_AUDIT.md) inventories the flagged implementation
as of 2026-10-06 across all 15 page families and links its test and browser
evidence. [SMOOTHNESS_AUDIT.md](SMOOTHNESS_AUDIT.md) records the reproduced
appearance-store repair and remaining motion/profiling findings. Older
measurements below retain their original source and device scope. Production
state and release acceptance are tracked in [STATUS.md](STATUS.md).

How a page goes from a design in `design/handoff/` to a verified Clubhouse page
(the `golf_clubhouse_ui` flag it was once built behind was removed with Fairway
on 2026-11-14, #2527). This is the Foundation V2 process (D-60 to D-69; the
owner's plan is in `foundation-v2/`). What a design has to meet is in
`docs/design/DESIGN_GUIDE.md`, how the code behaves is in
`docs/clubhouse/BUILD_NOTES.md`, and `npm run clubhouse:check` enforces every
step marked (checked).

Where things live:

| What | Where |
| --- | --- |
| Current state, rollback, remaining work, open owner decisions; orientation map in [`ORIENTATION.md`](ORIENTATION.md) | [`STATUS.md`](STATUS.md) |
| The design guide: must-meets, principles, Nick's decisions, who decides | [`DESIGN_GUIDE.md`](../design/DESIGN_GUIDE.md) |
| Today's design values, generated from the tokens | [`DESIGN_LANGUAGE.md`](../../design/refresh/DESIGN_LANGUAGE.md) |
| How today's code behaves: boundaries, motion, haptics, change logs | [`BUILD_NOTES.md`](BUILD_NOTES.md) |
| Which screens exist, and which are rebuilt | `SCREENS.md` |
| Who each address is for (routing): **coach**, **player**, **shared** or **signed-out**, and the component each role gets | [`generated/CLUBHOUSE_ROUTE_MAP.md`](generated/CLUBHOUSE_ROUTE_MAP.md), from each manifest's `screens` and `config/clubhouse/other-routes.json` (checked) |
| Gates, decisions (latest: D-72 to D-79, 2026-10-19), questions, data gaps, verification log | `PROGRESS.md` (the overview) |
| Which handoff files are current | `design/handoff/VERSIONS.md` |
| One manifest per page: identity, routes, who each route is for (`screens`), features, paths, status, actions, held plans | `config/clubhouse/pages/P###-<slug>.json` |
| Every state and outcome, numbered | `catalog/<slug>.md` (CH- codes) and `config/clubhouse/bridge-contracts.json` (Bridge IDs) |
| The six page docs | `pages/P###-<slug>/` (PAGE, DESIGN, CONTRACT, WIRING, VERIFY, CHANGELOG) |
| The per-gate checklist | `screens/<slug>.md` |
| The phone spec | `phone/<slug>.md` |
| Held features and data | `held/features/`, `held/data/` |
| Every audit, plan and inventory: date, scope, status, pages touched | [`AUDITS.md`](AUDITS.md) (generated from `config/clubhouse/audits.json`; register a new audit doc there) |
| Read-only views of all of the above | `generated/` (never edit; `node scripts/clubhouse/registry.mjs sync` writes them) |
| Templates | `templates/`, `CHECKLIST_TEMPLATE.md`, `CATALOG_TEMPLATE.md` |

## Page IDs and numbers

- **Page IDs** are permanent (D-60): P001 Shell, P002 Home, P003 Roster,
  P004 Stats team, P005 Stats player, P006 Calendar, P007 Messages, P008
  Settings, P009 Qualifiers, P010 Team Hub, P011 Rounds (with Live rounds),
  P012 Classes, P013 CoachHelm (with What's New's catalog rows), P014
  Recruiting, P015 Auth (with onboarding), P016 Tournaments, P017 Practice
  (the list is `config/clubhouse/pages/`; `generated/CLUBHOUSE_PAGE_MAP.md`
  is its read-only view). A new page takes the next free ID when its
  build starts, and its Bridge namespace is its number (P010 is 10). A page
  that isn't being built yet has no ID. A page may have no catalog file of its
  own (P017 Practice: its rows are the "Practice:" rows of `catalog/coachhelm.md`,
  so its Bridge IDs are P013's).
- **CH- codes** (`catalog/README.md`) sit on elements (`data-ch-code`, or a
  component's `code` prop) and name the tests. They never change.
- **Bridge IDs** (D-68) are the namespace, a two-digit category and a
  two-digit item: `70612` is Messages, category 06, item 12. Each catalog
  row gets one through `config/clubhouse/category-map.json` (a default per
  catalog kind, plus named exceptions). `registry.mjs sync` mints them
  append-only; a minted ID never changes, and a retired one goes to
  `bridge-tombstones.json` and is never reused (checked). For now they are
  recorded only; nothing is sent to the Bridge until it is wired (owner).

## 1. Drop in the design

- Copy the owner's bundle into `design/handoff/` unchanged, and update
  `VERSIONS.md`: which boards are new, which files changed, and anything not
  taken (with the reason).
- Where the design's README disagrees with a logged decision or the rules,
  ask the owner and log the answer as a `D-n` decision. Nothing from
  Fairway is reused.

## 2. Register the page (checked)

- Add `config/clubhouse/pages/P###-<slug>.json` (copy a sibling): routes,
  roles, semantic features from `memory/registry.yml` (checked), the design
  files (checked), the implementation paths (checked once it is started),
  the `PROGRESS.md` row it reports to (checked), and its held plans.
- Add the page's row to `PROGRESS.md`, and a checklist copied from
  `CHECKLIST_TEMPLATE.md` to `screens/<slug>.md`.
- Classify every capability the design asks for:

  | Class | Meaning | What to do |
  | --- | --- | --- |
  | EXISTING | The backend already does it | Wire it |
  | PRESENTATION-ONLY | No backend change | Build it |
  | HELD-FEATURE | New server behaviour | Write a plan in `held/features/` (D-61) |
  | HELD-DATA | New schema, policy, storage or RPC | Write the migration with the first line `-- STATUS: WRITTEN — HOLD — NOT APPLIED`, a `HELD.md` row and a plan in `held/data/` (checked). Applying it: AGENTS.md "Invariants" |
  | OWNER-DECISION | The product meaning is open | Ask; log a `Q-n` and then its `D-n` |
  | BLOCKED | A dependency is missing | Log it in Data gaps |

- Map every figure to a table and column and every control to a server
  action. A figure the app can't produce is a data gap, shown honestly and
  never invented.

## 3. Write the contract before the build (checked)

Start the six page docs from `templates/` in `pages/P###-<slug>/`, and set
the manifest's `status.docs` to `current`. From then on:

- `CONTRACT.md` answers all 25 categories. Each is `Status: DEFINED` with
  its Bridge IDs, or `Status: N/A — reason`. Loading, empty, server error,
  offline, permission and accessibility are never N/A (D-69). Every page has
  its first-run and filtered empty states, its error toasts, its failed-load
  notices with Try again, its validation, and its offline and permission
  states.
- A contract with no catalog row (a success, an observability rule, a test)
  is added to `bridge-contracts.json` by hand, without a `chCode`, with the
  next free item in its category. It is `implemented` only with a `tests`
  list whose files exist and name its Bridge ID in a test title; otherwise it
  stays `reserved` (checked). Grep the page's own code for every claim: on
  Messages, two of the first twenty were wrong.
- Write only each category's `Status:` line and its notes. `registry.mjs
  sync` writes the contract tables (and the shell line where a section
  names the shell's contracts) from the registry, keeping the notes, so the
  file can't fall behind the catalog (checked).
- `WIRING.md` maps each action: control, component, handler, hook, server
  action, data, contract outcomes, tests. Meaningful actions get an
  `ACT-P###-NAME` in the manifest, whose Bridge outcomes must exist (checked).

## 4. Build (gates `desktop`, `wired`, `states`, `error-tracking`)

| What | Where |
| --- | --- |
| Screen components | `src/clubhouse/screens/<slug>/` |
| Server loader (one pass, reports each failed read, never throws for a partial read) | `src/clubhouse/data/<slug>.ts` |
| Route entry, role check, not-on-team and no-team states | `src/clubhouse/routes/<slug>.tsx`, called from the page under `src/app/golf/(dashboard)/dashboard/…` through `isClubhouseFor` |
| Nav: the page shows in Clubhouse only once listed | `CH_REBUILT_ROUTES` in `src/clubhouse/shell/nav.ts`, and tick it in `SCREENS.md` (checked) |
| Label every new route: coach, player, shared or signed-out | the page manifest's `screens` (one entry per route, plus one per query view that is a screen of its own), or `config/clubhouse/other-routes.json` for an old address; `clubhouse:check` fails on any unlabelled `page.tsx` under `src/app/golf` |
| Styles, `.ch-*` classes and `--ch-*` tokens only | `src/clubhouse/styles/<slug>.css` |
| Preview with sample data and every state (`?state=empty\|failed\|partial\|loading`) | `src/app/clubhouse-preview/[screen]/page.tsx`, fixtures in `src/clubhouse/preview/` |
| Mutations go through `useAction` (offline, slow, error toast, haptic, Sentry) | `src/clubhouse/lib/` |
| Each section in its own component inside a `SectionBoundary`, so a crash stays in that section | the screen |

## 5. Catalog and number every state (gates `states`, `motion`, `accessibility`)

- A new page's catalog starts from `CATALOG_TEMPLATE.md` at
  `catalog/<slug>.md`, with the next free page number in `catalog/README.md`
  and `CATALOG_PAGE` in `scripts/clubhouse/check.mjs` (checked).
- One row per state: toasts, validation, didn't load, empty, loading,
  confirm, motion, haptic, accessibility, network.
- Put the code on the element. A server-side fallback with no element is
  labelled with a comment naming its code.
- `src/clubhouse/__tests__/<slug>.test.tsx` names every test by the codes it
  forces. Kinds 0–5 must be used in code and named by a test unless the row's
  test column says `preview` (checked).
- Run `node scripts/clubhouse/registry.mjs sync` to mint the new rows'
  Bridge IDs, then list them in `CONTRACT.md` under their categories
  (checked). If a row needs a different category than its kind's default,
  add it to `category-map.json` with the reason before syncing.

## 6. Phone (gates `phone-spec`, `phone`)

iPhone only. The owner's phone board (`… - Mobile.html` in
`design/handoff/`, or `design/handoff/mobile/` for the v1 boards) is the
spec; a page without one waits, or has a draft the owner approves first.
Every step, including running it in the iOS app, is in `MOBILE.md`.

## 7. Verify (gates `performance`, `verified`)

    npm run -s typecheck
    npx eslint <changed files>
    npx vitest run src/clubhouse
    npm run -s clubhouse:check
    npm run clubhouse:a11y          # dev server on :3100; add the page and its
    states to CH_A11Y_PAGES first
    NODE_OPTIONS=--max-old-space-size=8192 npm run build   # when a server
    surface changed

Force every failure contract once (a loader that throws, an action that
errors, offline, invalid input, permission denied, an optimistic rollback);
a state never observed is not verified. Compare the page with the handoff
side by side at 1440px (and the phone at 402px), and record it in the page's
`VERIFY.md` and the `PROGRESS.md` verification log.

## 8. Update the truth in the same change

The manifest's status, the six page docs, the checklist, the `PROGRESS.md`
gates, the Bridge registry, the tests and any held plan must match reality
(checked where it can be). Then send the owner screenshots. Migrations and
deploys: AGENTS.md "Invariants".

Docs and screenshots move with the code: a page whose implementation changed
needs a change file in its `changes/` folder (`clubhouse:check` fails without
one),
and a visible change gets before and after screenshots, named and filed by
`npm run clubhouse:shots`, listed in the page's VERIFY.md `## Screenshots` table
and attached to the PR description, never committed. The steps and the naming
are in the next section. Each page's PAGE.md links its manifest, docs, code and
audits in a generated "Related" block, and [`AUDITS.md`](AUDITS.md) indexes
every audit and plan.

## Docs and screenshots in the same change

`clubhouse:check` fails a page whose implementation files changed since the
merge-base with `origin/main` (tests exempt) but which logged nothing.
It runs in CI (Static checks, full history) and reads uncommitted files too, so
a red gate can be another session's work in progress.

Log a change as a new file, never by editing a shared log: a page's entry is
`docs/clubhouse/pages/<P###-slug>/changes/<YYYY-MM-DD>-<slug>.md`, and a shared
piece (a file under `src/clubhouse/ui`, `lib` or `styles` that no page owns, or
a component several pages name) gets one entry in `docs/clubhouse/changes/`,
not one on each page. Each branch adds its own file, so parallel branches never
conflict on a log; the page `CHANGELOG.md` files keep the history from before
2026-10-22 and still satisfy the gate.

- **Visible change:** a change file holding one entry (the `## YYYY-MM-DD`
  block in `docs/clubhouse/templates/CHANGELOG.md`), plus before and after
  screenshots.
- **Naming:** `npm run clubhouse:shots -- name --page P### --surface <kebab>
  --role coach|player|none --viewport 402 --state <kebab> --phase
  before|after|baseline|evidence` prints the path, in the local gitignored store
  `.helm/screenshots/clubhouse/<P###-slug>/<YYYY-MM-DD>/`:
  `P###__surface__role__viewport__state__phase__sha7.png`. Then
  `clubhouse:shots -- record <file> --route <route>`.
- **Log:** one row per file in the page's VERIFY.md `## Screenshots` (label =
  file name, phase, commit, what it shows). Never invent rows.
- **Screenshots go in the PR description, never in git.** A capture left in a
  scratch dir (`clubhouse:shots -- check` warns) is filed with
  `clubhouse:shots -- import <file> --page P### ...`.
- **Gallery:** `clubhouse:shots -- gallery [--page P###]` builds a local HTML
  gallery per page (before and after side by side, filter by role and
  viewport) and opens it; `record` and `import` rebuild it.
- **Links:** each PAGE.md "Related" block and `docs/clubhouse/AUDITS.md` are
  generated by `registry.mjs sync`. A new audit or plan doc is registered in
  `config/clubhouse/audits.json` first; `clubhouse:check` fails an unregistered
  one and any relative markdown link under `docs/clubhouse/` that does not
resolve.
- **Behavior or state change:** also CONTRACT.md and the catalog, then
  `node scripts/clubhouse/registry.mjs sync`. A gate that moves in `PROGRESS.md`
  moves with evidence; the manifest `status` stays true.

## Screenshot log tooling repair — October 6

The screenshot log reads dated directories and ignores generated gallery
files. The regression imports a screenshot, generates its gallery and then
reads the log; this previously failed with ENOTDIR. The tooling is governed
by the Clubhouse docs; knowledge mapping reports no semantic feature owner
for scripts/clubhouse/shots.mjs.

## Quality tooling — October 6

[Quality tooling](QUALITY_TOOLING.md) documents the Chromium/WebKit popup
suite, reviewed visual baselines, CSS guard, measured-performance reader,
Next DevTools MCP and React profiler setup. Use `npm run clubhouse:quality`
for smoke checks and `npm run clubhouse:quality:full` for the larger matrix.

## Redesign flags

Retired. The redesign is the only version of each page (owner decision,
2026-11-07), and these flags were removed from `config/feature-flags.yml` with
the release train of 2026-11-11 (#2497).
`src/clubhouse/__tests__/redesign-shared-guards.test.ts` holds that none comes
back. `data-ch-refresh="on"` is now always set by `shell/ClubhouseFrame.tsx`.
The list below is the record of what they were.

- `clubhouse_refresh_v1` is the foundation. It sets `data-ch-refresh="on"` on
  the
  app root and scopes every rule the refresh adds. With it off, every screen
  renders
  as main.
- `clubhouse_classes_roster_home_v1`: see `memory/features/roster-team.md`.
- `clubhouse_stats_redesign_v1`: see `memory/features/stats-analytics.md`.
- The Messages redesign flag: see `memory/features/team-communications.md`.
- The CoachHelm flags: see `memory/features/coachhelm-ai.md`.
- The practice plan flag (`golf_practice_plans`) is retired: the plan page and its
  writes are always on (`memory/features/team-operations.md`, "Practice plans").

The redesign's migrations were written held; many have since been applied.
`supabase/migrations/HELD.md` is authoritative for each one's state.
