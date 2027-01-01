# P013 — CoachHelm: page contract

## Retired on 11 Nov 2026 (owner)

Two older versions of this page are gone. Where the text below still says "the
coach's board" or "the player's board", read the current page.

- The coach's signal-list board (`CoachBoard`: the program pulse, By player, the
  focus card) is retired. The coach's CoachHelm Team page is the drawn golf hole
  (`screens/coachhelm/team/TeamBoard.tsx`). `/golf/dashboard/coachhelm` draws
  it, "CoachHelm is off" (CH-13305) is that page with nothing read, and the
  `coachhelm` preview opens `coachhelm-team`.
- The player's focus board (`PlayerBoard`) is retired. A player's CoachHelm
  Board is Your week (`screens/coachhelm/file/YourWeek.tsx`), and the
  `coachhelm-player` preview draws it (Standing and the Deep dive with
  `?view=`).
- Their catalog codes and board-only contracts are tombstoned
  (`config/clubhouse/bridge-tombstones.json`, 2026-11-11). The write contracts
  (Assign, Dismiss, Undo, Retry, offline) stand: they are the shared action
  row's, tested in `src/clubhouse/__tests__/coachhelm-focus-actions-row.test.tsx`.
- Still open: a coach's Standing and Deep dive of one player are retired by the
  owner in favour of the player file, but not removed, because the file's "Full
  standing" link still opens the coach Standing (`src/clubhouse/AGENTS.md`).

Ask's desktop roster suggestions expose one option per clickable row and
aria-activedescendant on the composing field. Phone uses the existing modal
roster picker. See [popup audit](../../POPUP_AUDIT.md).

<!-- clubhouse:release-audit:start -->
## 2026-10-06 — Smoothness repair

Streaming follow-scroll is scheduled once per browser frame and canceled
when superseded. It rechecks reader position and scrolls instantly. Sending
uses instant scrolling with reduced motion and smooth scrolling otherwise.

See [repair evidence](../../SMOOTHNESS_AUDIT.md).
Normal styling and approved handoffs remain unchanged. Physical-device
verification and durable writes are still pending.

## Current contract audit — 2026-10-06

The manifest reports complete contract coverage and 4 mapped actions. Existing
Bridge IDs, catalog rows and generated contract tables remain authoritative.
Profile render and scroll work during streaming; check drawer focus, player
context and proposal feedback.

