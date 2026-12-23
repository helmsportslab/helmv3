# Feature: Golf demo team (generated)

<!-- schema-drift-absent: golf_demo_ledger, golf_demo_begin, golf_demo_apply, golf_demo_remove, golf_demo_finish_rounds, golf_demo_tables, golf_demo_write_guard, golf_demo_generator, golf_demo_read_only, golf_demo_refresh_v1, golf_demo_writer, golf_lifecycle_write -->
<!-- The last five are a migration file name, an error DETAIL, a flag and two settings, not database objects. -->

The shared demo team (Demo University Golf, `DEMO_TEAM_ID` in
`src/lib/demo/config.ts`) is fully synthetic and regenerated around today, on
any day of the year: prospects are sent the demo link in the breaks too.
Launch readiness DD-01 to DD-18 (15 Nov 2026), except DD-14.

## Status

- Database: migrations `20261115211000_golf_demo_generator.sql`,
  `20261115211100_golf_demo_write_guard.sql` and
  `20261115211200_golf_messages_events_is_test.sql` are **applied in
  production** (16 Nov 2026, `supabase/migrations/HELD.md`).
- Daily cron: restores the demo login, then refreshes the team. The flag
  `golf_demo_refresh_v1` is gone; **the switch is the first run**. While the
  generator's ledger is empty the cron writes nothing to the team and answers
  `skipped: waiting for the first run`. The first production run is the owner's
  step (dry run, then `-- --apply`). From then on the cron answers 500 while the
  coverage check fails, and old rows the generator did not write can fail it
  until `scripts/sql/golf-demo-cleanup.sql` has dealt with them.

## How it works

1. **Generate** (`src/lib/golf/demo/generate.ts`, pure): `generateDemoTeam`
   takes today in the team's zone and a seed, and returns every row for 26
   tables (`DEMO_TABLES`, insert order). The roster and stories are in
   `story.ts`; the season calendar (fall qualifiers and tournaments, spring
   opener, breaks) in `calendar.ts`; the break messages, announcements and
   tasks in `offseason.ts`; hole-by-hole play with shots in
   `round-sim.ts`. Ids are stable (`stableUuid`), and each round draws from its
   own random stream, so a past round is identical on every later day (DD-04).
   No real name appears anywhere. The simulation is calibrated against the
   eight real teams on staging (read-only, 15 Nov 2026, 1,061 full rounds):
   scoring, putts, one- and three-putts, chip-ins, greens, fairways,
   scrambling, penalties, par 3/4/5 averages and every strokes-gained
   category (computed by the production function from the generated shots)
   fall inside the real teams' range. The invented courses play to the real
   teams' course length, and every hole's yardage fits its par
   (`YARDS_FOR_PAR`, checked when `story.ts` loads).
2. **Plan** (`writer.ts`, `planDemoWrite`): diffs the dataset against the
   ledger (row key to a 24-hex hash of the row). New and changed rows are sent,
   and rows the generator wrote that are no longer generated are removed. Each
   generated round is "finished" once its holes and shots are in, via its own
   ledger entry (`golf_rounds#finished`).
3. **Apply** (`applyDemoWrite`): parents first, children before their parents
   on removal. It goes through four service-role functions of migration
   20261115211000: `golf_demo_begin`, `golf_demo_apply`, `golf_demo_remove`
   and `golf_demo_finish_rounds`. They refuse any team but the demo team and
   any table outside the 26. They **skip a row that exists but is not in the
   ledger**, so the generator never overwrites or deletes a row it did not
   write. Finishing recomputes round totals from holes and refreshes player
   stats.
4. **Check** (`coverage.ts`, `snapshot.ts`): `readDemoSnapshot` reads every
   demo-team row in the covered tables, whoever wrote it, and
   `checkDemoCoverage` checks it the way a prospect sees it. The checks cover
   the roster, test rows, future or abandoned rounds, headers equal to hole
   sums, one shot per stroke, no shared scorecards, and believable putting
   (within the real teams' range: 31.2 to 34.4 per 18, three-putts 4.3% to
   14.2%). They also cover seed tags, weekdays in copy, fresh rounds and
   upcoming events (required all year; three events in two weeks in a term, one
   in a break or as a term winds down), tournaments and lineups, qualifiers
   closed and scored, practice plans (the last eight sessions and the first one
   back at least, breaks included), attendance, and the season row (DATA-04).

### Between the terms

`calendar.ts` `offSeason` covers late summer, winter and summer of each
academic year. About two days a week (never 24, 25, 31 Dec, 1 Jan, 4 Jul or
Thanksgiving) players log a practice round at their `breakVenue`; a player who
has not played for ten days always goes. There is a weekly team video call,
an optional range session and lift the week before "Players report back",
and coach messages, announcements and tasks. None of it takes attendance, and
a task past its due date is completed. In a term, a player two weeks without a
round goes out on a Saturday. These own rounds have their own shot-detail
sequence, so adding them never changes a scheduled round.

