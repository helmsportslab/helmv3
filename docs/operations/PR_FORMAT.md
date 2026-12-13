<!-- markdownlint-disable MD013 -->
# Pull request format

Status: living. Owner decision 2026-12-13: "Your PRs need to be a lot more detailed." This is the format for
every pull request in this repository, from people and agents alike. The template
(`.github/PULL_REQUEST_TEMPLATE.md`) is the skeleton; this file says what goes in each part.
`docs/operations/PR_PIPELINE.md` (builders, fixers, the Handoff section) and `AGENTS.md` win where they disagree.

## Why it matters

- **The body is the history.** The repository squash-merges with the PR title as the commit subject and the PR
  body as the commit message (`scripts/github/apply-repo-settings.sh`). What you write here is what
  `git log` on main says forever.
- **Mission Control reads it.** `src/lib/admin/pr-body-parser.ts` turns five sections into the partner
  timeline: `## Summary`, `## Partner-readable summary`, `## Type of change`, `## Area` and
  `## Git Activity Timeline note`. It matches the headings exactly and stops a section at the next level-two (`##`) heading.
- **The next person starts here.** A fixer, a reviewer or Nick should understand what changed, what was proven,
  what was not, and what is still his call, without opening the commits or asking.

## The rules that apply to every section

1. **Keep every heading.** A section that does not apply says `None.` and, unless it is obvious, why
   (`None. No database or production change.`). Never rename a heading, and never add a level-two (`##`) heading inside a
   section: use level-three (`###`) headings for subsections, or the parser cuts the section short.
2. **Delete the guidance comments** before the PR is marked ready. They would land in main's history.
3. **Facts with numbers, not adjectives.** "412 / 412 tests passed", "the eyebrow's lines sit 37 px apart
   (were 48)", "3 of 8 players". Not "tests pass", "looks better", "most players".
4. **Name things exactly.** Paths (`src/clubhouse/styles/rounds.css`), commands (`npm run typecheck`), commit
   SHAs, run IDs, PR numbers, flags, tables. A reviewer can open each one.
5. **Report what failed or did not run, plainly.** A check that was skipped, failed, or failed on main too is
   named with its result and the reason. Never describe a check you did not run as passing, and never call
   something "verified" that was only reasoned about. "I think" and "should work" belong in Decisions or Risk.
6. **Behavior before code.** Say what a user, coach, player, partner or developer sees differently, then where
   the code changed.
7. **Plain words.** Short sentences, past tense for what was wrong, present tense for what it does now. Explain
   a term the first time (NA-9, RLS, a ratchet) or link where it is explained.
8. **No secrets or personal data.** No keys, tokens, `.env` values, emails, real player names or minors' data,
   in text or screenshots. Use demo and staging accounts. This repository's players include minors.
9. **No `@name` unless you mean to notify that person.** Write roles and code in backticks (`` `@types/node` ``).
10. **Keep it true after every push.** When the scope or a result changes, edit the body in the same round:
    update What changed and How it was verified, and add a line under `### Revisions` in What changed (date,
    head SHA, what changed and why). A body that describes an earlier version of the branch is a wrong body.

## The title

The title becomes the commit subject on main, followed by the PR number in brackets, for example `fix(calendar): ... (#2983)`.

- **Shape:** `type(scope): outcome`, lower case after the colon, no full stop, at most 72 characters.
- **type:** `feat` (new behavior), `fix` (a bug), `perf`, `refactor` (no behavior change), `docs`, `test`,
  `ci`, `build`, `chore`, `revert`.
- **scope:** the package or feature it touches, as the history uses it: `clubhouse`, `coachhelm`, `rounds`,
  `stats`, `calendar`, `ios`, `db`, `auth`, `admin`, `baseball`, `lift-lab`, `ci`, `docs`. Two scopes are
  joined with a comma (`fix(clubhouse,ios): ...`). A PR that spans many features uses the widest true scope.
- **outcome:** what is true after the merge, in the user's terms. `fix(calendar): events stay on their day
  after a timezone change`, not `fix: update calendar util`. `feat(ios): signed-in screenshots and audit`,
  not `iOS stuff`.

## Section by section

### Summary

Two to four sentences: what the PR does, who it is for, and why now. Name the outcome. Link issues
(`Closes #123`). A draft says what is left. Mission Control uses this as the problem text when the partner
summary is empty, so it must stand on its own.

