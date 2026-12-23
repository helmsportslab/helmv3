# The team's time zone from Settings, everywhere

**Pages:** P008 Settings, Team (where it is picked); the player's team hub, the
calendar's Find a time, CoachHelm Ask and its nightly summary (where it is
used).

## What a coach or player notices

- A team that isn't on Eastern time: a task due today is no longer marked
  overdue the evening before the day is over.
- Find a time draws the day in the zone the coach picked. If the zone doesn't
  load it says so, not a day on the wrong clock.
- CoachHelm's chat and its nightly summary say today and tomorrow by the same
  clock.

**Why:** the zone sits in two places. Settings writes `golf_team_settings`; six
readers read an older column on `golf_teams` that nothing writes.

**Code:** `src/lib/golf/team-timezone.ts` (`readTeamZone`), read by
`player-hub-data.ts`, `scheduling.ts`, `chat/context.ts` and
`ask-digest/run.ts`.

**Still on the old column:** What's new on Home, and the player's CoachHelm
chat. Their owners have the change.

**Tests:** `lib/golf/__tests__/one-team-zone.test.ts` (nothing new reads the old
column), `player-hub-team-zone.test.ts`, `scheduling.test.ts`,
`context-given-user.test.ts`, `ask-digest/__tests__/run.test.ts`.