`refresh.ts` (`refreshDemoTeam`) runs all four steps: it loads the team zone,
the coach to write as (`DEMO_COACH_EMAIL` if that coach is on staff, else the
primary coach) and the team channel. A dry run calls only `golf_demo_begin`
with pruning off.

## Entry points

| What | Where | Writes |
|---|---|---|
| Daily cron, 09:35 UTC | `src/app/api/cron/golf-demo-refresh/route.ts` | only after a first run by hand (ledger not empty); 500 when the refresh or the check fails |
| By hand | `npm run golf:demo:refresh` (dry run), `-- --apply`, `-- --full`, `-- --no-db --today YYYY-MM-DD` | with `--apply` |
| Read-only check | `npm run golf:demo:verify` | never |
| Owner SQL | `scripts/sql/strip-demo-seed-tags.sql`, `scripts/sql/golf-demo-cleanup.sql` (part A any time, part B after the first run, part C optional: player logins off the demo roster) | when the owner flips ROLLBACK to COMMIT |

Both scripts refuse a production Supabase URL unless `HELM_ALLOW_PRODUCTION=1`.

## The write guard (DD-13)

`20261115211100` puts a trigger, `golf_demo_write_guard`, on 18 tables. It
refuses any write by a signed-in user (`auth.uid()` set) to a row whose team,
found directly or through its parent, is the demo team. It raises 42501 with
DETAIL `golf_demo_read_only`. Writes with no signed-in user (service role,
crons, SQL) pass, and so do writes carrying the generator's mark
(`helm.golf_demo_writer = 'generator'`). The app's message, poll, attachment
and practice-plan actions are `demoSafe` and show "This is a shared demo team:
changes are not saved." `isGolfDemoRefusal` (`src/lib/demo/golf-read-only.ts`)
recognises both the app and the database refusal.

## Traps

- A trigger of migration 20261202130000 adds an "our team" field row to every
  new tournament. The writer deletes that stand-in (a direct service-role
  delete, demo tournaments only) before it writes its own.
- The same migration freezes scores of an official tournament or a final round.
  The writer holds such a tournament open (not official, rounds upcoming) while
  it writes, then closes it; tournaments are removed before their children, and
  a tournament leaves the window before any of its rounds does. A new freeze or
  trigger on these tables can break the run: try `-- --apply --full` on staging.

- The round lifecycle guard keeps completed rounds. Under the owner mark
  (`helm.golf_lifecycle_write = 'atomic'`) it returns NEW, which a DELETE does
  not have, so **the delete is skipped without an error**. `golf_demo_remove`
  and the cleanup SQL set the round to `abandoned` under the mark, clear the
  mark, then delete.
- Any change to `round-sim.ts` or `story.ts` reshuffles every random draw:
  bump `GENERATOR_VERSION`, recheck the figures against the real teams, and
  pick a `DEFAULT_SEED` whose draw still tells each story (the story tests in
  `generate.test.ts` fail otherwise; about 1 seed in 150 passes them all).
- `DEMO_TABLES` and the SQL array in `golf_demo_tables()` must match;
  `writer.test.ts` checks it.
- After changing a function in the migration, regenerate the declarative
  mirror (`supabase/schemas/functions/*.sql`, `triggers/golf.sql`) from a
  dump of a local database with the migration applied.
- The QA environment is `staging-qa` in `momentic.config.yaml`. The QA
  accounts belong on a QA team, never on the demo team.

## Tests

- `src/lib/golf/demo/__tests__/`: generator, coverage, days across the year
  (`year-round.test.ts`), writer (fake port, day by day, foreign rows, frozen
  scores), refresh (fake Supabase client with the stand-in row and freeze).
- `src/app/api/cron/golf-demo-refresh/__tests__/route.test.ts`.
- pgTAP: `supabase/tests/rls/golf_demo_generator.sql`,
  `supabase/tests/rls/golf_demo_write_guard.sql`.

## Old rows are set aside, not deleted (2026-12-23)

The owner chose updates over deletes for the rows the generator did not write:
old memberships inactive, their unfinished rounds abandoned and off their
qualifier, old posts, tasks, qualifiers and trips `is_test`, old team messages
deleted (the app's own soft delete), old insights archived. The check leaves those
rows out (`visibleToCoach` in `snapshot.ts`), so they do not fail the daily job.
`scripts/sql/golf-demo-cleanup.sql` still deletes and was not used.

- `is_test` does not hide an event or a message: no Clubhouse screen filters on
  it for those two, so the check still counts them. To set one aside, filter the
  screens first, or (messages) use the soft delete.
- Old players are still named under Inactive on Roster, with their past rounds,
  and the check no longer reads those rounds.