The [all-page audit](../../ALL_PAGE_AUDIT.md#p013-coachhelm) distinguishes
implemented/tested behavior from open runtime acceptance; this pass does not
reserve new IDs or mark manual contracts verified.
<!-- clubhouse:release-audit:end -->

Every behaviour CoachHelm promises, by the 25 V2 categories (D-69). A contract's
number is its Bridge ID (D-68: namespace 13, category, item); `Code` is the
catalog code on the element and in the test
(`docs/clubhouse/catalog/coachhelm.md`). Rows without a code are behaviours with
no single element, recorded in `config/clubhouse/bridge-contracts.json` by hand.
The shell's contracts (P001, namespace 1) apply here too and are named where
they carry a category. `clubhouse:check` holds this file to the registry.

The hand contracts on this page start as `reserved`. The registry marks a hand
contract `implemented` only when a test file names its Bridge ID in a test
title, and `coachhelm.test.tsx` names catalog codes, not these IDs yet. Each
note below says which of them a test in that file covers today (`VERIFY.md` has
the same list); the ones it says are not tested, or only partly, stay reserved.
`coachhelm-contracts.test.tsx` and `coachhelm-actions-contracts.test.ts`
(2026-10-19) name 130104, 130608, 130804, 131901, 132101
and 132301 in test titles, so those are implemented. The write contracts
(130702, 130806, 130901 to 130903, 131201, 131401, 131403) are named in
`src/clubhouse/__tests__/coachhelm-focus-actions-row.test.tsx`, on the action
row the surviving pages share. The ones that stay reserved
are 131807 (a script, not a test) and the seven that have a catalog code
(130713, 130721, 130722, 131704, 131808, 131816, 131817): their tests exist, but
the registry marks a coded contract `implemented` only once its CH- code is in
the source, and these are not yet.

## 01 — Default / core UI

Status: DEFINED

One address, `/golf/dashboard/coachhelm`, is the coach's board for a coach and
the player's for a player, and the role is the session's (130101). The server
has read the page before first paint, so nothing is fetched in the browser to
draw it. The focus is the top-ranked insight that is not working, or the one the
person picks (130102), and a coach's players come most pressing first (130103).
Every number is the generator's own, re-shaped and never computed here (130106).
A strength, a card that states no finding and a read that is out of date are
not open signals (130107); the old board's header count of players with an open
signal went with that board (11 Nov 2026). `?view=standing` and `deep-dive` are
the player's own Standing and Deep dive, each read for the signed-in player alone
and only once CoachHelm is on for them; `?view=profile`, the Game profile's old
address, is Standing opened at its How you play section (130760), and
`?view=development` goes to Stats' Development (130104, Q-76); none says "not
rebuilt yet" any more. Tested for each view in `coachhelm-views.test.tsx`: who
it reads for, the switch, a gate lookup that failed, and that a coach following
one of those addresses is a coach and reads no player's data.

Standing covers this season (owner decision 9, 2026-10-24): every row is from
1 August onward, on the team's clock (`golf_team_settings.timezone`). The hero
names the window first ("This season from Aug 1"), and each row says how many
rounds it stands on. A row from before this season's 1 August is dropped, never
labelled as this season's. The lifetime scoring average is not stated under
"This season". The season table's migration (`20261024151000`) was applied on
2026-11-18. If that table is missing or empty, the page reads the lifetime
table, says "Rounds on file" and shows no row counts.
It never says "All time": that table's pressure rows are the last
90 days, which the Pressure group says (DF-P-05). When the player has a test
round on file, which that table counts, the hero adds "test rounds included".
Tested in `coachhelm-standing.test.tsx` and
`coachhelm-standing-shape.test.ts`.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 130101 | — | `COACHHELM_OPENS_FOR_THE_ROLE` | One address gives a coach their CoachHelm (the Team page, the drawn golf hole, with Ask beside it) and a player theirs (Your week, with Standing and the Deep dive beside it), from the session: a coach who also has a player profile is a coach here, and a player's page needs no team. The older boards that once opened here (the coach's signal list, the player's focus board) were retired on 2026-11-11. |
| 130102 | — | `THE_FOCUS_IS_THE_TOP_INSIGHT_THAT_IS_NOT_WORKING` | The player's focus card is the insight the person picked or, without a pick, the top-ranked finding that is current (a read older than the newest round, and a card that states no finding, do not lead), in the delivery feed's own order. The picked insight leaves both lists and the one it replaced joins them; the board holds at most three findings (the focus counted when it is one, so Also worth knowing has at most two) and one strength (a picked strength is that one), in the feed's own order, never re-ranked (NEEDS_MAX, WORKING_MAX). A measured zero (a strokes-gained baseline whose strokes_impact prints as 0.0, coachhelm-strokes.ts) is not one of the board's open reads; any other zero is no estimate and the read stays. Every read the board does not show (past the caps, or a measured zero) is counted in the line that opens the Deep dive, which lists them all, so the count and the lists add up to the Deep dive's reads (a note is in neither). No strokes-a-round figure is drawn from strokes_impact unless it is a real estimate (sg_baseline or peer_delta, non-zero at one decimal: strokesAtStake), and the miner's own "Projected impact: ~0.00 strokes per round." sentence is not drawn when its figure is zero or the row has no estimate (withoutZeroImpact; the stored text is untouched). With only strengths there is no focus and CH-13303 says nothing needs work, and names What's working only when it is drawn. On the coach's board the focus is the chosen player's top insight. |
| 130103 | — | `PLAYERS_ARE_ORDERED_MOST_PRESSING_FIRST` | The coach's By player list is ordered by how pressing each player's top insight is (Priority, then Worth closing, then Minor; a strength last, whatever its own priority), then by how many open signals the player has, then by name. A strength, and a top read that is out of date, come after the findings, and a card that states no finding comes last. The first player's focus is open when the page opens, and picking a player (a toggle, aria-pressed) shows that player's focus. |
| 130104 | — | `FAIRWAY_DRILL_LINKS_SAY_NOT_REBUILT` | The Fairway drills' addresses (where /my-development, /my-game-profile, /my-standing and the focus-area cards send people) land on a screen that exists: ?view=development redirects to Stats' Development tab (/golf/dashboard/stats?tab=dev), and ?view=profile, ?view=standing and ?view=deep-dive are the player's own Game profile, Standing and Deep dive, built for the signed-in player alone (the loader takes the session's player id and nothing from the address). None of them says "not rebuilt yet" any more (the name is the contract's original, kept because Bridge IDs are append-only). ?view=insights, no view and any other value draw the board. A coach's ?view=profile, standing or deep-dive with no ?player= is their own board; with ?player=<golf_players.id> it is the coach's view of that player (spec A, 2026-10-21, which supersedes Q-76's "a coach's equivalents are not asked for"), read only once the id is checked against the coach's team (130807). A player's ?player= means nothing: their views read the session's id. |
| 130106 | — | `INSIGHTS_ARE_GENERATOR_OUTPUT_ONLY` | Every insight is a delivery-action row (EvidenceInsight) re-shaped by toChInsight; nothing is generated, ranked or computed here beyond a gauge's display scale. The value is the generator's own display; the downhill-penalty finding is two bars and no gauge, any other insight with a comparison is a gauge (you, the cohort, and the Tour when it differs) and one with no comparison draws no gauge; the sample names what it counts and the window is days or All rounds; the read is a word; the drill is the attached drill (its text read from golf_drills.description) and the generator's placeholder action is not shown as a drill. An insight is working when it is resolved, or better than the comparison the card draws (the Tour's value where the generator carried a college comparison, never a stored college one the page does not show) at low priority or with an encouraging tone (isNegativePolarityMetric decides which way a number is good; a missing comparison is none, never zero). The read says Solid, Early or Thin from the one table every surface uses. The text is the player's own on the player's board (a coach's "have the player" instruction is dropped) and about the player by their first name on the coach's board (the gauge says "Jonah ·", not "You ·"). |
| 130107 | CH-13904 | `COACH_A_PLAYERS_TOP_CARD_STATES_NO` | Coach: a player's top card states no finding (a note) |

## 02 — Initial loading / skeleton

Status: DEFINED

The route skeleton is a Clubhouse one inside the shell and Fairway's outside it
(until 2026-11-14; since then always the Clubhouse one), in the signed-in role's
shape (130204); a write in flight says so on its button (Assigning, Dismissing,
Undoing: CH-13403). CoachHelm loads no section on its own after the server
render, so there are no section skeletons. The coach's other pages draw their
own skeleton from the address, in loading.tsx and in the route's Suspense alike
(since 2026-12-03): the Track record and the Monday brief their own frame and
head over their cards, a read its page, and a player's file the file; the
Suspense one is chained, so it does not fade in a second time. With a flagged
page's flag off, loading.tsx still draws that page's shape (it cannot read the
flag) and the board lands in its place.

The view switch (the coach's Team and Ask; the player's Board, Standing, Deep
dive and Ask) is one row the route mounts once above the view
(`screens/coachhelm/SwitchFrame.tsx`, N13C-67, N13P-18): on a desk it is the
first thing in the glass top bar, on the phone a 52 px row under the bar, in the
same place for every view, and it is not drawn again when the view changes.
loading.tsx holds it there, inert, over the view's skeleton. A tap moves the
switch at once (one selection tick) and the view under it becomes the next
view's skeleton in the same commit, never the old view held while the server
renders the next; the skeleton's blocks wait 150 ms and, once shown, hold
300 ms (`useBusy`). The other views are prefetched when the page is idle, with
the route's own prefetch only (it stops at the loading boundary), never fetched
whole (CH-R1). A view that finds CoachHelm off (CH-13304, CH-13305) hides the
switch.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 130201 | CH-13401 | `THE_PLAYERS_PAGE_IS_ON_ITS_WAY` | The player's page is on its way |
| 130202 | CH-13402 | `THE_COACHS_PAGE_IS_ON_ITS_WAY` | The coach's page is on its way |
| 130203 | CH-13403 | `ASSIGN_OR_DISMISS_IS_SAVING` | Assign or Dismiss is saving |
| 130204 | — | `THE_ROUTE_SKELETON_TAKES_THE_ROLES_SHAPE` | The route's loading.tsx draws the Clubhouse skeleton only inside the Clubhouse shell (Fairway's skeleton everywhere else), in the shape of the signed-in role's page: the coach's program pulse, then the players beside the focus card; the player's focus card beside a short list. The player's shape is used until the role is known. |
| 130205 | CH-13404 | `A_PLAYERS_ACCEPT_OR_DECLINE_IS_BEING` | A player's Accept is being sent |
| 130206 | CH-13420 | `ASK_THE_CHAT_PAGE_LOADS` | Ask: The chat page loads |
| 130207 | CH-13421 | `ASK_A_REPLY_IS_STREAMING` | Ask: A reply is streaming |
| 130210 | CH-13470 | `STANDING_THE_STANDING_IS_ON_ITS_WAY` | Standing: the standing is on its way |
| 130211 | CH-13480 | `DEEP_DIVE_THE_INSIGHTS_ARE_ON_THEIR` | Deep dive: the insights are on their way |
| 130213 | CH-13430 | `WHATS_NEW_IS_ON_ITS_WAY` | What’s new is on its way |
| 130214 | CH-13431 | `WHATS_NEW_READS_AGAIN` | What’s new reads again (Try again, or the page refreshes) |
| 130215 | CH-13406 | `RECHECK_RUNNING` | Re-check running |

## 03 — Background loading / refresh

Status: N/A — CoachHelm has no realtime, polling or pull to refresh: the server

reads the page once per visit, and Try again reads it again (categories 14 and
15).

## 04 — Empty

Status: DEFINED

