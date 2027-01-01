# P002 — Home: design handoff

<!-- clubhouse:release-audit:start -->
## 2026-10-06 — Smoothness repair

LatestRound passes the reduced preference through chSwap, eliminating the
retained fade when motion is disabled.

See [repair evidence](../../SMOOTHNESS_AUDIT.md).
Normal styling and approved handoffs remain unchanged. Physical-device
verification and durable writes are still pending.

## Current implementation audit — 2026-10-06

Check loading-to-content geometry, long names, team-timezone day labels and
latest-round expansion under reduced motion.

The approved boards and phone specification remain the design authority.
[all-page audit](../../ALL_PAGE_AUDIT.md#p002-home) records current
implementation owners; source token durations do not certify smoothness,
visual fidelity or device behavior.
<!-- clubhouse:release-audit:end -->

## The board — 2027-01-01 (Nick: more brass, widgets and detail)

Coach: what is next for my team, and who or what needs me before then? Player: what is next for me, and is my game getting
better? Desktop is 12 columns: Up next 5 and Today's plan 7; This week 12; Waiting 4 and scoring 8; then the team's game 7
and Players 5 with Recent rounds 12 (coach), or Your game 5 and Your rounds 7 (player). iPhone is the same order in one
column. Brass is the shared material: Up next is framed, each card's icon sits in a brass seat, and inside a card brass marks one thing. This replaces the order and card list in the sections below.

## Package

```text
Source:   the owner's Claude Design bundles, in design/handoff/ (VERSIONS.md)
Version:  v2 (2026-09-29): Coach - Home.html, Coach - Home - Mobile.html, Player - Home.html,
          Player - Home - Mobile.html
          v1: Coach Home v3.html, coach-home-v3.jsx, screenshots home-01-top and home-02-leaderboard
          (the coach desktop that was built first; kept because the records cite it)
Date:     received 2026-09-29; the coach phone and Player Home were built 2026-09-30
Status:   approved (the owner's v2 boards are the spec, D-22)
```

## Design objective

A calm morning view on the depth vocabulary: the day's facts on a lit sheet, no
card grid and no imagery (the owner rejected both). The coach's Home answers
"who needs a look and what is next". The player's answers "what is next, and
where is my game". Everything on it is a fact the app has.

## Problems being solved

Coaches open five screens to learn who has gone quiet, what is on today and how
the last rounds went. Players cannot see their own week and their own scoring in
one place, and have no way to see how long until the next event.

## User goal

Coach: read the day in one glance, then act (message the team, add an event).
Player: know what is next and how the game is going.

## Visual hierarchy

Coach (since 2026-11-15, owner: coach Home is drawn as Player Home, phone and
desktop, with the coach's own content): the framed head (date, greeting, brief,
Message team and New event) with Up next and Waiting on you; the week with today
inside it beside the latest round (`CoachLatest`, the player's paged card); Team
scoring on the player's scoring chart with the team average dashed and its Last
10, Season and All time switch; the team's game as the player's four cards. The
coach-only green hero card, its cards grid and the desktop leaderboard left
Home; the phone dropped the round sheet, the trend sparks and Nudge. Player
desktop: header (date, greeting, brief, Message coach); the sheet with the week
(Up next and its countdown between the days and the agenda) beside Your latest
round; Scoring; By part of the game. Player phone: the hero with Up next, its
countdown and the two actions, then This week, Today, My latest round (paged,
its card inline), Scoring and the parts of the game.

## Components

### Reused Clubhouse primitives

`Avatar`, `Badge`, `Button`, `IconButton`, `Icon`, `Modal` (a sheet on the
phone), `EmptyState` (section and page, D-71), `Skeleton`, `RefreshNotice` (on
`InlineNotice`) and `PageRefreshNotice` (CH-1209: two or more failed reads told
once under the head with one Try again, each failed part's notice `covered`, its
title alone; the parts are named by `coachFailedParts` / `playerFailedParts` in
`model.ts`, from the same flags that draw each part's notice),
`SectionBoundary`, `Segmented`, `ScoreMark`, `ScrollRegion`, `FormLine`, `Nine`,
`usePhoneHero` (the shell's phone chrome), `useChPhone`, `useChReducedMotion`,
`useNow`, `chSwap`. Home also imports the event type label and icon from
Calendar's screens (`calendar/model`, `calendar/views`) and the handicap format
from Roster's (`roster/format`).

### New Clubhouse components

Since 2026-11-15 the coach's page also draws `CoachLatest`, `TeamScoring` (with
`HomeSpanSwitch`), `TeamGame`, `CoachQueue`, `LiveNowCard`, `ClassHomeLine` and
`NextBeyond`, and the phone's Add event is `NewEventLink` (Calendar's editor on
Home, 2026-11-16); the desktop `Leaderboard` and the phone's `RoundSheet` are no
longer drawn. The list below is the page as first built.

Coach: `CoachHome` (with `HomeFirstRun` and `CoachHomeNoTeam`), `HomeActions`,
`Week`, `LatestRound`, `Leaderboard`, `HomeSkeleton` (shared by both roles; its
phone hero is `SkeletonPhoneHero`, drawn in the reader's own shape from the
shell's role; on the desktop `SkeletonDeskHead` draws the head and, after the
week's sheet as the loaded page orders it, `SkeletonDeskForm` the coach's form
and four parts), and the phone's `HomePhone` with `UpNext`, `NoEvents`, `Today`,
`Form`, `WeekStrip`, `Rounds` and `RoundSheet`. Player: `PlayerHome` (with
`DeskNext`, `PlayerFirstRun` and `PlayerHomeNoTeam`), `PlayerHomePhone` (with
its paged `Latest`), `PlayerGame` (`Scoring`, `ScoreChart`, `Legs`, `Leg`,
`Spark`) and `Countdown`. `Week`, `LatestRound` (with a `mine` mode), and the
phone's `UpNext`, `Today` and `WeekStrip` are shared by both roles.

### Modified Clubhouse components

`ui/Nine` became the shared phone scorecard nine (Qualifiers moved onto it); the
page empty state (D-71) and `usePhoneHero` are the foundation's. Nothing else
outside `screens/home` changed for this page. `Week`, `LatestRound`,
`Leaderboard` and `PlayerGame` take `covered` for the page notice; the first-run
pages (`HomeFirstRun`, `PlayerFirstRun`) open under the loaded page's framed
head on desktop (`main[data-canopy]`, the head `data-canopy-head`, held where
the loaded Home sets its date and greeting) and under the Ledger's page intro on
the phone (`ch-h-main--first`).

## Actions affected

The list is `config/clubhouse/pages/P002-home.json` `actions` (13), and the
graph is WIRING.md. Home only reads: every action is a link, a pager, a
segmented choice, the N shortcut or Try again.

## Contract categories affected

All 25 (CONTRACT.md). Eight are N/A with a reason: validation, success, warning,
destructive, state preservation, optimistic UI and data freshness, because Home
takes no input and makes no change, and the Helm Bridge action, which is wired
later (D-68).

## Motion intent

Paging the latest round slides the card 12px out and the next in from that side,
or fades when motion is reduced (CH-2601); a leaderboard row lifts on hover and
shrinks on press (CH-2602). Everything uses the v2 tokens (D-64). The player's
countdown shows its two largest units ("1d 18h", "18h 02m") and ticks its
seconds in place only inside the last hour. There is no count-up and no stagger
beyond the shell's first-paint reveal.

## Haptic intent

v2 grammar (D-70): a selection tick for paging, opening a round's card, choosing
a quick event type and choosing the Scoring window; the light tap for New event
(button or N), Add event and, on the phone, Message coach; nothing for Message
team. Home makes no change, so it has no success or error haptic (21703).

## Desktop

Coach: a 1280px canvas holds Player Home's framed head on the canopy, the week
beside the latest round with Up next leading it (or "No events left this week"
and what comes after, CH-2316), Team scoring under the hairline, and the team's
game below (2026-11-15; the leaderboard table left Home). Player: the same sheet,
then Scoring (a chart of the last 5, 10 or 20 scores against par and the
player's own mean, four figures and one sentence), then the four parts of the
game. Below a 860px canvas (a container query) the sheet stacks into one column.
A team with nothing yet, and a player with nothing yet, get the v2 page empty
state under the date and greeting in place of the rest (D-71).

## Phone

Approved specs `docs/clubhouse/phone/home.md` (coach) and
`docs/clubhouse/phone/home-player.md` (player), from the owner's v2 boards. The
top bar is the green chassis (`usePhoneHero`) over the parchment sheet that
holds the date, the greeting, the brief and Up next. At 820px and below the
phone Home takes over from the desktop page; it is never the desktop shrunk
(21901).

Since 2026-11-15 the coach's phone is Player Home's phone page with the coach's
content (the paragraph after this one describes the player's page it now
follows). The rest of this paragraph is the coach's phone as it was built from
the owner's "Coach - Home - Mobile v2" board (the Mobile clubhouse pass, its
three rounds in order; its stylesheet is not in the handoff folder). The sheet
is the canvas' own parchment (`--ch-workspace`) from the greeting to the tab
bar, so a short page has no seam. The date is the page intro's eyebrow (12px,
the phone text floor) under the engraved double rule, the greeting the bold
condensed sans in forest ink, the brief under it. Up next is the screen's one
green feature card: the event's type, the countdown chip, the title, the time
and place and who is going; with nothing ahead it is the card's empty, with the
quick event types and Add event. Today, the team's scoring, This week and Latest
rounds sit flush under their double rules, their titles in the Ledger's phone
heading (600 19px, forest). Today's rows and the latest rounds sit on the
section's edge between soft seams, the time at the edge as the board sets it;
This week draws today as the solid green key and a competition day as a soft
green tint with its trophy, as the player's does. Every control answers a press
a beat after the finger lands (CH-1606): rows and the week's keys tint, Up next
deepens its green, the quick types and Plan shrink as keys, the section links
dim. A week that did not load says so on the sheet under the greeting, never
inside the green card, and two or more failed reads are told once (CH-1209). The
board's rules that the app's markup never matched (its titles were h3s; it put
today and the competition day on the key, the strip puts them on the day) were
rewritten for the markup, not kept as dead code.

The player's phone follows `Player - Home - Mobile.html` (`m-player-home.jsx`,
`m-player-home.css`), not the coach's, in the Mobile clubhouse pass (owner,
2026-10-08; the Coach Home board's round 3 carried over): the page is the
parchment sheet, Up next with its countdown is the one green feature card,
Message coach and New round under it are the shared buttons (New round
the primary), and every section below sits flush under an engraved double rule
with its title in the bold condensed sans, with no white cards. This week draws
today as the solid green key and a competition day as a soft green tint with its
flag. Today is a small label inside This week, with no Calendar link (the week's
days open it); its rows sit on the section's edge and tint on press: the row
under way reads Now, with none under way the next one reads Next, and a row that
has passed keeps its ink with only its time stepping back. Your latest round
keeps its green scorecard; its GIR, putts and SG are the Ledger's figure row
between hairlines. Scoring and Your game each have their title and one-line meta
in the section's head; Scoring opens on the full-width Last 5 / Last 10 / Last
20 picker (always all three), then the line, the four figures two by two between
hairlines (22px bold sans, green when the average fell or strokes gained is at
or above zero, amber when worse, plain when it rounds to zero; the grey line
under each only states the change), and the italic note. The four parts of the
game are divided by soft rules. The chart's dates are labelled once per day (a
run of one date is labelled where it starts) and its score axis keeps to about
six whole-stroke ticks; a round is marked under par against its own par, and the
par line is drawn only when every round in the window was played to the same
par. The hero's greeting, brief and Up next sit apart by margins that carry more
than one selector, because base.css zeroes every heading's and paragraph's
margin and a one-class rule lost that tie (the brief hugged Up next).