### Partner-readable summary

Plain English for someone who has never seen the code, in exactly this shape, question marks included.
Mission Control removes "What was broken or missing?" up to its question mark and splits the problem from the fix
at "What changed?"; with a colon instead, it loses the problem text and shows the Summary in its place.
It looks for the labels with their punctuation first, so the same words inside a sentence ("hard to tell what
changed") are safe.

> What was broken or missing? Coaches saw practices on the wrong day after daylight saving.
> What changed? Events keep the team's timezone and show in local time.
> Why it matters? The spring onboarding demos show the right schedule.

No file names, no jargon, no internal codes. A tooling or docs PR still writes one ("What changed? Agents now
write pull requests in one detailed format, so the history explains itself.").

### Type of change

Tick every box that is true. A migration that also fixes a bug ticks both. Mission Control records the ticked
labels as written; do not reword them.

### Area

The first word is one of `golf`, `baseball`, `coachhelm`, `bridge`, `platform`, `mobile`, `shared` (the parser
also accepts the aliases in `pr-body-parser.ts`, such as `ios`, `ci` or `admin`). After it, name the screens or
packages: `golf · Clubhouse Calendar, Roster, Rounds`.

### Risk level

Tick one, then one line on why and who would notice. Pick the higher level when torn. Anything touching auth,
RLS, migrations, secrets, payments, cron, a destructive data path, or a shared primitive used across the app is at
least Medium; the first five are High.

### Git Activity Timeline note

One sentence, partner-readable, saying the outcome. n8n reuses it in the partner timeline.

### What changed

The longest section. Group by feature or screen with level-three subheadings (`### Calendar`, `### Shared`,
`### Tests`, `### Tooling`). Under each, one bullet per change:

- what was wrong or missing (what someone saw, with the setting: "at the largest Text Size in dark mode");
- what it does now;
- where (`path`, and the function or selector when the file is large).

Also list:

- **every test** added, changed or removed, and why. A changed assertion says what it asserted before;
- **generated files** that changed and the command that regenerated them (`npm run db:types`,
  `npm run clubhouse:catalog`);
- **config and records** changed (ratchet records, baselines, flags, env names; never env values);
- **anything reverted** inside the PR, with why;
- **`### Revisions`** at the end, once the PR has been reviewed or marked ready: one line per later push.

### Why this approach

The approach, the alternatives considered and why each was rejected, and the rule or decision it follows,
linked with its date (`docs/design/UI_CONSTITUTION.md` Article V; owner decision 2026-12-03 NA-9). A
mechanical change says `None. Mechanical: <what>`.

### How it was verified

A table of what actually ran, with the real result. Columns: Check, Command or method, Result.

- Results are counts and exit codes: `412 / 412 passed (31 files)`, `exit 0`, `0 findings`, `pass`.
- UI checks name the browser or device, the width, the settings and the screens:
  `Playwright WebKit, 402 px, light and dark, default and largest Text Size: Rounds, Roster`.
- Measurements say before and after, and how they were taken.
- Evidence that lives outside the PR (screenshots, logs, reports) is given by path.
- The run of a check that matters goes in once, against the head that is being merged. If the head changed after
  a run, say which SHA it ran on.

### Not verified and known failures

Everything a reviewer would otherwise assume passed:

- checks that fit the change but did not run, and why (`npm run build`: no `'use server'` surface changed;
  hitch tracing needs a real iPhone);
- checks that fail, with the failure, and whether they fail on main too (`npm run pr:status -- <n>` says);
- flaky or unexplained results, and anything you could not reproduce;
- what was only reasoned about, not observed.

`None.` is allowed only when every check that fits the change ran and passed.

### Screenshots and evidence

For UI changes: before and after, side by side, at phone width (402 px) and desktop where both change, in every
setting the change touches (light, dark, largest Text Size, Bold Text, Increase Contrast, Reduce Transparency).
Caption each with the screen, the setting and the data (demo or staging). Large sets are given by path
(`~/helm-audit-runs/<date>-<task>/...`) with one or two representative images inline.

For non-UI changes: the measurement, log excerpt (short, no secrets), query plan or report that proves the
claim, or `None.`

### Risk and rollback

- What could break, for whom, and how they would notice (an error, a wrong number, a missing screen).
- How to undo it: revert the PR, turn off a flag (name and default), or a forward migration (never a down
  migration on production).
- What a revert would not undo: rows written, notifications sent, files uploaded, caches filled.

### Database and production

For any migration, RLS, function, trigger or grant change:

- the migration file, forward-only, and whether it is held in `supabase/migrations/HELD.md`;
- the staging run: the migration plus its pgTAP checks in one transaction on `ybmwektreyrwjscxlogv` ending in
  `ROLLBACK`, with the result;
- `npm run test:rls` and `npm run db:types`, with results;
- the production plan after merge: who applies it (`scripts/db/apply.mjs`), in what order with other changes,
  and the `VERIFY` result once applied (added under Revisions).

Also any other production step the PR needs and does not do itself: a deploy (only when Nick asks), a flag
flip (owner only), an env var, a cron change, a dashboard setting. Name who does it. `None.` when nothing
touches a database or production.

### Decisions

Two lists:

- **Taken on a default:** the question, the default taken, and who should confirm it.
- **Left open for Nick:** the options, the trade-off of each, and the recommended one. One line each; detail
  goes in Why this approach.

Owner decisions this PR relies on are cited with their date.

### Reviewer guide

- Where to start reading and in what order.
- The riskiest files or hunks, and what to look for in each.
- What is generated, moved or mechanical and can be skimmed.
- The commands to try it locally, copied from what you ran.
- For a large PR (more than about 20 files or 500 lines of non-generated change), a short map: area to files.

### Follow-ups

Work found and left out on purpose, each with the reason and an issue link if one exists. Not a to-do list for
this PR: anything that must land with it is not a follow-up.

### Checklist

Tick only what is true for this PR. An unticked box needs a line in Not verified saying why.

### Handoff

Builders in the builder/fixer pipeline fill it as `PR_PIPELINE.md` describes. Everyone else writes
`Not a handoff.` under the heading.

## What each kind of change adds

These are in addition to the sections above, and go in the section named.

| Change | Must add |
| --- | --- |
| **UI (Clubhouse, admin, baseball)** | How it was verified: Playwright WebKit at phone width (the iOS app renders with WebKit), plus the Simulator or a real iPhone for fonts, safe areas, keyboard and feel. The design rule or UI constitution article it follows. Accessibility: VoiceOver names, 44 pt targets, Text Size up to AX3 on reading text. Screenshots in every setting it touches. |
| **Database migration, RLS, function, grant** | Database and production, in full. Who can read or write what before and after, per role. The `db-migration-reviewer` agent's result if it ran. |
| **Auth, roles, service role, PII, API route, webhook, storage** | What data reaches which user before and after. The `security-reviewer` agent's result. Minors' data called out explicitly. |
| **Server actions (`'use server'`)** | `npm run build` ran, with its result (CI's Next build is the build of record; say if you relied on it). |
| **iOS and the native shell** | `helm-ios verify` (or the stages run) with its report, the simulator and iOS version, device-only items not checked, and any App Store review impact (guideline 4.2 for web-wrapper behavior, privacy, push). |
| **CoachHelm and anything that calls a model** | Model and settings, prompt or tool changes, eval results before and after, and the cost per call or per day if it moves. |
| **Performance** | Before and after numbers, the instrument, the device or browser, and how many runs. |
| **CI, hooks, tooling** | Which jobs, steps or hooks change, the runner-minutes or wait it adds or saves, and a run that proves it (run ID). Anything it newly blocks or allows. |
| **Dependencies** | The package, from and to versions, why, the changelog items that matter, and the lockfile churn. A new dependency needs Nick's yes first; cite it. |
| **Docs and agent files only** | Which documents, what is now true that was not, and `npm run docs:check`. |
| **Revert** | What is reverted (PR or SHA), why, the evidence, and what the revert leaves in place. |
| **Merge train (several ready PRs batched)** | One level-three (`###`) group per included PR, with its number, its own verification line and its own risk. |

## Drafts, pushes and CI

- Open as a draft from the first push; CI skips drafts on purpose (`PR_PIPELINE.md`). The body can be partial
  while drafting, but Summary says what is left.
- Mark ready only when the body is complete and true for the head. A push to a ready PR starts a CI run and
  cancels the one in flight, so finish the body, then push once.
- After review or CI changes something, update the body in the same round (rule 10) and add the Revisions line.

## A worked example

A complete body for a small UI fix. It is illustrative: the bug, file names and numbers are made up. A large PR
has the same sections, only longer.

```markdown
## Summary

Calendar events created before a daylight-saving change showed one day early for coaches outside Eastern time.
They now stay on the day they were made for, in the team's timezone. Closes #<issue>.

## Partner-readable summary

What was broken or missing? After the clocks changed, some practices showed on the wrong day for coaches in
Central and Pacific time. What changed? Every event now remembers the team's timezone and shows in local time.
Why it matters? The spring onboarding demos show the right schedule.

## Type of change

- [x] Bug fix
- [ ] Feature / new behavior
(other boxes unticked)

## Area

golf · Clubhouse Calendar (month, week and list), Home's Up next

## Risk level

- [ ] Low: docs, copy, isolated UI, or a small contained fix
- [x] Medium: product behavior or a shared component changed
- [ ] High: ...

Medium: every calendar view and Home's Up next read the changed formatter; a wrong date would show for every
team, not just Central and Pacific.

## Git Activity Timeline note

Calendar events stay on the correct day after a timezone change.

## What changed

### Calendar
- Events made before a DST change drew a day early in Central and Pacific time: the day came from the
  viewer's offset, not the team's. `dayOf()` now takes the team timezone
  (`src/clubhouse/screens/calendar/model.ts`).
- Month, week and list views pass the team timezone (`views.tsx`); nothing else in them changed.

### Home
- Up next used the same helper and showed the same wrong day; it now passes the team timezone
  (`src/clubhouse/screens/home/CoachHome.tsx`).

### Tests
- `calendar-model.test.ts`: added three cases (an event on each side of the November change, in Eastern,
  Central and Pacific). No existing assertion changed.

## Why this approach

Storing the team timezone on each event was rejected: the team setting already exists
(`golf_team_settings.timezone`) and a copy would drift. The formatter takes it as an argument instead, as
Classes already does. Follows CH-2210 (Eastern when the setting is missing).

## How it was verified

| Check | Command or method | Result |
| --- | --- | --- |
| Unit tests | `npm run test:file -- src/clubhouse/screens/calendar src/clubhouse/__tests__/home.test.tsx` | 96 / 96 passed (7 files) |
| Typecheck | `npm run typecheck` | pass |
| Changed-file lint | `npm run check:changed` | pass |
| UI | Playwright WebKit, 402 px, staging demo coach with the team set to Pacific: month, week, list, Home | events on the right day; screenshots below |

## Not verified and known failures

- `npm run build`: not run; no `'use server'` surface changed. CI's Next build covers it.
- Real iPhone: not checked; nothing native changed.

## Screenshots and evidence

| Before (Pacific) | After (Pacific) |
| --- | --- |
| month view, practice on Sat 7 Nov | month view, practice on Sun 8 Nov |

Full set: `~/helm-audit-runs/2026-11-09-calendar-dst/`.

## Risk and rollback

A wrong timezone would move every event for that team by a day. Revert the PR to undo; nothing is written to the
database, so a revert leaves nothing behind.

## Database and production

None. No database or production change.

## Decisions

- Taken on a default: a team with no timezone shows Eastern (CH-2210). Nick to confirm it stays the default.
- Left open for Nick: None.

## Reviewer guide

Start at `model.ts` (`dayOf`), then the three callers. Try it with the demo coach and the team timezone set to
Pacific: `npm run dev`, then open Calendar.

## Follow-ups

- Practice uses its own date helper with the same pattern; not changed here (separate screen, separate tests).
  #<issue>.

## Checklist

- [x] The title is `type(scope): outcome` ...
(each line ticked only where true)

## Handoff

Not a handoff.
```

## For agents

- Draft the body in a file and pass it with `gh pr create --body-file <file>` or `gh pr edit <n> --body-file
  <file>`, so the formatting survives the shell.
- End the body with the attribution lines your harness gives you, after the Handoff section.
- When you update the PR after a push, edit the body in the same turn; do not leave the old one standing.
- A PR body is never a place to ask Nick a question you could answer yourself. Put real open calls in Decisions
  with your recommendation.
