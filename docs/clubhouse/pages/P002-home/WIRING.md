# P002 — Home: wiring map

<!-- clubhouse:release-audit:start -->
## Current ownership audit — 2026-10-06

Root: `src/clubhouse/screens/home`. The AST inventory found 14 source files, 2
overlay/control sites and 2 motion nodes. Coach/player Home, latest-round
expansion, round sheet and partial-data cards.

Exact call sites, direct package imports, responsive styles and mapped tests
are in the [all-page audit](../../ALL_PAGE_AUDIT.md#p002-home). Shared
Modal/Menu/PhoneScreen owners and shell behavior are audited once there;
counts include wrappers rather than unique popups.
<!-- clubhouse:release-audit:end -->

## Home's cards — 2027-01-01

The board both roles have, in order. This table is current; where an older section below differs, this one is right.

| Card | File | Reads | Opens | Who |
| --- | --- | --- | --- | --- |
| Up next | `UpNextSlot.tsx` | `phone.next`, `after` / `next`, `after` | the event, Accept (player), Nudge (coach) | both |
| Today's plan | `TodaysPlan.tsx` | the Practice loader; with no practice today, the week's next practice from `week.days` | Practice; the next practice opens on Calendar (CTL-P002-116) | both |
| This week | `WeekTile.tsx` | `week.days[].events` (`loadHomeWeek`, the rows `eventCount` counts) | a day in the calendar (106), an event in the calendar or, for a trip with no event of its own this week, Travel (113, iPhone), the calendar (105) | both; a player never sees a meeting they aren't invited to |
| Waiting on you | `QueueTile.tsx` | `queue` (`loadCoachQueue`) | a kind's screen (112), the sheet (107), its rows (097) and events (114) | coach |
| From your coach | `QueueTile.tsx` | `asks` | the sheet, where they are answered | player |
| Team scoring | `ScoringTile.tsx` | `phone.form` | Team stats on the same range (100) | coach |
| Scoring | `ScoringTile.tsx` | `scoring`, `scoringLast10`, `sgPerRound`, `handicap` | My stats (101) | player |
| The team's game | `GameTile.tsx` | `legs` (`teamLegs`) | Stats (108), a named player's part (109) | coach |
| Your game | `GameTile.tsx` | `legs` (`legRows`), own figures only | My stats (115) | player |
| Players | `PlayersTile.tsx` | `leaderboard.rows` | Team stats (110), a player's season (111) | coach only |
| Recent rounds, Your rounds | `RoundsTile.tsx` | `latestRounds` / `latest` | Rounds (099), a round's recap (098) | both |

Numbers in brackets are the last three digits of `CTL-P002-`. Home writes two things, both a player's own: Accept
(`respondToEvent`) and Got it (`acknowledgeAnnouncement`).

## Entry point

```text
Route:                   /golf/dashboard
Page:                    src/app/golf/(dashboard)/dashboard/page.tsx (Clubhouse only since 2026-11-14; no flag,
                         no Fairway branch). There is no route adapter in src/clubhouse/routes/: the page branches
                         on the dashboard role (getGolfDashboardRole) itself. `?range=` picks Team scoring's window
                         (parseFormWindow, formWindowSpan in data/span.ts: Last 10, Season, All time)
Coach:                   no team: CoachHomeNoTeam (CH-2307); else loadCoachHome beside loadLiveRounds
                         (data/live-rounds.ts) -> CoachHome
Player:                  resolveClubhouseTeam (src/clubhouse/routes/team.ts);
                         no team: PlayerHomeNoTeam (CH-2313); else loadPlayerHome beside loadPlayerLive -> PlayerHome
Server loaders:          src/clubhouse/data/home.ts loadCoachHome (and the shared homeClock, loadHomeWeek,
                         latestWithHoles); src/clubhouse/data/player-home.ts loadPlayerHome
                         (each failed read logs through chLogServer('home', …) and never throws)
Screens:                 CoachHome.tsx -> HomeActions, DeskNext, CoachQueue, LiveNowCard, ClassHomeLine, Week,
                         LatestRound, TeamScoring, TeamGame | HomePhone.tsx (useChPhone, 820px) -> UpNext,
                         CoachQueue, CoachLatest, TeamScoring, TeamGame, NewEventLink
                         PlayerHome.tsx -> Week, LatestRound (mine), PlayerGame, OwnLiveCard, TeammatesLiveCard,
                         CoachAsks | PlayerHomePhone.tsx
Skeleton:                src/clubhouse/screens/home/HomeSkeleton.tsx (CH-2401), declared once by
                         src/app/golf/(dashboard)/dashboard/loading.tsx (the same page shape for both roles since
                         2026-11-15; ClubhouseSwitch and the duplicate (dashboard)/loading.tsx are gone)
```

## End-to-end graph

```text
UI (CoachHome / HomePhone, PlayerHome / PlayerHomePhone, Week, LatestRound, CoachLatest, TeamScoring, TeamGame,
    CoachQueue, the live cards, PlayerGame, Countdown)
↓
Action (a link, the latest-round pager, the Scoring and Team scoring windows, the N key, Add event in place,
        Try again: Home has no write of its own; an event saved from the in-place editor is Calendar's write)
↓
Client controller: none for data (no client fetch); useNow and Countdown keep the clock; RefreshNotice -> router.refresh
↓
Server: the dashboard page (session, role, team, ?range=) -> loadCoachHome + loadLiveRounds | loadPlayerHome +
        loadPlayerLive (the signed-in user's own client); getEventEditorInputs on a press of Add event
↓
Data: golf_team_settings, golf_team_members, golf_players, golf_teams, golf_coaches, golf_conversations, golf_events,
      golf_event_attendance, golf_rounds, golf_holes, golf_round_stats_cache, golf_pga_standards,
      golf_travel_itineraries, and Waiting on you's tables (DATA-COACH-HOME)
↓
Contract outcomes: CONTRACT.md (Bridge IDs 2ccii, catalog CH-2xxx)
↓
Bridge: recorded, not wired (D-68)
↓
Tests: src/clubhouse/__tests__/home.test.tsx (the route, Coach Home, the coach loader), player-home.test.tsx (Player Home,
       its loader, the countdown)
```

## Actions

Each action's record is in `config/clubhouse/pages/P002-home.json` (`actions`),
and the whole list is readable in
`docs/clubhouse/generated/CLUBHOUSE_ACTION_MAP.md`. Home has no write, so no
action goes through `useAction` and none has an offline refusal of its own (the
shell's Try again offline is 10704).

| Action | Control | Handler | Service | Data | Contracts |
| --- | --- | --- | --- | --- | --- |
| ACT-P002-OPEN-COACH-HOME | Opening `/golf/dashboard` as a coach | `GolfDashboardPage` (coach branch) | `loadCoachHome` | the coach's team, see Data | ready 20101 · loading 20201 · role 20801 · team 20802 · no team 20407 · first run 20408 · week fails 20601 · timezone 20618 |
| ACT-P002-OPEN-PLAYER-HOME | Opening `/golf/dashboard` as a player | `GolfDashboardPage` (player branch) | `loadPlayerHome` | the player's own rounds and the team's week | ready 20102 · loading 20201 · role 20801 · team 20802 · no team 20413 · first run 20412 · own rounds 20803 · names 20804 · rounds fail 20615 · scrambling 20616 |
| ACT-P002-MESSAGE-TEAM | Message team (coach header) | link built in `HomeActions` | the team chat id from `loadCoachHome` | golf_conversations | links 20103 · chat does not load 20608 |
| ACT-P002-FIRST-RUN-INVITE | Invite players (coach first run, desktop and phone) | link built in `HomeFirstRun` (`CoachHome.tsx`) | none | none | links 20103 · first run 20408 · opens Roster's invite sheet (`/golf/dashboard/roster?invite=1`, P003 30102) |
| ACT-P002-NEW-EVENT | New event, or N (coach header) | `HomeActions` (link and key handler) | none | none | links 20103 · N 21801 · light tap 21702, 21703 |
| ACT-P002-QUICK-ADD-EVENT | Quick event types, Add event, Plan (coach phone) | links in `NoEvents` and `Today` | none | none | links 20103 · nothing ahead 20409 · taps 21703 |
| ACT-P002-OPEN-EVENT | Up next, a Today row | `UpNext`, `Today` | none | none | links 20103 · clock 20301 · breadcrumb 22301 |
| ACT-P002-OPEN-WEEK-DAY | A day in the week strip (phone) | `WeekStrip` | none | none | links 20103 · read as words 21802 |
| ACT-P002-PAGE-ROUNDS | Previous, Next round | `step` in `LatestRound`; the pager in `PlayerHomePhone` | none | none | tick 21701, 21703 · position announced 21804 |
| ACT-P002-OPEN-ROUND | A latest round (coach phone) | `RoundSheet` via `Rounds` | none | none | links 20103 · tick 21703 · breadcrumb 22301 · posted as a total 20403 · holes fail 20603 |
| ACT-P002-OPEN-PLAYER-STATS | A leaderboard row, the latest round's stats link (coach), the phone Latest rounds header's Team stats (Q-79) | links in `Leaderboard.Row`, `LatestRound` and `Rounds` (phone) | none | none | links 20103 · hover and press 21602 |
| ACT-P002-MESSAGE-COACH | Message coach (player) | link built by `messageCoachHref` | `coachFor` (in `loadPlayerHome`) | golf_teams, golf_coaches | coach found 20805 · links 20103 · tap 21703 · Messages side 70801 (CH-7001) |
| ACT-P002-CHOOSE-SCORING-WINDOW | Rounds shown: Last 5, 10, 20 (player) | `Segmented` in `Scoring` | none | none | tick 21703 · too few rounds 20410 |
| ACT-P002-QUEUE-JOINS | "N join requests" in Waiting on you (coach, desktop, phone, first run) | link built by `queueParts` (`CoachQueue.tsx`) | `loadCoachQueue` (data/home-queue.ts) | golf_team_join_requests (the sidebar badge's count) | links 20103 · counts as its screen 20104 · a part fails 20621 |
| ACT-P002-QUEUE-REPLIES | "N replies missing" | `queueParts`: the event in Calendar when one event holds them, Calendar when more do | `loadCoachQueue` | golf_events, golf_event_attendance, golf_team_settings | links 20103 · 20104 · 20621 |
| ACT-P002-QUEUE-TASKS | "N tasks overdue" | `queueParts` → Team Hub `?tab=tasks` | `loadCoachQueue` (Hub's `taskStatus`, `overdueTaskCount`) | golf_tasks, golf_task_assignments | links 20103 · 20104 · 20621 |
| ACT-P002-QUEUE-POSTS | "N posts awaiting acknowledgement" | `queueParts` → Team Hub `?tab=ann` | `loadCoachQueue` (`getAnnouncementsWithMeta`, Hub's `notAckedFor`, `unackedPostCount`) | golf_announcements, golf_announcement_recipients, golf_announcement_acknowledgements, the roster | links 20103 · 20104 · 20621 |
| ACT-P002-QUEUE-CLOSE | "Close Fall Qualifier" | `queueParts` → that qualifier's page | `loadCoachQueue` (Qualifiers' `endedLive`, on the team's day) | golf_qualifiers, golf_team_settings | links 20103 · 20104 · 20621 |
| ACT-P002-NUDGE-NEXT | Nudge on the desktop week's Next row (coach) | `nextReplies` (`Week.tsx`), DayCard's `nudgeDraft` | none | none (the week's replies) | links 20103 · role 20806 · replies fail 20609 |
| ACT-P002-OPEN-LEG-PLAYER | A name in Gains most / Loses most, Team stats (coach, desktop and phone) | `legPlayerHref` (`TeamLegs.tsx`) | `teamLegs` (in `loadCoachHome`) | golf_rounds, golf_teams, golf_round_stats_cache, golf_pga_standards | links 20103 · four parts 20105 · 20414, 20415, 20619, 20620, 20622 |
| ACT-P002-OPEN-COACHHELM-PLAYER | CoachHelm in the player peek and the phone's round sheet | `coachHelmPlayerHref` (`ui/PlayerPeek.tsx`), `RoundSheet` | none | none | links 20103 · peek CH-1832 (11821) |
| ACT-P002-TRY-AGAIN | Try again on a notice | `RefreshNotice` -> `router.refresh` | none | none | 21402 · pending 21401 · offline 10704 · week fails 20601 |

## Components

| Path | Purpose | States |
| --- | --- | --- |
| `screens/home/CoachHome.tsx` | Coach Home (desktop, drawn as Player Home since 2026-11-15): the framed head with Up next, Waiting on you, the week beside the latest round, Team scoring, the team's game; the phone switch; `HomeFirstRun`, `CoachHomeNoTeam` | 20101, 20407, 20408, 20605 to 20607 |
| `screens/home/HomeActions.tsx` | Message team, New event, the N key | 20103, 21801, 21702 |
| `screens/home/Week.tsx` | This week: the days and the agenda (shared by both roles; `between` holds the player's Up next; the coach's Next row adds who hasn't replied and Nudge, `nextReplies`) | 20401, 20601, 20609, 20103 |
| `screens/home/CoachQueue.tsx` | Waiting on you (coach desktop, phone, first run): `queueParts`, `CoachQueue` | 20104, 20621 |
| `screens/home/TeamGame.tsx`, `screens/home/TeamLegs.tsx` | The team's game (coach) as Player Home's four cards (`TeamGame`, over `TeamLegs`' names and links) | 20105, 20414, 20415, 20619, 20620, 20622 |
| `screens/home/TeamScoring.tsx`, `screens/home/HomeSpanSwitch.tsx` | Team scoring on the player's `ScoreChart` with the team average dashed, and its Last 10, Season, All time switch | — |
| `screens/home/CoachLatest.tsx` | The coach's latest round as the player's paged card (player, scorecard, GIR, putts, strokes gained, recap or stats) | 20402, 20403 |
| `screens/home/LiveNowCard.tsx`, `OwnLiveCard.tsx`, `TeammatesLiveCard.tsx` | Who is on the course (coach), the player's own round in progress, teammates on the course (P-6) | — |
| `screens/home/ClassHomeLine.tsx`, `CoachAsks.tsx`, `DayCard.tsx`, `NextBeyond.tsx` | The class-awareness line, what the coach asked a player, Since you last looked, and what comes after the week (CH-2316) | — |
| `screens/home/NewEventLink.tsx` | Add event and its quick types on the phone: Calendar's editor opened on Home (`getEventEditorInputs`), else Calendar `?new=1` | 20103 |
| `screens/home/LatestRound.tsx` | The latest round, paged (shared; `mine` for the player) | 20402, 20403, 20602, 20603, 21701 |
| `screens/home/Leaderboard.tsx` | Season leaderboard. Since 2026-11-15 only its `leaderPeek` (the phone's player peek) is drawn on Home; leaderboards live on Roster and Stats | 20404 to 20406, 20604, 20607 |
| `screens/home/HomePhone.tsx` | Coach phone Home, drawn as Player Home's phone page since 2026-11-15: hero, Up next, Waiting on you, the week with today, `CoachLatest`, Team scoring, the team's game (`UpNext`, `WeekStrip` are shared with the player's phone; the round sheet, trend sparks and Nudge left the phone page) | 20409, 20611 to 20614, 21901 |
| `screens/home/PlayerHome.tsx` | Player Home: header, sheet with Up next (`DeskNext`), Scoring and parts of the game; `PlayerFirstRun`, `PlayerHomeNoTeam` | 20102, 20412, 20413, 20805 |
| `screens/home/PlayerHomePhone.tsx` | Player phone Home, with the paged `Latest` | 20409, 20615, 21901 |
| `screens/home/PlayerGame.tsx` | Scoring (chart, four figures, a sentence) and By part of the game | 20410, 20411, 20615 to 20617 |
| `screens/home/Countdown.tsx` | The player's countdown | 20301, 21807 |
| `screens/home/HomeSkeleton.tsx` | Route skeleton | 20201 |
| `screens/home/model.ts`, `screens/home/player-links.ts`, `screens/home/event-links.ts` | Derived copy (the brief, agenda details); Message coach, New round, My stats links; event and Calendar links | 20103, 20805 |

## Hooks

| Path | Type | Used by |
| --- | --- | --- |
| `src/clubhouse/lib/use-phone.ts` (`useChPhone`) | Clubhouse | CoachHome, PlayerHome |
| `src/clubhouse/lib/use-now.ts` (`useNow`, once a minute) | Clubhouse | HomePhone, PlayerHomePhone, PlayerHome (`DeskNext`) |
| `src/clubhouse/shell/phone-chrome.tsx` (`usePhoneHero`) | Clubhouse shell | HomePhone, PlayerHomePhone |
| `src/clubhouse/lib/reduced-motion.ts`, `lib/motion.ts` (`chSwap`), `lib/haptics.ts`, `lib/track.ts` | Clubhouse | LatestRound, the phone screens |
| `screens/home/use-day-rollover.ts` (`useHomeDayRollover`) | Clubhouse | CoachHome, PlayerHome (refresh when the day turns) |

## Services / server actions

Home calls one server action, `getEventEditorInputs`
(`src/clubhouse/data/event-editor-inputs.ts`), when Add event opens the editor
in place; the event it saves is Calendar's write. The loaders are the services.

| Name | Path | Existing/New/Held | Purpose |
| --- | --- | --- | --- |
| loadCoachHome | data/home.ts | New (Clubhouse) | Coach Home in one server pass |
| teamLegs, legPeople, teamWindows | data/home.ts | New (Clubhouse) | The team's four parts on the form's Last 10 (spec B §1) |
| loadCoachQueue | data/home-queue.ts | New (Clubhouse) | Waiting on you, each part on its own (spec B §2) |
| legRows | data/leg-rows.ts | New (Clubhouse; moved from player-home.ts) | A part's stat and Tour mark, shared by both Homes |
| rsvpCounts, taskStatus, rsvpQueue, overdueTaskCount, unackedPostCount, attendanceFor, assignmentsFor, notAckedFor | data/hub.ts | Existing (Team Hub) | Team Hub's reads and counts, so Home counts as the Hub does |
| teamGrid, sgLegs | data/stats-team.ts | Existing (Stats) | Team Stats' per-player grid, ranked by `teamRankRows` (screens/stats/team-rank.ts) |
| readTourBenchmarks | data/stats-common.ts | New (Clubhouse) | The Tour's marks with their error flag, without the page-level notice |
| loadPlayerHome, coachFor | data/player-home.ts | New (Clubhouse) | Player Home in one server pass; the coach Message coach names |
| homeClock, loadHomeWeek, latestWithHoles | data/home.ts | New (Clubhouse) | The timezone, greeting and date; the week; the latest rounds with their holes. Shared by both loaders |
| loadSeasonRounds, summarizePlayer, isFull18 | data/season.ts | New (Clubhouse) | Season rounds and the derived figures, shared with Roster and Stats |
| loadRoundCache, loadTourBenchmarks, tourForGender | data/stats-common.ts | New (Clubhouse) | Per-round aggregates and Tour benchmarks, shared with Stats |
| resolveClubhouseTeam | routes/team.ts | New (Clubhouse) | The player's team, throwing when the membership read fails |
| the week's trips (`loadHomeWeek`), tripTitle, tripLeaves, tripBack | data/home.ts, data/home-trips.ts | New (Clubhouse) | Trips with no calendar event, on the week and Up next (F-0001, 2026-11-13); a failed read is logged and leaves the week as its events say |
| loadLiveRounds, loadPlayerLive | data/live-rounds.ts | New (Clubhouse) | Who is on the course (P-6), read beside Home and never failing it |
| getEventEditorInputs | data/event-editor-inputs.ts | New (Clubhouse) | The in-place event editor's week and roster, through Calendar's loader |

## Data resources

### DATA-COACH-HOME

```text
Tables:   golf_team_settings (timezone), golf_team_members joined to golf_players (the roster), golf_conversations
          (the team chat), golf_events and golf_event_attendance (the week),
          golf_rounds (the season), golf_holes; the four parts: golf_teams
          (gender: the tour), golf_round_stats_cache, golf_pga_standards;
          Waiting on you: golf_team_join_requests (count only), golf_events
          and golf_event_attendance (this week's replies), golf_tasks and
          golf_task_assignments, golf_announcements with their recipients
          and acknowledgements; trips: golf_travel_itineraries
RPCs:     none
Storage:  none
Realtime: none
Cache:    none; the page is force-dynamic
RLS:      the signed-in user's own client; policies were not re-read for this pass
Read path:  loadCoachHome, on the server, for the coach's active team
Write path: none
```

### DATA-PLAYER-HOME

```text
Tables:   golf_team_settings, golf_events and golf_event_attendance (the team's week, without names), golf_rounds
          filtered to the player's id, golf_players (their own row), golf_teams (gender, creator, organisation),
          golf_holes and golf_round_stats_cache (their own rounds), golf_pga_standards (Tour benchmarks),
          golf_coaches (the organisation's coaches, for Message coach)
RPCs:     none
Storage:  none
Realtime: none
Cache:    none
RLS:      the signed-in user's own client; no roster table is read (20803)
Read path:  loadPlayerHome, on the server, for the player's active membership team
Write path: none
```

## Held dependencies

None.

## Impact notes

- `homeClock`, `loadHomeWeek` and `latestWithHoles` serve both roles. A change
  to them changes Coach Home and Player Home together; `loadPlayerHome` passes
  `loadHomeWeek` no names, and that argument is the player's privacy (20804).
- `page.tsx` renders only Clubhouse's Home (the Fairway dashboards and the flag
  were removed on 2026-11-14); a role or team change in it changes both Homes
  (20801).
- Home imports the event type label and icon from Calendar's screens
  (`calendar/model`, `calendar/views`) and `formatHcp` from Roster's
  (`roster/format`); `ui/Nine` is shared with Qualifiers. The phone's Add event
  opens Calendar's editor (`NewEventLink`), so an editor change reaches Home.
- Message coach depends on Messages accepting `?user=` (Messages.tsx, CH-7001).
  If that deep link changes, `messageCoachHref` (`player-links.ts`) changes with
  it.
- `golf_teams.created_by` is a `golf_coaches.id`, not a user id (true of all ten
  live teams, per the fix on 2026-09-30); `coachFor` matches it against
  `golf_coaches.id` and returns that coach's `user_id`.
- The desktop markup is what the server renders on every width; the phone Home
  replaces it at hydration (CSS hides the desktop markup at 820px and below
  until then).