First run is a whole-page empty state for each role and each way of having
nothing: a player with no round posted (CH-13301), with rounds and no insight
yet (CH-13302), with only strengths (CH-13303) and with CoachHelm off
(CH-13304); a coach with CoachHelm off (CH-13305), with no players (CH-13307)
and with no team (CH-13308). A coach with players and no signal yet has the
pulse on the page, so that one is the players' section with nothing in it: its
empty line and View roster under the section's heading, in view without
scrolling (CH-13306; states audit, 2026-10-08). Two smaller states sit in the
page: nothing flagged in the pulse (CH-13309) and the count of players with no
insight yet (CH-13310). A failed read is never shown as empty (130411): the
delivery actions answer an empty list when a read fails, so the loaders read the
insights table themselves to tell the two apart. CoachHelm has no search or
filter, so it has no filtered empty state.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 130404 | CH-13304 | `PLAYER_COACHHELM_IS_OFF_FOR_THEM` | Player: CoachHelm is off for them (the board, and Standing and Deep dive, which say the same, answered at once and with no sub-navigation) |
| 130405 | CH-13305 | `COACH_COACHHELM_IS_OFF` | Coach: CoachHelm is off (by them, by the team, or globally) |
| 130408 | CH-13308 | `COACH_NOT_ON_A_TEAM` | Coach: not on a team |
| 130411 | — | `A_FAILED_READ_IS_NEVER_DRAWN_AS_EMPTY` | The delivery actions answer an empty list or map when a read fails, so the loaders tell a failed read from a first run. An empty feed, or empty top insights, while a drawable visible insight is on file (for a player, one they have not dismissed themselves: the newest feedback row per insight decides) is a failed read (CH-13201, CH-13202), and so is a failed visible-insights, feedback or roster read; only when that check finds nothing is it a first run (CH-13301, CH-13302, CH-13306). A player who dismissed every insight themselves is a first run, not a failure, and a failed roster read is never an empty team (CH-13307). |
| 130412 | CH-13320 | `ASK_A_CONVERSATION_THAT_IS_GONE_OR` | Ask: A conversation that is gone or not the coach's |
| 130413 | CH-13321 | `ASK_THE_ROSTER_IS_EMPTY` | Ask: The roster is empty |
| 130414 | CH-13322 | `ASK_PLAYERS_BUT_NO_RECORDED_ROUND` | Ask: Players but no recorded round (the rounds read landed and found none) |
| 130415 | CH-13323 | `ASK_NO_CHATS_YET` | Ask: No chats yet |
| 130416 | CH-13324 | `ASK_A_CHAT_SEARCH_WITH_NO_MATCH` | Ask: A chat search with no match |
| 130418 | CH-13350 | `ASK_A_READ_TOOL_FOUND_NOTHING_RECORDED` | Ask: A read tool found nothing recorded |
| 130419 | CH-13360 | `PROFILE_NO_MEASURE_HAS_ENOUGH_ROUNDS_YET` | Standing: How you play has no measure with enough rounds yet (no genome row, or one with nothing computed) |
| 130420 | CH-13361 | `PROFILE_SOME_MEASURES_HAVE_ENOUGH_ROUNDS_AND` | Standing: How you play is an early read (some measures have enough rounds, some do not) |
| 130421 | CH-13370 | `STANDING_NO_STANDING_ROW_YET` | Standing: no standing row yet |
| 130422 | CH-13371 | `STANDING_AN_EARLY_READ` | Standing: an early read (rows, but under five rounds on file, or the count unknown) |
| 130423 | CH-13372 | `STANDING_A_STAT_THE_TEAM_IS_TOO` | Standing: a stat the team is too small to compare on (under five teammates have it) |
| 130424 | CH-13373 | `STANDING_A_STAT_WHOSE_TOUR_VALUE_IS` | Standing: a stat whose Tour value is not comparable |
| 130425 | CH-13380 | `DEEP_DIVE_NO_ROUND_POSTED_YET` | Deep dive: no round posted yet (nothing to read, and the countable-round count is 0) |
| 130426 | CH-13381 | `DEEP_DIVE_ROUNDS_POSTED_NO_INSIGHT_YET` | Deep dive: rounds posted, no insight yet (or the round count is unknown) |
| 130427 | CH-13382 | `DEEP_DIVE_A_READ_NAMES_NO_ROUNDS` | Deep dive: a read names no rounds, or none of them can be listed |
| 130428 | CH-13383 | `DEEP_DIVE_A_READ_HAS_NO_TREND` | Deep dive: a read has no trend |
| 130429 | CH-13384 | `DEEP_DIVE_A_READ_IS_NOT_PART` | Deep dive: a read is not part of a plan |
| 130430 | CH-13330 | `WHATS_NEW_NOTHING_IN_THE_PAST_SEVEN` | What’s new: nothing in the past seven days |
| 130431 | CH-13331 | `WHATS_NEW_THE_CHOSEN_KIND_HAS_NOTHING` | What’s new: the chosen kind (Insights, Patterns, Focus areas) has nothing this week |
| 130432 | CH-13332 | `WHATS_NEW_A_CATEGORY_CAME_BACK_AT` | What’s new: a category came back at its row ceiling (200) |
| 130433 | CH-13311 | `COACH_PLAYER_PAGE_PLAYER_NOT_ON_THE` | Coach player page, player not on the team: the id in the address is not a player on this coach's team (not an id, not on the team, on another team the coach staffs, or no longer active) |
| 130434 | CH-13313 | `COACH_PLAYER_PAGE_COACHHELM_OFF_FOR_THE` | Coach player page, CoachHelm off for the player: it is off for that player's team |
| 130435 | CH-13374 | `STANDING_A_PART_OF_THE_ROUND_ON` | Standing: a part of the round on Where strokes go has no figure (no strokes-gained row for it, or no Tour figure to compare with) |
| 130436 | CH-13395 | `PRACTICE_NEW_PLAN_AND_SOMEONE_WITH_NO` | Practice: New plan, and someone with no team |
| 130437 | CH-13396 | `PRACTICE_A_COACHS_FIRST_PLAN_OR_NO` | Practice: a coach's first plan, or no practice this week |
| 130438 | CH-13397 | `PRACTICE_A_PLAYER_WITH_NOTHING_PUBLISHED` | Practice: a player with nothing published |
| 130440 | CH-13334 | `WHATS_NEW_NO_FOCUS_AREA_IS_OPEN` | What’s new: no focus area is open on the team |
| 130490 | CH-13385 | `WHATS_NEW_SOMEONE_WITH_NO_TEAM` | What’s new: someone with no team (no organization, or the team lookup answered none; a lookup that failed is CH-13231; GAP-S-36) |
| 130491 | CH-13386 | `A_PLAYER_FILE_OR_YOUR_WEEK_FOR` | A player file or Your week for a player with no rounds (GAP-S-23) |

## 05 — Validation

Status: DEFINED

The board has no form: Assign as focus, Dismiss and Undo are buttons, and what
they send is the insight's own text. The Ask composer has one rule: nothing is
sent while an action card waits for Confirm or Cancel, and the box says why
(CH-13120).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 130501 | CH-13120 | `ASK_SEND_WHILE_AN_ACTION_CARD_WAITS` | Ask: Send while an action card waits for Confirm or Cancel |
| 130502 | CH-13180 | `PRACTICE_A_DRILL_RUNS_PAST_ITS_TURN` | Practice: a drill runs past its turn |
| 130503 | CH-13181 | `PRACTICE_AN_ALL_DAY_PRACTICE_IN_NEW` | Practice: an all-day practice in New plan |

## 06 — Server / system error

Status: DEFINED