## Accessibility

Named regions and headings, every day of the week read as words, the leaderboard
and both nines as tables, the pager announcing its position, the scorecard a
focusable named region on the phone, and the countdown a timer heard once
(CH-2801 to CH-2806, 21807).

## Data assumptions

Only data the app has. Not shown because no source exists: the prototype's
weather and "Week 7 of 12" (golf teams have no season dates), the coach phone's
"Needs you" rail (defined in `m-home.jsx` and never drawn by it), a team
switcher (one team per coach), a Workout event type (the fourth quick type is
Meeting), and a single-round recap (the round's card links to the player's stats
instead). For the player: the Handicap figure's "down from +0.2 in Aug" (no
handicap history is stored, so it says Index), shot-level notes (driver carry,
proximity) need shot data Home does not read, Tour marks exist for Approach only
(`golf_pga_standards` has greens in regulation among the four), and "the best on
the team" would compare the player with teammates, so it is left out.

Which rounds Home counts (owner, 2026-09-30, Q-122 and Q-123). A round
posted as a total only (18 holes, no nines, no holes) counts in the scores:
the leaderboard's rounds, average, to par and trend, the player's brief ("Your
last three rounds average...") and scoring chart, and the team form's average.
It counts in no hole-level figure: strokes gained, the team form's greens and
putts, and the player's four leg figures, which read the newest rounds with
their holes and say how many ("in the last 3 rounds"). The coach's team form is
Stats' Last 10, so it reads each player's ten newest rounds in any season
(`lastTenFloor`); the leaderboard and the latest rounds stay this season.
Player Home reads the same way: its scoring card (Last 5, 10 and 20), its leg
figures and its brief are the player's newest rounds in any season, and its
strokes gained ("Season, per round") stays the season's.

## Existing backend capabilities used

None of the server actions: both loaders read through the signed-in user's own
Supabase client (`createClient` from `@/lib/supabase/server`). WIRING.md lists
the tables.

## HELD requirements

### New features

None.

### New data/schema

None.

### Owner decisions

D-4 (Message team and New event), D-17 (the brief states facts; "ready" is
accepted replies), D-22 (the owner's phone boards are the spec), D-42 as amended
by MOTION-AND-VISUAL 4.7 (red is for errors only, under par is the gain; gains
green, losses amber), D-60 (page IDs),
D-64 (motion), D-66 (navigation), D-67 (order: phone Home, then player Home),
D-70 (haptics), D-71 (page empty states), Q-66 (the coach phone's differences
from the board), Q-69 (the player Home's differences from the boards).

## Explicit non-goals

Weather, a season week count, the "Needs you" rail, a phone leaderboard, a team
switcher, a single-round recap, and for a player: Post a round, New round
and Add classes until round entry and Classes are rebuilt for players.

## Fresh-build confirmation

```text
[x] No old Fairway presentation is required
[x] No old Fairway component is nested in the new screen (clubhouse:check refuses the imports)
[x] Shared reuse is non-UI/headless infrastructure only (the Supabase client, the season and stats loaders)
```
