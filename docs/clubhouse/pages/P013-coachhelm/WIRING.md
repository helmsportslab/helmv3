# P013 — CoachHelm: wiring map

> Retired on 11 Nov 2026 (owner): `CoachBoard.tsx`, `PlayerBoard.tsx`,
> `TeamPatterns.tsx`, `CoursePlan.tsx` and `MyCoursePlan.tsx` are deleted, and
> the rows below that name them describe pages that no longer exist. The route
> draws `team/TeamBoard.tsx` for a coach (`loadCoachTeamBoard`) and
> `file/YourWeek.tsx` for a player (`loadPlayerYourWeek`). `loadCoachCoachHelm`
> and `loadPlayerCoachHelm` are still in `data/coachhelm.ts`, marked retired:
> no page reads them. See CONTRACT.md, "Retired on 11 Nov 2026".
>
> Checked against the code on 2026-11-17: since 2026-11-14 (#2527) the page has
> no flag and no Fairway branch, and `coachhelm/loading.tsx` draws
> `CoachHelmRouteSkeleton` directly (`ClubhouseSwitch` was deleted). The route
> (`src/clubhouse/routes/coachhelm.tsx`) now dispatches: for a coach,
> `?view=read&player=` -> `ReadPage` (`loadCoachRead`), `?view=player&player=`
> -> the player file (`file/`, `loadCoachPlayerFile`), `?view=track-record` and
> `?view=monday-brief` (each behind its own switch), `?view=ask` -> `Ask`, and
> otherwise `TeamBoard` (`team/`, `loadCoachTeamBoard`); for a player,
> `?view=read` -> `ReadPage` (`loadPlayerRead`), `?view=ask` -> `Ask`, and
> otherwise `YourWeek` or a drill (Standing, Deep dive) inside one
> `CoachHelmSwitchFrame`. The Entry point block below keeps the earlier
> routing as it was written.

<!-- clubhouse:release-audit:start -->
## Current ownership audit — 2026-10-06

Root: `src/clubhouse/screens/coachhelm`. The AST inventory found 28 source
files, 8 overlay/control sites and 1 motion nodes. Coach/player boards,
streaming Ask, history drawer and proposed focus.

Exact call sites, direct package imports, responsive styles and mapped tests
are in the [all-page audit](../../ALL_PAGE_AUDIT.md#p013-coachhelm). Shared
Modal/Menu/PhoneScreen owners and shell behavior are audited once there;
counts include wrappers rather than unique popups.
<!-- clubhouse:release-audit:end -->

## Entry point

```text
Route:                   /golf/dashboard/coachhelm
Page:                    src/app/golf/(dashboard)/dashboard/coachhelm/page.tsx
                         (a signed-in coach or player ->
                         ClubhouseCoachHelmRoute with every query value handed
                         to it, drawn in place; no session -> /golf/login; the
                         flag and the Fairway page were removed on 2026-11-14)
Clubhouse route adapter: src/clubhouse/routes/coachhelm.tsx
                         ClubhouseCoachHelmRoute({ view, player, c, insight }):
                         ?view=development -> redirect to Stats' Development
                         (/golf/dashboard/stats?tab=dev), before the session is
                         read; no session -> nothing; the dashboard role
                         (pickGolfDashboardRole, not "has a coach row") is the
                         coach -> resolveClubhouseTeam, and no team (or not a
                         coach team)
                         -> the no-team page (CH-13308); ?view=profile|
                         standing|deep-dive with ?player= (profile is the
                         Game profile's old address: Standing at How Jonah
                         plays, CH-13913) -> ONE <Suspense>
                         around an async CoachPlayerPage (spec A, below); else
                         ONE <Suspense>, not keyed by view, around an async
                         CoachHelmView
                         (?view=ask the Ask sub-tab: loadCoachHelmGate, then
                         loadAskCoachHelm -> Ask; else loadCoachCoachHelm ->
                         CoachBoard), its fallback the skeleton of the view the
                         address names;
                         session.player -> likewise ONE <Suspense> around an
                         async PlayerHelmView: ?view=standing|deep-dive (and
                         profile, Standing at How you play, CH-13913)
                         -> the gate first (loadPlayerHelmGate: off -> the
                         board's own page CH-13304, a lookup that failed -> the
                         view's did-not-load, never "off"), then the view's one
                         loader; any other ?view= (insights, nothing, anything
                         else) -> loadPlayerCoachHelm -> PlayerBoard (no team
                         needed: without one there is no tour and nothing
                         proposed). The boundary is the same one for every view
                         (perf, 2026-10-01): a switch keeps the view on screen,
                         dimmed, and swaps once; the skeleton is for a hard
                         load.
                         A view's address never chooses whose data it reads: the
                         player id is the session's. ?insight=<id> (Deep dive
                         only) is a name to open, passed to the screen and
                         checked against the player's own list.
Server loaders:          src/clubhouse/data/coachhelm.ts loadCoachCoachHelm and
                         loadPlayerCoachHelm (one read for the role; each failed
                         read logs through chLogServer('coachhelm', …) and
                         never throws for a partial read), with
                         coachhelm-shape.ts (types, partition, ordering, the
                         pulse rows), coachhelm-map.ts (generator output to what
                         is drawn) and
                         coachhelm-firm.ts (the coach board's reads rated Not enough yet held back into
                         one line, CH-13942 and CH-13943).
                         loadPlayerHelmGate is the switch the board and every
                         view share.
Ask's home board:        src/clubhouse/data/coachhelm-chat-board.ts.
                         loadTeamAskRounds (coach): loadSgRounds for the active
                         roster, last ten rounds -> strokes, scoring, movers.
                         Not waited for: loadAskCoachHelm hands the page
                         `boardSoon`, and the cards hold their places
                         (AskCardsLoading) until it lands.
                         loadPlayerAskBoard (player): the same read for the one
                         signed-in player -> strokes, scoring, last round; no
                         teammate is read. pulseBoard: next_event of
                         getProgramPulse (golf_events, golf_event_attendance)
                         -> Next up. A failed read is `failed` or an absent
                         card, never an empty one.
Coach player pages:      CoachPlayerPage({ coachId, teamId, playerId, drill,
                         insight }) -> data/coachhelm-player.ts
                         loadCoachPlayerScope: not a uuid -> not-member with no
                         read; loadCoachHelmGate (off -> CoachBoard's CH-13305,
                         failed -> CH-13209); golf_team_members (team_id,
                         player_id, status active; session client) -> none ->
                         CH-13311 page (CoachPlayerNotOnTeam), error ->
                         CH-13209 (CoachPlayerFailed); golf_players (name,
                         graduation_year), loadPlayerHelmGate and the newest
                         golf_rounds round_date -> the header; the player's
                         team off -> the view with load off (CH-13313). In
                         scope: a second <Suspense> (the view's skeleton with
                         the name) around CoachPlayerRead -> the view's loader,
                         each taking only the branded ChCoachPlayerScope:
                         loadCoachPlayerGame (loadGenome, read beside
                         Standing's own), loadCoachPlayerStanding
                         (loadPlayerStanding with the coach viewer, then the
                         open read per metric from loadVisible),
                         loadCoachPlayerDeepDive (getInsightsForCoach with
                         player_id, the Board's helpers for drills, assigned,
                         declined and the newest round, getThemesForCoach).
                         The views take voice = { role: 'coach', ...head }; the
                         Deep dive's action row is parts.tsx FocusActions with
                         LIVE_COACHHELM_WRITES, the board's own.
View loaders (player):   coachhelm-profile.ts loadPlayerGame (Standing's How
                         you play, read beside loadPlayerStanding),
                         coachhelm-standing.ts loadPlayerStanding and
                         coachhelm-dive.ts loadPlayerDeepDive, each
                         `({ playerId }) -> ChViewLoad<…>` (ready / off /
                         failed), with their pure steps in
                         coachhelm-profile-shape.ts, coachhelm-standing-shape.ts
                         and coachhelm-dive-shape.ts and the shared
                         coachhelm-views-shape.ts (the view union, addresses,
                         labels, the Development link). A failed read is
                         `failed`, never an empty page; each part beside the
                         main read has its own flag.
Screens:                 src/clubhouse/screens/coachhelm/file/ (the coach's player
                         file, the player's Your reads) and read/ (the read
                         page) -> parts.tsx and Proposals.tsx; the coach's
                         board in team/; the player's views in views/:
                         Frame (page, sub-navigation, off page), PlayerHelmTabs,
                         Standing (with HowYouPlay), DeepDive, KeepReading,
                         Skeletons
Skeleton:                src/clubhouse/screens/coachhelm/CoachHelmSkeleton.tsx
                         (CH-13401 player, CH-13402 coach), from
                         coachhelm/loading.tsx through CoachHelmRouteSkeleton
                         (ClubhouseSwitch was deleted; the role from the golf user
                         context). A view's own skeleton is the page's Suspense
                         fallback (views/Skeletons.tsx: CH-13470 standing,
                         CH-13480 deep dive; Ask's is
                         chat/AskSkeleton.tsx), because coachhelm/loading.tsx
                         cannot read ?view=. Every skeleton draws the view
                         strip's place and height (38px desktop, 44px phone).
View switch:             screens/coachhelm/use-view-switch.ts (useViewSwitch),
                         owned by each page that draws the strip (CoachBoard,
                         Ask, PlayerBoard, views/Frame): the strip moves on the
                         tap, the page is aria-busy and dimmed
                         (coachhelm.css, coachhelm-ask.css) until the next view
                         lands.
Route error:             src/app/golf/(dashboard)/dashboard/coachhelm/error.tsx
                         (the shared RouteErrorBoundary)
```

## End-to-end graph

```text
UI (Assign as focus, Dismiss, Undo in CoachBoard; Accept and Decline in the
    player's Proposals; the player and insight pickers; Try again on a notice)
↓
Action (a handler in CoachBoard or Proposals calls run() on a useAction and
    does nothing after it)
↓
Client controller: useAction (offline refusal CH-1903, slow notice CH-1902,
                   chReport + error toast with Retry + haptic). Every
                   follow-up (the Assigned chip, hiding a dismissed card,
                   restoring it, the Started or Declined chip) is INSIDE the
                   action function, so Retry does it too.
↓
Writes: LIVE_COACHHELM_WRITES and LIVE_PLAYER_WRITES (writes.ts), one method
    per server action
↓
Server actions: src/app/golf/actions/development.ts (createFocusAreaFromInsightV2,
                acceptFocusArea, declineFocusArea),
                src/app/golf/actions/insights-feed.ts (dismissInsight, reactivateInsight)
↓
Data: golf_player_focus_areas, golf_coach_insights, golf_insight_action
↓
Contract outcomes: CONTRACT.md (Bridge IDs 13ccii, catalog CH-13xxx)
↓
Bridge: recorded, not wired (D-68)
↓
Tests: src/clubhouse/__tests__/coachhelm.test.tsx
```

The player's three views are reads only, with no write path and no action record
(there is nothing to assign, dismiss or accept on them):

```text
UI (the sub-navigation, a read in the Deep dive's list, Try again on a
notice, links to Development and to a round's review)
↓
Server component (ClubhouseCoachHelmRoute -> playerDrill -> an async view
component) -> the view's loader, for session.player.id
↓
Reads (the shared client unless the lib's own loader says otherwise; every
failure logs through chLogServer('coachhelm', …)):
  standing  -> loadGenome (golf_player_genome) for How you play, beside
               loadPlayerStandingMap (golf_player_standing; the lib's
               service-role client, scoped by the player id and filtered to
               it), golf_player_stats_cache (rounds played and the scoring
               average; the five-round floor the Fairway loader uses)
  deep dive -> getInsightsForPlayer (the Board's feed), getThemesForPlayer,
               golf_rounds (the rounds a read names: this player's,
               completed, not a test round), golf_player_focus_areas,
               loadActiveGoals and loadRecentlyAchievedGoals (the lib's
               service-role client, scoped by the player id and filtered to
               it)
↓
Pure steps (toChGame, toChStanding, toChDeepInsight): what the screen
draws, so the preview and the tests run the same code
↓
Contract outcomes: CONTRACT.md (CH-13260, CH-13270, CH-13271, CH-13280 to
                   CH-13283, CH-13304, CH-13360, CH-13361, CH-13370 to
                   CH-13373, CH-13380 to CH-13384, CH-13470,
                   CH-13480, CH-13780, CH-13860, CH-13880, CH-13890,
                   CH-13913, CH-13915, CH-13930, CH-13931, CH-13980 to
                   CH-13982)
↓
Tests: coachhelm-profile.test.tsx, coachhelm-standing.test.tsx,
       coachhelm-dive.test.tsx, coachhelm-views.test.tsx

A coach's view of one player (spec A): the same reads, for the player
of the coach's branded scope (data/coachhelm-player.ts), with the Deep dive on
getInsightsForCoach (player_id) and getThemesForCoach instead of the player's
own, and the open reads behind Standing from loadVisible (the Board's read,
no exposure). An Ask answer that names a player's reads links each to that
player's Deep dive on the read only when the id is on the coach's roster
(coachReadHref, CH-13914). Contract outcomes: CH-13209,
CH-13311, CH-13313, 130104, 130807. Tests: coachhelm-coach-player.test.tsx,
data/__tests__/coachhelm-player.test.ts.
```

## Actions

Each action's record is in `config/clubhouse/pages/P013-coachhelm.json`
(`actions`), and the whole list is readable in
`docs/clubhouse/generated/CLUBHOUSE_ACTION_MAP.md`. Offline, every write is
refused before anything is sent (the shell's 10703, CH-1903; 130702). Every
failure toast carries Retry, which runs the whole action again (131401).
Choosing a player or an insight is page state, not an action record.

| Action | Control | Handler | Service | Data | Contracts |
| --- | --- | --- | --- | --- | --- |
| ACT-P013-ASSIGN-FOCUS | Assign as focus (coach: the board's card and each read of a coach's Deep dive of one player) | `fa.assign.run(target)` in `FocusActions` (`useFocusActions`, parts.tsx) | `writes.assign` → `createFocusAreaFromInsightV2` (the insight's own title, first sentence, area type and metric) | golf_player_focus_areas, golf_insight_action | saving 130203 · chip 130901 · proposal 130902 · existing focus is done 130903 · refused 130601 · Retry 131401 · offline 130702 |
| ACT-P013-DISMISS-INSIGHT | Dismiss (coach, both pages) | warning haptic, then `fa.dismiss.run(target)` | `writes.dismiss` → `dismissInsight` | golf_coach_insights, golf_insight_action | saving 130203 · notice 130701 · refused 130602 · Retry 131401 · counts follow 130105 |
| ACT-P013-UNDO-DISMISS | Undo in the dismissed notice (coach, both pages) | `fa.undo.run(target)` | `writes.undo(id, lifecycle)` → `reactivateInsight(id, lifecycle)` | golf_coach_insights | saving 130203 · refused 130603 · Retry 131401 · restores the state it had 131403 |
| ACT-P013-RECHECK-READS | Re-check reads under the board (coach) | `run()` in `RecheckReads` (`Recheck.tsx`; not `useAction`, whose five-second "Still saving…" toast would misread a team run), then `useRefresh` | `writes.recheck` → `refreshTeamAnalysisAsCoach()` (no id from the client: the action resolves the coach and team from the session, rate-limits once for the batch, and re-runs the engine for each active player) | golf_coach_insights, golf_team_members | running 130213 · done 130747 · refused 130638 · rate-limited 130639 · haptic 131708 |
| ACT-P013-ACCEPT-FOCUS | Accept on a proposed focus area (player) | `accept.run()` in `ProposalRow` | `writes.accept` → `acceptFocusArea(id)` (the player's own `proposed` row, RLS and a status guard) | golf_player_focus_areas | saving CH-13404 · chip CH-13902 · refused CH-13004 · Retry 131401 · offline 130702 |
| ACT-P013-DECLINE-FOCUS | Decline on a proposed focus area (player) | `decline.run()` in `ProposalRow` | `writes.decline` → `declineFocusArea(id)` | golf_player_focus_areas | saving CH-13404 · chip CH-13902 · refused CH-13005 · Retry 131401 · offline 130702 |
| ACT-P013-TRY-AGAIN | Try again on a failed-read notice | `InlineNotice` → `router.refresh` | the server route, read again | (every read) | recovery 131402 · failed notices 130604 to 130606 |

## Components

| Path | Purpose | States |
| --- | --- | --- |
| `screens/coachhelm/PlayerBoard.tsx` | The player's page: header, the proposals, the focus, Also worth knowing, Working; it writes only the player's own answer | CH-13201, CH-13204, CH-13301 to CH-13304, CH-13701, CH-13801, CH-13805 |
| `screens/coachhelm/Proposals.tsx` | "Proposed for you": each focus a coach proposed, with Accept and Decline and the answered chip | CH-13004, CH-13005, CH-13205, CH-13204, CH-13404, CH-13704, CH-13807, CH-13902 |
| `screens/coachhelm/CoachBoard.tsx` | The coach's page: header, pulse, By player, the chosen player's focus and the three writes | CH-13001 to CH-13003, CH-13202 to CH-13204, CH-13305 to CH-13307, CH-13309, CH-13310, CH-13403, CH-13601, CH-13703, CH-13901, CH-13942, CH-13943 |
| `screens/coachhelm/parts.tsx` | `FocusCard`, `Evidence` (`Gauge`, bars, `ReadMeter`), `PriPill`, `InsightRow`, `PulseList`, `Head`; `useFocusActions` and `FocusActions`, the coach's action row on the board and on a coach's Deep dive (spec A) | CH-13001 to CH-13003, CH-13207, CH-13403, CH-13601, CH-13802, CH-13803, CH-13804, CH-13806, CH-13901, CH-13904, CH-13906, CH-13907 |
| `screens/coachhelm/writes.ts` | The writes interfaces, `LIVE_COACHHELM_WRITES`, `LIVE_PLAYER_WRITES` and `LIVE_RECHECK_WRITES` (Re-check reads, `Recheck.tsx`: CH-13006, CH-13007, CH-13406, CH-13705, CH-13944, CH-13945); preview and tests pass their own set | — |
| `screens/coachhelm/CoachHelmSkeleton.tsx` | Route skeleton, one shape per role | CH-13401, CH-13402 |
| `screens/coachhelm/views/Frame.tsx` | The page every player view is drawn in (phone top bar, sub-navigation, header; `after` holds a pushed phone screen outside the page's size container) and `HelmOff` | CH-13304, CH-13801 |
| `screens/coachhelm/views/PlayerHelmTabs.tsx` | The player's sub-navigation: Board, Standing, Deep dive as one radiogroup, a row of chips on the phone, and the Development link | CH-13930, CH-13931 |
| `screens/coachhelm/views/HowYouPlay.tsx` | Standing's How you play (once the Game profile): the persona's sentence, the window, and the measures Standing has no row for, each with its value, plain meaning and confidence | CH-13260, CH-13360, CH-13361, CH-13860, CH-13915 |
| `screens/coachhelm/views/Standing.tsx` | Standing: every tracked stat against the Tour and the team, the projections and the most to gain, then How you play; `?view=profile` lands there | CH-13913, CH-13270, CH-13271, CH-13304, CH-13370 to CH-13373, CH-13880 |
| `screens/coachhelm/views/DeepDive.tsx` | Deep dive: the list of reads beside one read in full (a pushed screen on the phone) | CH-13280 to CH-13283, CH-13304, CH-13380 to CH-13384, CH-13780, CH-13890, CH-13903, CH-13980 to CH-13982 |
| `screens/coachhelm/views/Skeletons.tsx`, `KeepReading.tsx` | Each view's skeleton at final height; the closing links between views | CH-13460, CH-13470, CH-13480 |
| `screens/coachhelm/views/CoachPlayerStates.tsx` | A coach's view of one player: the "isn't on your team" page and the page's "didn't load" | CH-13209, CH-13311 |
| `routes/coachhelm.tsx` | Route adapter, the player's view dispatch (`playerDrill`), a coach's view of one player (`CoachPlayerPage`, `CoachPlayerRead`) and the coach's no-team page | CH-13308, CH-13305, CH-13313 |

## Hooks

| Path | Type | Used by |
| --- | --- | --- |
| `src/clubhouse/lib/use-action.ts` (`useAction`, `normalise`) | Clubhouse | `useFocusActions` in parts.tsx (three actions: CoachBoard and a coach's DeepDive), Proposals (two) |
| `src/clubhouse/lib/use-phone.ts` (`useChPhone`) | Clubhouse | PlayerBoard, CoachBoard, every player view |
| `src/clubhouse/ui/Toast.tsx` (`useToast`) | Clubhouse | `useFocusActions` (the existing-focus toast) |
| `src/clubhouse/shell/phone-chrome.tsx` (`PhoneTop`, `usePhoneStackHistory`) | Clubhouse | PlayerBoard, CoachBoard, the player views; `usePhoneStackHistory` in DeepDive (the open read is a history entry, CH-13980) |
| `src/clubhouse/shell/PhoneScreen.tsx`, `ui/PhoneBar.tsx` | Clubhouse | DeepDive (the pushed read on the phone) |
| `src/clubhouse/lib/haptics.ts`, `track.ts` | Clubhouse | throughout |

There are no realtime hooks: the page is read once on the server.

## Services / server actions

| Name | Path | Existing/New/Held | Purpose |
| --- | --- | --- | --- |
| createFocusAreaFromInsightV2 | actions/development.ts | Existing (the Fairway Brief's) | Assign as focus: a proposal the player accepts |
| acceptFocusArea, declineFocusArea | actions/development.ts | Existing (Fairway Development's, and Stats Development's Accept and Decline) | The player's answer to a proposed focus area: `proposed` to `active`, or to `declined` |
| loadTourBenchmarks, tourForGender | clubhouse/data/stats-common.ts | Existing (Stats and Home use them) | The team's own tour's values from `golf_pga_standards` (Q-88) |
| dismissInsight, reactivateInsight | actions/insights-feed.ts | Existing (the Fairway Brief's) | Dismiss, and its true reverse |
| getInsightsForPlayer, getTopInsightsForPlayers | actions/insight-delivery.ts | Existing (the delivery actions) | A player's ranked feed (up to 30); one top insight per team player |
| getCoachProgramPulse | lib/coachhelm/v3/chat/request-cache.ts | Existing (cached per request) | The program pulse |
| isCoachHelmEnabledForPlayer, isCoachHelmEnabledForCoach | lib/coachhelm/core/gate.ts | Existing | Whether CoachHelm is on, and who turned it off |
| applyInsightVisibility, fetchAllRowsResult | lib/coachhelm/v3/insight-visibility.ts, lib/supabase/fetch-all-rows.ts | Existing | The visible-insights probe, paginated |
| loadGenome, derivePersona | lib/coachhelm/v3/genome/loader.ts, persona.ts | Existing (the Fairway Game profile's) | The stored genome row (null for none or uncomputed; a failed read throws) and the persona derived from it |
| loadPlayerStandingMap | lib/coachhelm/v3/standing/loader.ts | Existing (the Fairway Standing's) | The player's `golf_player_standing` rows by metric (the lib's service-role client, scoped by the player id) |
| computeCounterfactual | lib/coachhelm/v3/counterfactual/compute.ts | Existing | What closing a gap is worth, from the scoring average (five-round floor, as `loadPlayerScoringBaseline`) |
| getThemesForPlayer | actions/insight-delivery.ts | Existing (the Fairway Deep dive's) | The category reads: where each stands, its strokes gained and trend, and the causes' team-anchored gains |
| loadActiveGoals, loadRecentlyAchievedGoals | lib/coachhelm/v3/goals/loader.ts | Existing | The player's goals (the lib's service-role client; the loader filters rows to the player id) |

## Data resources

### DATA-COACHHELM

```text
Tables:   golf_coach_insights (visible rows, evidence), golf_insight_player_feedback (a player's own dismissals),
          golf_drills (the attached drill's text), golf_player_focus_areas (a focus already made from an insight, written
          by Assign; and the player's own proposed ones, answered by Accept and Decline), golf_team_members and
          golf_players (a coach's active roster and names; a player's active team), golf_teams (the team's gender, so its
          tour), golf_pga_standards (the tour's value per metric, read-only reference data), golf_rounds (a count, only
          for a player with no insight), golf_insight_action (written by the actions)
RPCs:     none read by these loaders (the delivery actions have their own reads)
Storage:  none
Realtime: none
Cache:    none, except the pulse's per-request React cache; a Try again reads
          the page again (router.refresh)
RLS:      the RLS-scoped client throughout; the server actions check the
          caller first
Read path:  the loaders, on the server, in rounds (132101); a coach's are the resolved team's active players' (130802),
            a player's are their own (130803)
Write path: the server actions above, through writes.ts
```

### DATA-COACHHELM loader contract (owner rules, 2026-10-01)

What the loaders say when a read fails, and what the screens may rely on.

- A read that failed is never an empty or zero value. Each loader result
  carries its own flag: `insights.error`, `proposals.error`, `roster.error`,
  `players.error`, `pulse.error`, and, new, `missing` (`ChBoardMissing`:
  `drills`, `assigned`, `declined`, `newest`, `tour`), present only when a
  read beside the top card failed. The coach's board does not offer Assign or
  Propose again while `assigned`, `declined` or `newest` is set (CH-13207).
- `ChCoachHelmData.pulse` is a `ChPulse` (a preview's or a test's) or a
  `Promise<ChPulseResult>` (the loader's): the loader never awaits the pulse,
  starts it after the gate, and hands it over marked handled and never
  rejecting (`ok` with the pulse, or `failed`). `CoachBoard` reads it with
  `use()` in the pulse card's own Suspense. A render that adds a read adds it
  to the loader, not to the board: the board adds none.
- The delivery actions (`getInsightsForPlayer`, `getTopInsightsForPlayers`)
  record what they return as shown: each runs once per render, after the
  gate. Nothing in this contract starts one early, twice or from the client.
- `ProgramPulse.failed` (`lib/coachhelm/v3/chat/program-pulse.ts`) names the
  pulse reads that failed and is absent when none did; `items` and the counts
  are what they always were. An item made from a failed read is dropped by the
  Clubhouse layer (`pulseItemsThatStand`), and a rounds failure makes
  `players_without_rounds` and `players_with_recent_rounds` not facts
  (`noRoundsFrom`, the coverage line and the openers check `failed` first).
- `CoachChatContext.roster_failed` (`lib/coachhelm/v3/chat/context.ts`) is set
  only when the membership read failed; `loadAskCoachHelm` then answers
  `failed`, never `noRoster`. `PlayerCohort.failed` (the cohort loader) is set
  only on a failed lookup, for the page that would state the cohort as fact;
  the generators and the cron read `gender` as before.
- The coach's pick (the player), the player's pick (the read) and the Deep
  dive's pick are kept in `useChSessionState` (names `coachhelm.board.player`,
  `coachhelm.player.insight`, `coachhelm.dive.insight`), masked with
  `useHydrated` while the screen hydrates. The screens never write the address
  or the history: `?player=` and `?insight=` are read-only props
  (`initialPlayer`, `initialId`; the route hands `?insight=` to the Deep dive
  only), and one named on arrival wins over a kept pick. The Ask composer's
  draft is in sessionStorage under the route and team, the coach and the chat;
  the History search and the chats panel are kept the same way
  (`chat/drafts.ts`), restored after mount. Ask's own `?c=` write
  (`replaceState`, CH-13922) is the one address write left on the page, and
  has the router blind spot the CHANGELOG names.
- The board's pulse card reads `getCoachChatContext()` beside the pulse
  (`pulseOf`): a context whose roster did not read (`roster_failed`) is the
  pulse not loading, not an empty program.

### DATA-COACHHELM-VIEWS

The player's Game profile, Standing and Deep dive. Reads only, for the signed-in
player.

```text
Tables:     golf_player_genome (the genome row), golf_player_standing (the rows
            `loadPlayerStandingMap` returns), golf_player_stats_cache (rounds
            played and the scoring average), golf_coach_insights (through the
            delivery action, and the visible-rows probe that tells an empty feed
            from a failed one), golf_insight_player_feedback (a player's own
            dismissals), golf_drills, golf_rounds (the rounds a read names: this
            player's, completed, not a test round; and the countable-round count
            on the first-run page), golf_player_focus_areas (this player's focus
            areas and what was assigned), golf_goals (through the goals
            loaders), golf_team_members and golf_teams (the team's tour),
            golf_pga_standards (read-only reference data)
RPCs:       none read here (getThemesForPlayer and the delivery action have
            their own reads)
Storage:    none
Realtime:   none
Cache:      none; Try again reads the page again (router.refresh)
RLS:        the RLS-scoped client for every read this adapter makes itself.
            Three of the lib's own loaders use the service-role client
            (loadPlayerStandingMap, loadActiveGoals, loadRecentlyAchievedGoals):
            the adapter hands them only the session's player id and filters what
            they return to that id, so a row that is anyone else's is never
            drawn (tested)
Read path:  the loaders, on the server, behind the same switch as the board
            (loadPlayerHelmGate); nothing in the address chooses whose data it
            is
Write path: none
```

### Links the chat engine writes (Ask)

The receipts and pulse items come from production's chat engine
(`lib/coachhelm/v3/chat`: `action-planners.ts`, `practice-planner.ts`,
`program-pulse.ts`) and name Fairway addresses. Every one goes through
`askLinkHref` (`data/coachhelm-chat-links.ts`): a moved address opens the
Clubhouse screen its alias redirect opens for a coach (`/tasks` -> Team Hub
Tasks, `/announcements` -> Team Hub Announcements, `/intelligence` -> the
CoachHelm board or Ask), anything else only when `rebuiltHref(href, 'coach')`
keeps it. `wiring-p013-links.test.tsx` reads the engine's source and fails when
it writes an address that opens nothing here; a new alias in
`src/app/golf/(dashboard)/dashboard/*/layout.tsx` for a coach needs the same
target here.

## Held dependencies

None. Accept and Decline for a proposed focus (Q-77) are on the player's board
here (`Proposals.tsx`) as well as in Stats Development
(`screens/stats/ProposalAnswer.tsx`), which it does not import: that component's
toast numbers (CH-5003, CH-5004) and `.ch-pf-answer` style are Stats', so this
page has its own row over the same two actions. The player's Development is
Stats' Development tab, reached by `?view=development` and by a link in the
sub-navigation (Q-76: the Game profile, Standing and Deep dive are built;
Development is not duplicated here).

## Impact notes

- `createFocusAreaFromInsightV2`, `dismissInsight` and `reactivateInsight` are
  shared with the Fairway Brief and coach pages: a change there changes both
  UIs.
- `acceptFocusArea` and `declineFocusArea` are shared with the Fairway
  Development view and Stats Development: a change to what they return on a
  stale answer ("Focus area not found or no longer pending") changes all three.
- The Tour values (Q-88) come from `loadTourBenchmarks` in
  `data/stats-common.ts`, which Stats and Home also use, and from
  `golf_pga_standards` (readable by any signed-in user). A gauge is drawn
  against the Tour only for a metric the generator's college comparison shares
  with a `golf_pga_standards` row (`penalty_rate_per_round`, `big_number_rate`,
  `practice_tournament_delta`: the same quantity in the same unit); a change to
  which generators write `comparison_source: 'cohort_avg'` needs that looked at
  again.
- The delivery actions answer an empty list (or map) when a read fails. The
  loaders rely on that and probe the insights table themselves to tell a failure
  from a first run (130411); a change to what those actions return on failure
  breaks that.
- `createFocusAreaFromInsightV2` calls
  `revalidatePath('/golf/dashboard/coachhelm')` among others, so the framework
  may serve the route again after an assign lands. The chosen player, this
  visit's chip and its dismissals are client state and nothing here depends on
  it; it was not observed.
- The program pulse is the coach's own (`getCoachProgramPulse` resolves its team
  through the coach chat context) while this page's team comes from
  `resolveClubhouseTeam`; each resolves the coach's active team with its own
  resolver, and nothing here proves they can never differ.
- `?view=development` redirects before the session is read, so it applies to a
  coach and to a player alike. The other `?view=` values are read only after the
  session: a coach's `?view=profile`, `standing` and `deep-dive` are their own
  board (the player's gate and loaders never run for a coach, a coach who is
  also a player is a coach), and a player's are their own views.
- The player's views share code with the Fairway pages: the genome and persona
  (`lib/coachhelm/v3/genome`), the standing rows and metric registry
  (`lib/coachhelm/v3/standing`), `computeCounterfactual`, the delivery and theme
  actions and the goals loaders. A change to what a loader returns on failure (a
  thrown error, an empty list, `success: false`) changes which state a view
  draws: `loadGenome` throws, `getInsightsForPlayer` answers an empty list,
  `getThemesForPlayer` answers `success: false`, the goals loaders throw, and
  each is read as the failure it is.
- `team_pct` in `golf_player_standing` is direction-aligned (higher is better)
  for every metric family the refresh functions write (checked against every
  refresh function in
  `supabase/migrations/20260925120000_golf_standing_team_pct_floor_5.sql`);
  Standing's "ahead of your team" and rank wording rest on that, and the
  projection floor of five rounds is pinned by a test that reads the Fairway
  loader's own source. A change to either needs those looked at again.
- A genome dimension has no stored sample size of its own (only the rounds the
  genome was computed over and a confidence word per dimension), so the Game
  profile says how many rounds once, in its header, and a confidence word per
  measure, and never an n per dimension.
- A pushed phone screen (the Deep dive's open read) is rendered beside the
  page's `<main>`, not inside it: the page is a size container (`container-type:
  inline-size`), and layout containment would make a `position: fixed` screen
  fixed to the page, not the phone.
- Every follow-up to a write lives inside its `useAction` function. Anything
  added after `await x.run()` in a handler is skipped when the toast's Retry
  lands (131401).
- On a coach's gate lookup failure the loader still reads the pulse (it is the
  program's, not the gate's) and hands it over like any other, so the board
  draws the pulse or its own notice beside the roster notice, never "Nothing
  is flagged" over a pulse that was not read (130608).