Every write has its own toast naming what failed and what to do, with Retry
(CH-13001 to CH-13003). A player who already has an active focus on the metric
is not an error (130903). Every section that fails to load has its own notice
with Try again (CH-13201 to CH-13203), and a crash stays in its section
(CH-13204, `SectionBoundary`). A gate that cannot be looked up is a failed read
and not "CoachHelm is off" (130608), for a coach as for a player; see the
contract for what the coach's board draws in that case. The toast's Retry runs
the whole change again, follow-ups included (131401). What's new treats its team
lookup the same way: one that could not run fails the feed (CH-13231), never the
no-team state (CH-13385).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 130601 | CH-13001 | `ASSIGN_AS_FOCUS_FAILS` | Assign as focus fails |
| 130602 | CH-13002 | `DISMISS_FAILS` | Dismiss fails |
| 130603 | CH-13003 | `UNDO_FAILS` | Undo fails |
| 130607 | CH-13204 | `A_SECTION_CRASHES_WHILE_DRAWING` | A section crashes while drawing |
| 130608 | — | `A_FAILED_GATE_LOOKUP_IS_A_FAILED_READ_NOT_OFF` | The gate that says CoachHelm is off is asked first. A gate that throws, or whose reason says the lookup failed, is a failed read and not off: a player gets Your insights didn't load (CH-13201) and a coach gets the roster flagged as failed (CH-13202); it is logged as gate. Fixed since: on a coach's gate failure the pulse is still read and drawn beside the CH-13202 notice, never the empty line (coachhelm-contracts.test.tsx). |
| 130609 | CH-13004 | `A_PLAYERS_ACCEPT_OF_A_PROPOSED_FOCUS` | A player's Accept of a proposed focus area fails |
| 130610 | CH-13005 | `A_PLAYERS_DECLINE_OF_A_PROPOSED_FOCUS` | A player's Decline of a proposed focus area fails (written when its Undo toast goes, CH-13912) |
| 130612 | CH-13050 | `ASK_AN_ACTION_COACHHELM_PROPOSED_FAILS_AFTER` | Ask: An action CoachHelm proposed fails after Confirm |
| 130614 | CH-13221 | `ASK_THE_CHAT_CONTEXT_DOES_NOT_LOAD` | Ask: The chat context (the program) does not load, or its roster read fails |
| 130615 | CH-13222 | `ASK_THE_CHAT_LIST_DOES_NOT_LOAD` | Ask: The chat list does not load |
| 130617 | CH-13224 | `ASK_A_CONVERSATION_OR_ITS_MESSAGES_DO` | Ask: A conversation or its messages do not load |
| 130618 | CH-13225 | `ASK_ONE_SECTION_OF_THE_PAGE_CRASHES` | Ask: One section of the page crashes |
| 130619 | CH-13250 | `ASK_A_READ_TOOL_BEHIND_AN_ANSWER` | Ask: A read tool behind an answer failed |
| 130620 | CH-13251 | `ASK_AN_ANSWER_FAILS_WHILE_IT_STREAMS` | Ask: An answer fails while it streams |
| 130621 | CH-13252 | `ASK_AN_ANSWER_ARRIVES_MALFORMED_AND_IS` | Ask: An answer arrives malformed and is rejected |
| 130624 | CH-13255 | `ASK_THE_EVIDENCE_PANEL_IS_OPENED_FOR` | Ask: The evidence panel is opened for a player the conversation has nothing on |
| 130625 | CH-13260 | `PROFILE_THE_GAME_PROFILE_DOESNT_LOAD` | Standing: How you play doesn't load (the genome read fails or throws) |
| 130626 | CH-13270 | `STANDING_THE_STANDING_DOESNT_LOAD` | Standing: the standing doesn't load (the standing read fails or throws) |
| 130627 | CH-13271 | `STANDING_THEIR_SCORING_AVERAGE_DOESNT_LOAD` | Standing: their scoring average doesn't load (the read every projection starts from fails) |
| 130628 | CH-13280 | `DEEP_DIVE_THE_INSIGHTS_DONT_LOAD` | Deep dive: the insights don't load (the delivery read throws, or comes back empty while undismissed insights are on file, or a read after it throws) |
| 130629 | CH-13281 | `DEEP_DIVE_THE_ROUNDS_BEHIND_A_READ` | Deep dive: the rounds behind a read don't load (that one read of `golf_rounds` fails) |
| 130630 | CH-13282 | `DEEP_DIVE_THEIR_FOCUS_AREAS_AND_GOALS` | Deep dive: their focus areas and goals don't load |
| 130631 | CH-13283 | `DEEP_DIVE_THE_CATEGORY_TRENDS_DONT_LOAD` | Deep dive: the category trends don't load (`getThemesForPlayer` answers `success: false` or throws) |
| 130633 | CH-13207 | `COACH_A_READ_ABOUT_THE_TOP_CARD` | Coach: a read about the top card failed: which focus areas were made from it, which were declined, or the newest round (whether the read is still current) |
| 130634 | CH-13208 | `A_READ_BESIDE_THE_CARDS_FAILED_THE` | A read beside the cards failed: the Tour's values (or the team they come from), the drills' text, which reads are Assigned (the player's board and Deep dive), or the newest round |
| 130636 | CH-13272 | `STANDING_THE_COHORT_LOOKUP_FAILED` | Standing: the cohort lookup (their team's gender, which picks the Tour) failed |
| 130638 | CH-13230 | `WHATS_NEW_A_REFRESH_FAILS_AFTER_THE` | What’s new: a refresh fails after the week loaded |
| 130639 | CH-13231 | `WHATS_NEW_THE_FEED_DOESNT_LOAD` | What’s new: the feed doesn’t load (the action fails, the coach's team could not be looked up, or every kind's read fails: insights, patterns with the roster behind them, and focus areas; GAP-S-02) |
| 130640 | CH-13232 | `WHATS_NEW_THE_FEED_CRASHES_WHILE_DRAWING` | What’s new: the feed crashes while drawing |
| 130641 | CH-13209 | `COACH_PLAYER_PAGE_DID_NOT_LOAD_ON` | Coach player page did not load: on a coach's view of one player (`?view=…&player=`), the check that the player is on this coach's team failed (the membership, the name, the newest round, or a CoachHelm gate lookup) |
| 130642 | CH-13007 | `RECHECK_RATE_LIMITED` | Re-check rate-limited |
| 130643 | CH-13273 | `STANDING_THE_OPEN_READS_BEHIND_WHERE_STROKES` | Standing: the open reads behind Where strokes go don't load |
| 130644 | CH-13006 | `RECHECK_FAILS` | Re-check fails or is offline |
| 130645 | CH-13080 | `PRACTICE_THREE_SAVES_IN_A_ROW_FAILED` | Practice: three saves in a row failed (the design's CH-17001) |
| 130646 | CH-13081 | `PRACTICE_PUBLISH_WENT_THROUGH` | Practice: publish went through |
| 130647 | CH-13082 | `PRACTICE_DELETE_DRAFT_REFUSED` | Practice: Delete draft refused |
| 130648 | CH-13083 | `PRACTICE_A_NEW_DRILL_SAVED` | Practice: a new drill saved |
| 130649 | CH-13084 | `PRACTICE_OFFLINE_WHILE_EDITING` | Practice: offline while editing |
| 130650 | CH-13008 | `REMOVE_FOCUS_ON_A_READ_FAILS` | Remove focus on a read fails (written when its Undo toast goes) |
| 130656 | CH-13287 | `PRACTICE_NEW_PLAN_OPENED_FROM_A_CALLED` | Practice: New plan opened from a called-off practice’s plan that isn’t on the list to copy any more (PRAC-C10) |
| 130657 | CH-13234 | `WHATS_NEW_THE_TEAMS_FOCUS_AREAS_DONT` | What’s new: the team’s focus areas (or the roster they are read for) don’t load while the week did |
| 130690 | CH-13285 | `WHATS_NEW_ONE_OR_TWO_KINDS_DONT` | What’s new: one or two kinds don’t load (insights, patterns or the roster behind them, focus areas) while the rest answered (GAP-S-02) |
| 130691 | CH-13286 | `PRACTICE_ONE_PART_OF_A_PAGE_DOESNT` | Practice: one part of a page doesn’t load: the team's plan format (on a plan, or on Plan format), a saved template picked for New plan, or part of the drill bank (GAP-S-03, GAP-S-07, GAP-S-28, GAP-S-37) |

## 07 — Network / offline

Status: DEFINED

Every write refuses while offline before anything is sent, with the shell's
toast naming what did not happen (130702), the error haptic and Retry. A save
over 5 seconds says so once (the shell's). CH-13901, the dismissed notice, sits
in this category by its kind's default: it is the outcome of a Dismiss and not a
network state. CoachHelm has no realtime, so it has no connection-lost state of
its own.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 130701 | CH-13901 | `AN_INSIGHT_IS_DISMISSED` | An insight is dismissed |
| 130702 | — | `WRITES_REFUSE_OFFLINE` | Assign as focus, Dismiss and Undo are refused while the browser is offline, before anything is sent: the shell's toast (CH-1903) names what did not happen (Couldn’t assign the focus to Jonah: you’re offline), the error haptic fires and Retry is offered. Dismiss's warning haptic has already fired when the refusal comes. |
| 130703 | CH-13902 | `A_PROPOSED_FOCUS_AREA_IS_ACCEPTED_OR` | A proposed focus area is accepted or declined |
| 130704 | CH-13920 | `ASK_SEND_WHILE_OFFLINE` | Ask: Send while offline |
| 130705 | CH-13921 | `ASK_A_SEND_FAILS` | Ask: A send is refused for good (no Try again) |
| 130706 | CH-13922 | `ASK_A_NEW_THREAD_STARTS` | Ask: A new thread starts |
| 130707 | CH-13923 | `ASK_THE_SUB_TAB_STRIP` | Ask: The sub-tab strip |
| 130708 | CH-13950 | `ASK_COPY_AN_ANSWER` | Ask: Copy an answer |
| 130709 | CH-13951 | `ASK_COACHHELM_PROPOSES_AN_ACTION` | Ask: CoachHelm proposes an action |
| 130710 | CH-13952 | `ASK_A_PROPOSED_ACTION_IS_CANCELLED` | Ask: A proposed action is set aside |
| 130711 | CH-13953 | `ASK_A_CONFIRMED_ACTION_LANDS` | Ask: A confirmed action lands |
| 130712 | CH-13930 | `PLAYER_THE_SUB_NAVIGATION` | Player: the sub-navigation |
| 130713 | CH-13931 | `PLAYER_DEVELOPMENT` | Player: Development |
| 130714 | CH-13980 | `DEEP_DIVE_A_READ_IS_OPENED_ON` | Deep dive: a read is opened on the phone |
| 130715 | CH-13981 | `DEEP_DIVE_AN_ADDRESS_NAMES_A_READ` | Deep dive: an address names a read (`?view=deep-dive&insight=<id>`) |
| 130716 | CH-13982 | `DEEP_DIVE_A_CAUSE_IS_A_HYPOTHESIS` | Deep dive: a cause is a hypothesis |
| 130717 | CH-13907 | `COACH_THE_PLAYER_DECLINED_A_FOCUS_MADE` | Coach: the player declined a focus made from the top card, and none stands now |
| 130720 | CH-13910 | `DEEP_DIVE_THE_READ_THAT_WAS_OPEN` | Deep dive: the read that was open is no longer on the page after a refresh |
| 130721 | CH-13911 | `COACH_PLAYER_COMING_BACK_TO_THE_PAGE` | Coach, player: coming back to the page (Back, a reload, a link) after leaving it |
| 130722 | CH-13924 | `ASK_COMING_BACK_TO_THE_PAGE_AFTER` | Ask: coming back to the page after leaving it |
| 130723 | CH-13912 | `PLAYER_A_PROPOSED_FOCUS_AREA_IS_DECLINED` | Player: a proposed focus area is declined (wave 7, decision C) |
| 130724 | CH-13990 | `COACH_PLAYER_WHAT_THE_ENGINE_KNOWS_ABOUT` | Coach, player: what the engine knows about a read |
| 130725 | CH-13991 | `COACH_PLAYER_WHY_DO_YOU_THINK_SO` | Coach, player: why do you think so |
| 130726 | CH-13992 | `COACH_PLAYER_READS_THE_RECHECK_CLEARED` | Coach, player: reads the recheck cleared |
| 130727 | CH-13993 | `DEEP_DIVE_THE_READS_WHY_LINE_FROM` | Deep dive: the Read's Why line from the cause state |
| 130729 | CH-13960 | `COACH_THE_TRACK_RECORD` | Coach: the Track record (`?view=track-record`) |
| 130730 | CH-13961 | `TRACK_RECORD_A_LEVEL_WITH_ENOUGH_RECHECKED` | Track record: a level with enough rechecked reads (10 or more) |
| 130731 | CH-13962 | `TRACK_RECORD_A_LEVEL_OR_A_FAMILY` | Track record: a level or a family with fewer than 10 rechecked reads |
| 130732 | CH-13963 | `TRACK_RECORD_THE_STAFFS_CORRECTIONS` | Track record: the staff's corrections |
| 130733 | CH-13964 | `TRACK_RECORD_ONE_ROW_PER_FAMILY` | Track record: one row per family |
| 130734 | CH-13965 | `TRACK_RECORD_COACHHELM_IS_OFF_FOR_THE` | Track record: CoachHelm is off for the team |
| 130735 | CH-13966 | `TRACK_RECORD_A_READ_IT_IS_MADE` | Track record: a read it is made from failed |
| 130736 | CH-13967 | `TRACK_RECORD_THE_DATABASE_CANNOT_ANSWER_YET` | Track record: the database cannot answer yet (its function is not applied) |
| 130737 | CH-13968 | `TRACK_RECORD_NOTHING_SHOWN_SINCE_THE_SEASON` | Track record: nothing shown since the season start |
| 130739 | CH-13970 | `COACH_PLAYER_CORRECTION_CHIPS` | Coach, player: correction chips |
| 130740 | CH-13971 | `COACH_PLAYER_ANSWER_RECORDED` | Coach, player: answer recorded |
| 130741 | CH-13972 | `COACH_READ_HELD_BACK` | Coach: read held back |
| 130746 | CH-13936 | `MONDAY_BRIEF_COACHHELM_IS_OFF_FOR_THE` | Monday brief: CoachHelm is off for the team |
| 130747 | CH-13937 | `MONDAY_BRIEF_A_READ_IT_IS_MADE` | Monday brief: a read it is made from failed |
| 130749 | CH-13939 | `MONDAY_BRIEF_THE_COUNTS_LINE` | Monday brief: the counts line |
| 130750 | CH-13932 | `COACH_THE_MONDAY_BRIEF` | Coach: the Monday brief (`?view=monday-brief`) |
| 130751 | CH-13933 | `MONDAY_BRIEF_A_PLAYER_READ_AT_LIKELY` | Monday brief: a player read at Likely or above |
| 130752 | CH-13934 | `MONDAY_BRIEF_THE_TEAM_PATTERN_ROW` | Monday brief: the team pattern row |
| 130753 | CH-13935 | `MONDAY_BRIEF_NOTHING_TO_RAISE_THIS_WEEK` | Monday brief: nothing to raise this week |
| 130754 | CH-13944 | `RECHECK_READS` | Re-check reads (coach) |
| 130755 | CH-13945 | `RECHECK_LANDS` | Re-check lands |
| 130756 | CH-13996 | `DEEP_DIVE_WHERE_IT_HAPPENED` | Deep dive: where it happened (chs-38) |
| 130757 | CH-13926 | `ASK_A_CHATS_NEW_NAME_THE_SERVER` | Ask: a chat's new name the server refused (C2) |
| 130758 | CH-13927 | `ASK_A_DELETE_THE_SERVER_REFUSED` | Ask: a delete the server refused (C2) |
| 130759 | CH-13928 | `ASK_A_CHAT_DELETED_FROM_THE_CHATS` | Ask: a chat deleted from the Chats list (C2) |
| 130760 | CH-13913 | `PLAYER_COACH_GAME_PROFILES_OLD_ADDRESS` | Player, coach: Game profile's old address (`?view=profile`, and `view=profile&player=` for a coach; chs-37) |
| 130761 | CH-13914 | `ASK_AN_ANSWER_NAMES_A_PLAYERS_READS` | Ask (coach): an answer names a player's reads (chs-39) |
| 130762 | CH-13915 | `STANDING_HOW_YOU_PLAY` | Standing: How you play (chs-37) |
| 130763 | CH-13916 | `PLAYER_THEIR_OWN_COURSE_PLAN_OFFERED_BY` | Player: their own Course plan (chs-21 / par-14), offered by the loader |
| 130765 | CH-13929 | `ASK_UNDO_OF_A_DELETE_THE_SERVER` | Ask: Undo of a delete the server refused (C2) |
| 130766 | CH-13940 | `ASK_UNDO_ON_A_SAVED_NOTE_THAT` | Ask: Undo on a saved note that did not remove it (C5) |
| 130767 | CH-13947 | `ASK_A_LONG_CHATS_EARLIER_MESSAGES` | Ask: a long chat's earlier messages (R8) |
| 130768 | CH-13948 | `PLAYER_FILE_THE_DISMISSED_READS_DID_NOT` | Player file: the dismissed reads did not load (S8) |
| 130769 | CH-13949 | `ONE_READ_THE_TREND_CACHE_OR_THE` | One read: the trend cache or the hole scores did not load (S8) |
| 130770 | CH-13954 | `ASK_A_FACT_IS_REMOVED_FROM_COACHHELM` | Ask: A fact is removed from CoachHelm knows |
| 130781 | CH-13984 | `BRIEF_THIS_WEEKS_OPEN_READS` | Brief: this week's open reads |
| 130782 | CH-13985 | `BRIEF_WHAT_PLAYERS_ARE_WORKING_ON` | Brief: what players are working on |
| 130783 | CH-13986 | `BRIEF_HOW_THE_READS_HAVE_HELD` | Brief: how the reads have held |
| 130784 | CH-13987 | `BRIEF_GOALS_AND_STANDING` | Brief: goals and standing |
| 130788 | CH-13998 | `INTELLIGENCE_AND_ITS_OLD_SUB_LINKS` | /intelligence and its old sub-links |
| 130790 | CH-13925 | `ASK_NEW_CHAT_WHILE_THE_OPEN_CHAT` | Ask: New chat while the open chat has messages (GAP-H-08) |

## 08 — Permission / authorization

Status: DEFINED

Who may open the page: a coach or a player with `golf_clubhouse_ui` on; anyone
else gets the Fairway page (130805). Since 2026-11-14 the flag and the Fairway
page are gone and every signed-in coach or player gets the Clubhouse route. The
role decides the view: only the coach's board has Assign, Dismiss and Undo, and
the player's board has no write (130801). A coach reads only the active players
of the team the shell resolved, whichever other teams they staff (130802), and a
player reads only their own insights, with or without a team (130803). Assign is
offered only for an insight that has no focus made from it, a strength included
(130806, Q-80). Off a team a coach gets the no-team page (CH-13308, category
04). The server actions are the gate that counts (130804, reserved: read, not
run). The program pulse is the coach's own (`getCoachProgramPulse` takes no
team) and this page's team comes from `resolveClubhouseTeam`; both follow the
active-team cookie and nothing here proves they can never differ.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 130801 | — | `CONTROLS_FOLLOW_THE_ROLE` | The coach's controls (Assign as focus, Dismiss, Undo) exist only on the coach's pages. A player's CoachHelm (Your week) is never drawn Assign, Dismiss, Undo or Share: the one thing a player writes is their answer to a proposal, Accept or Decline. No page has a Share button: no action sits behind it. |
| 130802 | — | `A_COACH_READS_ONLY_THE_TEAMS_ACTIVE_PLAYERS` | A coach's board reads only the active members of the team the shell resolved (golf_team_members, team_id and status active), whichever other teams the coach staffs; only those ids reach the visible-insights read, the top-insight read (one per player) and the focus-area read. A coach session with no resolved team, or one that is not a coach team, gets the no-team page (CH-13308) and no player is read. The program pulse is the coach's own (getCoachProgramPulse, which resolves its team through the coach chat context), not a read of this page's team id. |
| 130803 | — | `A_PLAYER_READS_ONLY_THEIR_OWN_INSIGHTS` | A player's board is built from the session's own player id and nothing else: the gate, the feed (up to 30), the dismissal read and the rounds count are that player's, with or without a team, and no team read or teammate's insight reaches it. |
| 130804 | — | `SERVER_ACTIONS_ARE_THE_GATE` | Every write is checked again by its server action, whatever the board shows: dismissInsight and reactivateInsight refuse a caller who is not a coach of the insight's team (verifyInsightAccess; an insight with no team is refused) and update only that team's row; createFocusAreaFromInsightV2 refuses a caller who fails verifyPlayerAccess for the player (a coach of the player's team, or the player themself, whose own use would make an active focus with no proposal and is not reachable from this board) and refuses a second active focus on the same metric with ACTIVE_FOCUS_DUPLICATE_ERROR. Run in coachhelm-actions-contracts.test.ts against the real actions. |
| 130805 | — | `THE_PAGE_GIVES_CLUBHOUSE_ONLY_BEHIND_THE_FLAG` | A signed-in coach or player gets the Clubhouse route, drawn in place with no redirect, and ?view= is handed to it; no session goes to sign in. (Fairway's CoachHelm page was retired, 2026-11-14.) |
| 130806 | — | `ASSIGN_IS_OFFERED_ONLY_FOR_AN_INSIGHT_NOT_YET_MADE` | Assign as focus is offered when no focus has been made from the read. One that is working (a strength) is offered too, as a keep-doing focus (Q-80); it can also be dismissed. One with a proposed, active, in-progress or paused focus already made from it opens as the Assigned chip (CH-13601): the loader reads only those statuses, so a declined or completed focus leaves the read assignable again. |
| 130807 | — | `A_COACH_READS_ONE_PLAYER_ONLY_THROUGH_THE_SCOPE` | A coach's view of one player (?view=deep-dive\|standing\|profile&player=) reads nothing about the player until loadCoachPlayerScope has found the id an active member of the team the shell resolved (golf_team_members, team_id, player_id and status active, through the session's client): an id that is not a uuid is answered with no query, and any id not on this team, on another team the coach staffs, or no longer active is the one "That player isn't on your team" page (CH-13311), so the page never says whether a player exists. The three loaders take only the branded scope that check makes, never an id (a raw id does not compile), because Standing's standing map and the goals read through the service client. A read the check needs that fails is CH-13209, never CH-13311. The Deep dive reads the coach feed (getInsightsForCoach with player_id), never the player's, and every row of anyone else's is dropped. |

From the shell (P001): 10801 CLUBHOUSE_GATE, 10802 ROLE_SCOPED_NAV,
10803 TEAM_SWITCH_IS_A_HEAD_COACHS, 10804 CH-1911.

## 09 — Success

Status: DEFINED

A change that lands confirms itself where it happened and does not ask for a
toast: the Assigned chip, the dismissed notice, the returned focus card
(130901); Assign makes a proposal the player accepts (130902, Q-77); a player
who already has the focus is treated as done, with one toast saying so (130903).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 130901 | — | `CHANGE_LANDED` | A change that lands confirms itself in place with the success haptic and no toast: Assign becomes the chip Assigned as Jonah’s focus, Dismiss becomes the dismissed notice, Undo brings the action row back. The one toast is the existing-focus outcome (130903). |
| 130902 | — | `ASSIGN_MAKES_A_PROPOSAL_THE_PLAYER_ACCEPTS` | Assign as focus sends the insight's own title, first sentence, area type and metric to createFocusAreaFromInsightV2, which makes a proposal (a coach's use is a prescription), not an active focus. The chip says Assigned and the line under it says the player sees it as a proposal and accepts it to start. The player answers it on their own pages (Q-77); the coach's action row has no Accept or Decline. |
| 130903 | — | `AN_EXISTING_ACTIVE_FOCUS_IS_THE_OUTCOME_WANTED` | When the write answers ACTIVE_FOCUS_DUPLICATE_ERROR (the player already has an active focus on that metric), Assign is done, not failed: the chip shows and a toast says the player already has a focus on this, with no failure toast and no error haptic. The proposal line is left out, because it is not known whether they have started it. |

From the shell (P001): 10901 CHANGE_LANDED.

## 10 — Warning

Status: N/A — CoachHelm has no non-blocking warnings: the one notice it raises

(the player already has a focus on this) is an outcome the coach wanted
(category 09), and the warning haptic before Dismiss is category 17.

## 11 — Destructive

Status: DEFINED

Dismiss is undoable, so it does not ask: the notice keeps Undo in place until
the page is left (CH-13901, category 07), and Undo restores the state the
insight had (131403). Practice's builder deletes: a block goes at once with
Undo, Split evenly says when it replaces groups, and a plan another coach
saved is never overwritten.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 131101 | CH-13580 | `PRACTICE_ANOTHER_COACH_SAVED_FIRST_OR_STARTED` | Practice: another coach saved first, or started this practice's plan |
| 131102 | CH-13581 | `PRACTICE_A_BLOCK_DELETED` | Practice: a block deleted |
| 131103 | CH-13582 | `PRACTICE_SPLIT_EVENLY` | Practice: Split evenly |
| 131104 | CH-13583 | `PRACTICE_A_GROUP_REMOVED` | Practice: a group removed |

## 12 — State preservation

Status: DEFINED

The Assigned chip and the dismissed notice live in the page's own state
(`useFocusActions`), per read, so they stay while the page is open (131201).
Nothing of it is in the address: a reload reads the server again. There is no
form, so no text to keep. The old board's kept player went with that board
(11 Nov 2026).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 131201 | — | `THIS_VISITS_CHANGES_STAY_WHILE_THE_PAGE_IS_OPEN` | The Assigned chip and the dismissed notice are held in the page's own state (useFocusActions), per read: opening another read and coming back finds the chip or the notice still there. A reload reads the server again (the chip then comes from the focus-area read). Nothing of it is kept in the address. |

## 13 — Optimistic UI

Status: N/A — nothing is optimistic: the chip, the dismissed notice and the

returned card wait for the server, and the buttons stay disabled until it
answers (CH-13403).

## 14 — Retry / recovery

Status: DEFINED

The error toast's Retry runs the same write with the same arguments, and when it
lands everything the button would have done follows (131401); Try again on a
failed-read notice has the server read the whole page again (131402); Undo puts
an insight back in the state it had (131403).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 131401 | — | `RETRY_FINISHES_THE_JOB` | The error toast's Retry runs the same write again with the same arguments, and when it lands everything the button would have done follows, because the follow-ups live inside the action: Assign shows the chip, Dismiss the notice, Undo the returned action row. Every control of the row waits while any of the three is running. |
| 131402 | — | `TRY_AGAIN_REREADS_THE_PAGE` | Try again on a failed-read notice has the server read the whole page again (router.refresh, through useRefresh); no section re-reads itself and nothing retries a read on its own. |
| 131403 | — | `UNDO_RESTORES_THE_STATE_THE_INSIGHT_HAD` | Undo calls reactivateInsight with the lifecycle state the insight had when it was dismissed (detected, matured, addressed or resolved), so it returns to the feed where it was rather than always as new. The dismissed notice stays until it has landed. |

From the shell (P001): 11401 ROUTE_TRY_AGAIN, 11402 TOAST_RETRY.

## 15 — Data freshness / sync

Status: DEFINED

Nothing refreshes in the background: the page is as fresh as its last read.
Each card says when its read was made (131503), and a read older than
the player's newest completed round is marked Out of date rather than drawn as
current (131502, 131504); the check reads the player's completed countable
rounds and writes nothing. Insights are ranked and deduplicated by the delivery
actions and counted through the v3 visibility rules, not by this page. Not
tested: that a landed Assign or Undo does not call `router.refresh`.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 131502 | CH-13903 | `A_READ_IS_OLDER_THAN_THE_PLAYERS` | A read is older than the player's newest completed round |
| 131503 | CH-13905 | `A_CARD_SAYS_WHEN_ITS_READ_WAS` | A card says when its read was made |
| 131504 | CH-13906 | `COACH_THE_TOP_READ_IS_OUT_OF` | Coach: the top read is out of date |

## 16 — Micro animation

Status: DEFINED

The Assigned chip and the dismissed notice rise in once, and appear at once with
reduced motion or Animations off (CH-13601); on desktop hovering a row or a
player takes the Ledger row tint and a press deepens it (CH-13602, preview
only). Everything else is the shell's (D-64).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 131601 | CH-13601 | `AN_INSIGHT_IS_ASSIGNED_OR_DISMISSED` | An insight is assigned or dismissed, or a proposed focus area is answered |
| 131602 | CH-13602 | `HOVERING_AN_INSIGHT_ROW_OR_A_PLAYER` | Hovering an insight row or a player |
| 131603 | CH-13620 | `ASK_HIDE_CHATS` | Ask: Hide chats |
| 131604 | CH-13621 | `ASK_THE_PHONE_DRAWER_IS_DRAGGED` | Ask: The phone drawer is dragged |
| 131605 | CH-13640 | `PRACTICE_RUN_A_BLOCK_ENDS_WHILE_THE` | Practice: Run, a block ends while the page is open (MO-8) |

From the shell (P001): 11601 CH-1601, 11602 CH-1602, 11603 CH-1603,
11604 CH-1604, 11605 CH-1605, 11606 CH-1606, 11607 CH-1607, 11608 CH-1608,
11609 CH-1609, 11610 CH-1610, 11611 CH-1611, 11612 CH-1612, 11613 CH-1613,
11614 CH-1614, 11615 CH-1615, 11616 CH-1616, 11617 CH-1617, 11618 CH-1618,
11619 CH-1619, 11620 CH-1620, 11621 CH-1621, 11622 CH-1622.

## 17 — Haptic

Status: DEFINED

On the v2 grammar (D-70): selection for choosing a player or an insight
(CH-13701), the light press on Assign as focus with success or error from
`useAction` (CH-13702), and the warning before Dismiss (CH-13703).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 131702 | CH-13702 | `ASSIGN_AS_FOCUS_IS_TAPPED` | Assign as focus is tapped |
| 131703 | CH-13703 | `DISMISS_IS_TAPPED` | Dismiss is tapped |
| 131704 | CH-13704 | `ACCEPT_OR_DECLINE_IS_TAPPED` | Accept or Decline is tapped |
| 131705 | CH-13721 | `ASK_AN_OPENER_PILL_OR_SHORTCUT_CARD` | Ask: An opener pill or shortcut card is tapped |
| 131706 | CH-13752 | `ASK_A_FOLLOW_UP_IS_TAPPED` | Ask: A follow-up is tapped |
| 131707 | CH-13780 | `DEEP_DIVE_A_READ_IN_THE_LIST` | Deep dive: a read in the list, or a round or a plan under it, is tapped |
| 131708 | CH-13705 | `RECHECK_TAPPED` | Re-check tapped |
| 131709 | CH-13760 | `PLAYER_FILE_SAVING_A_COACHS_PLAN_FAILS` | Player File: saving a coach's plan fails |
| 131710 | CH-13761 | `PLAYER_FILE_ONE_PART_OF_THE_FILE` | Player File: one part of the file didn't load |
| 131760 | CH-13733 | `PLAYER_A_COURSE_IS_PICKED_IN_THEIR` | Player: a course is picked in their Course plan (chs-21) |

From the shell (P001): 11701 CH-1701, 11702 CH-1702, 11703 CH-1703,
11704 CH-1704, 11705 CH-1705, 11706 CH-1706, 11707 CH-1707, 11708 CH-1708,
11709 CH-1709.

## 18 — Accessibility

Status: DEFINED

The page is labelled by its title and each section is a labelled region
(CH-13801); a gauge's numbers are in its legend and its track is hidden
(CH-13802); an insight or player row is one button named in words, and a player
button is a toggle (CH-13803); Why we think this is a disclosure naming what it
controls (CH-13804); the focus is a polite live region (CH-13805); priority is a
word, never colour alone (CH-13806). Failed-read and crash notices are alerts
and toasts are announced by the shell. Axe over the ten preview states the a11y
script walks, at 1280 and 390, was run and clean (131807, reserved: it is not a
unit test); the six coach and player states it does not walk are listed in
`VERIFY.md`. A full keyboard walk and VoiceOver were not done.

CH-1804, 11805 CH-1805, 11806 CH-1806, 11807 CH-1807, 11808 CH-1808, 11809
CH-1809, 11810 CH-1810, 11811 CH-1811, 11812 CH-1812, 11813 CH-1813, 11814
CH-1814, 11815 CH-1815, 11816 CH-1820, 11817 CH-1821, 11818 CH-1822, 11819
CH-1830, 11820 CH-1831, 11821 CH-1832, 11822 CH-1840, 11823 CH-1841, 11824
CH-1842, 11825 CH-1816.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 131801 | CH-13801 | `A_SCREEN_READER_MOVES_THROUGH_THE_PAGE` | A screen reader moves through the page |
| 131802 | CH-13802 | `A_GAUGE` | A gauge |
| 131807 | — | `NO_AXE_VIOLATIONS_IN_THE_AXE_PREVIEW_STATES` | No axe violations in the ten preview states clubhouse:a11y walks for CoachHelm (the coach's default, assigned, empty, failed, off and loading; the player's default, empty, norounds and failed), at 1280px and 390px: 20 runs, clean on 2026-09-30 as reported by the lead in PROGRESS.md. Checked by npm run clubhouse:a11y (CH_A11Y_PAGES in scripts/clubhouse/a11y.mjs), not by a unit test. Not walked: the coach's noroster, pulsefailed, quiet, failwrites, failundo and duplicate states and the player's working, off and loading states. |
| 131808 | CH-13807 | `THE_PLAYERS_PROPOSED_FOCUS_AREAS` | The player's proposed focus areas |
| 131809 | CH-13820 | `ASK_THE_CHAT_PAGE` | Ask: The chat page |
| 131810 | CH-13821 | `ASK_A_PLAYER_IS_MENTIONED` | Ask: A player is mentioned |
| 131811 | CH-13822 | `ASK_THE_PHONE_CHATS_BUTTON` | Ask: The phone Chats button |
| 131812 | CH-13823 | `ASK_THE_OPEN_CHAT_IN_THE_LIST` | Ask: The open chat in the list |
| 131813 | CH-13850 | `ASK_COACHHELM_IS_WORKING_ON_AN_ANSWER` | Ask: CoachHelm is working on an answer |
| 131814 | CH-13851 | `ASK_THE_EVIDENCE_CONTROL` | Ask: The evidence control |
| 131815 | CH-13852 | `ASK_EVIDENCE_DRAWN_AS_A_CHART` | Ask: Evidence drawn as a chart |
| 131816 | CH-13860 | `PROFILE_A_SCREEN_READER_MOVES_THROUGH_THE` | Standing: a screen reader moves through How you play |
| 131817 | CH-13880 | `STANDING_A_SCREEN_READER_MOVES_THROUGH_THE` | Standing: a screen reader moves through the page |
| 131818 | CH-13890 | `DEEP_DIVE_A_SCREEN_READER_MOVES_THROUGH` | Deep dive: a screen reader moves through the page |
| 131819 | CH-13853 | `ASK_A_VALIDATED_VISUAL` | Ask: A validated visual (strokes gained anatomy) |
| 131820 | CH-13861 | `READ_THE_LINKS_READ_IS_NO_LONGER` | Read: the link's read is no longer open |
| 131821 | CH-13866 | `READ_THE_READ_DIDNT_LOAD` | Read: the read didn't load |
| 131822 | CH-13895 | `PRACTICE_A_BLOCKS_SHEET_ON_A_PHONE` | Practice: a block's sheet on a phone, or Swap |
| 131823 | CH-13896 | `PRACTICE_THE_TIME_RIBBON_CHANGES` | Practice: the time ribbon changes |

From the shell (P001): 11801 CH-1801, 11802 CH-1802, 11803 CH-1803,
11804 CH-1804, 11805 CH-1805, 11806 CH-1806, 11807 CH-1807, 11808 CH-1808,
11809 CH-1809, 11810 CH-1810, 11811 CH-1811, 11812 CH-1812, 11813 CH-1813,
11814 CH-1814, 11815 CH-1815, 11816 CH-1820, 11817 CH-1821, 11818 CH-1822,
11819 CH-1830, 11820 CH-1831, 11821 CH-1832, 11824 CH-1842, 11825 CH-1816,
11826 CH-1817, 11827 CH-1823, 11828 CH-1824.

## 19 — Responsive layout

Status: DEFINED

The phone build at 820px and below (131901); the phone spec is
`docs/clubhouse/phone/coachhelm.md` (approved). CoachHelm is a phone tab for
both roles. The pill row and the sheet-free layout are CSS and are not tested.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 131901 | — | `PHONE_LAYOUT` | At 820px and below CoachHelm is the phone build, never a shrunken desktop: the page takes its phone frame, the shell's top bar reads CoachHelm, and the views are a row of chips that scrolls sideways. The pages' writes and states are the desktop's. |

From the shell (P001): 11901 PHONE_CHROME.

## 20 — Keyboard / input

Status: N/A — CoachHelm has no keyboard handling of its own: every control is a

native button or link in the tab order, the player buttons are toggles and Why
we think this is a disclosure button. There are no shortcuts. A keyboard walk of
the page was not done (`VERIFY.md`).

## 21 — Performance

Status: DEFINED

The loaders read in a few rounds and never per row (132101): a coach's gate,
roster, then the pulse, the visible insights and each player's top insight
together, then the drills and the focus areas together; a player's gate, feed,
then the drills. The coach's board asks for one top insight per player and not
their whole feed. Web vitals are the shell's.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 132101 | — | `LOADER_READS_IN_ROUNDS` | The loaders read on the server before first paint, in a few rounds and never per row. A coach: the gate; the roster, then the players' names; then the program pulse, the visible insights (paginated) and each player's top insight (one per player, so only it counts as shown in the effectiveness ledger) together; then the drills and the focus areas made from those insights together. A player: the gate, the feed (up to 30), then the drills; the dismissal and visible reads and the rounds count are read only when the feed comes back empty. A drill or focus-area read that fails is logged and the board draws without it. |

From the shell (P001): 12101 CH-1954.

## 22 — Analytics

Status: DEFINED

The shell records rage, dead and slow clicks for every page. CoachHelm adds no
events of its own.

From the shell (P001): 12201 CH-1951, 12202 CH-1952, 12203 CH-1953.

## 23 — Logging / observability

Status: DEFINED

Failed reads are logged by name under the `coachhelm` feature, failed writes are
reported under the `coachhelm` surface with their action, intents leave a
breadcrumb and a crash reports under its own section (132301). Only some of the
read logs are asserted in a test (the contract says which).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 132301 | — | `FAILURES_REPORTED` | A read that fails in a loader is logged through chLogServer('coachhelm', {read}, …) under the coachhelm feature (gate, feed, visible, dismissed, rounds, drills, assigned, roster, players, heads) and named on the page; a write that fails is reported through chReport under the coachhelm surface with its action (coachhelm.assign, coachhelm.dismiss, coachhelm.undo), at low severity when the server refused it, after a chTrail breadcrumb for the intent; a section that crashes reports under its own surface (coachhelm.focus, coachhelm.side, coachhelm.pulse, coachhelm.players). |

From the shell (P001): 12301 FAILURES_REPORTED.

## 24 — CI / automated test

Status: DEFINED

`src/clubhouse/__tests__/coachhelm.test.tsx` names in a test title every catalog
code of kinds 0 to 5 on this page that is not marked preview (CH-13001 to
CH-13901), which `clubhouse:check` enforces for the catalog. It does not name
the hand contracts above by Bridge ID; `coachhelm-contracts.test.tsx` and
`coachhelm-actions-contracts.test.ts` name the ones listed at the top of this
file.

From the shell (P001): 12401 TESTS_NAME_CONTRACTS.

## 25 — Helm Bridge action

Status: DEFINED

What the Bridge does with this page (owner decision D4, plan §6): it opens the
page as a dossier, reads the signals the page sends, and builds the page's
context pack for Claude Duet. The rows below are the Bridge's, not the page's,
so they never count as the page's own contract (B11 drift list 8).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 132501 | — | `OPEN_IN_BRIDGE` | The Bridge opens P013 CoachHelm as a dossier (B02): its contract, states, controls, actions and docs, read from the graph this deploy shipped with. |
| 132502 | — | `SIGNAL_THE_BRIDGE_READS` | P013 CoachHelm's signals (views, actions, outcomes, failures) reach the Bridge through POST /api/ch/signal and are read against the graph (plan §4). |
| 132503 | — | `CONTEXT_PACK` | The Duet desk (B13) builds P013 CoachHelm's context pack: the contract, the code, what to read, how to reproduce and what done means (plan §9.1). |
