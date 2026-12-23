# P017 — Practice: page contract

Every behaviour Practice promises, by the 25 V2 categories (D-69). Practice has
no catalog file of its own: its rows are the "Practice:" rows of
`docs/clubhouse/catalog/coachhelm.md`, numbered CH-13080 and up, so their Bridge
IDs belong to P013 and are named below rather than minted again (CH codes and
Bridge IDs are permanent). P017's own Bridge IDs (namespace 17) are the
design's CH-17xxx error and log codes the server actions already write,
registered in `docs/clubhouse/catalog/practice.md` (plan D12); PAGE.md maps
them to the catalog rows. `clubhouse:check` holds this file to the registry.

Status: partial. A category marked N/A below means no Practice row is minted
in it yet, not that Practice has no such behaviour; the loading, offline and
permission categories are defined through the shell.

## 01 — Default / core UI

Status: N/A — no Practice row is minted in this category yet; see PAGE.md,

"Rows the catalog does not have yet", for behaviour that has tests and no code

## 02 — Initial loading / skeleton

Status: DEFINED

Loading uses the shell's skeleton and `useBusy` contracts; Practice has
`PracticeLoading` and `PracticeSkeletons` but no catalog row of its own. Each
route's loading file draws its page's shape, the plan builder and the print
studio included (since 2026-12-03; they were eight plain rows): the builder's
green head, Drills, the board of blocks and the Inspector on a desktop, its
steps and blocks on a phone; the studio's head, options and first sheet.

From the shell (P001): 10201 CH-1401, 10202 CH-1402.

## 03 — Background loading / refresh

Status: N/A — no Practice row is minted in this category yet; see PAGE.md,

"Rows the catalog does not have yet", for behaviour that has tests and no code

## 04 — Empty

Status: DEFINED

Practice's empty states are catalogued under P013 (their rows are the
"Practice:" rows of `catalog/coachhelm.md`), so the IDs are named here, not
minted here:

- 130436 (CH-13395): New plan, and someone with no team
- 130437 (CH-13396): a coach's first plan, or no practice this week
- 130438 (CH-13397): a player with nothing published

## 05 — Validation

Status: DEFINED

- 130502 (CH-13180): a drill runs past its turn (a warning, never a block)
- 130503 (CH-13181): an all-day practice in New plan (the design's validation
  codes that have no row are in PAGE.md)

Rules from `RULES.md` (1 Dec 2026), enforced by `validatePlan`:

- R7, groups always cover stations. With a Stations block in the plan, each of these holds the publish as an error: no groups at
  all (CH-17104), a group with no players (CH-17104), a plan player in no group (CH-17105, an error here, a warning in a plan with
  no Stations block), and a group left out of a Stations block's rotation (CH-17103). This replaces the narrower "no groups in
  the block" check.
- CH-17116 is "Add a block to publish" (an empty plan) and stays an error. Time past the end is CH-17106 and was already a warning.
- R9, Publish needs a clean save: it waits for a pending save, refuses while the last save failed, is offline or stale, and one
  press starts one 5 second hold (a second press is ignored).
- R11, the confirm counts the players told ("Publish to 9 players"). Coaches are not notified, so they are not counted.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 170501 | CH-17101 | `A_GROUP_IS_AT_TWO_STATIONS_IN` | A group is at two stations in one turn |
| 170502 | CH-17102 | `A_COACH_IS_IN_TWO_PLACES_AT` | A coach is in two places at once |
| 170503 | CH-17103 | `A_BLOCK_HAS_MORE_GROUPS_THAN_STATIONS` | A block has more groups than stations |
| 170504 | CH-17104 | `A_BLOCK_USES_A_GROUP_WITH_NO` | A block uses a group with no players |
| 170505 | CH-17109 | `A_PLAN_IS_OVER_ITS_LIMITS` | A plan is over its limits |
| 170506 | CH-17110 | `AN_ALL_DAY_PRACTICE_GETS_A_PLAN` | An all-day practice gets a plan |
| 170507 | CH-17112 | `A_DRILLS_FIELDS_ARE_NOT_VALID` | A drill's fields are not valid |
| 170508 | CH-17113 | `A_SAVED_GROUPS_NAME_OR_SIZE_IS` | A saved group's name or size is not valid |
| 170509 | CH-17114 | `A_COURSE_BLOCK_HAS_NO_HOLES` | A Course block has no holes |
| 170510 | CH-17115 | `PUBLISHING_IS_HELD_BY_PROBLEMS_IN_THE` | Publishing is held by problems in the plan |
| 170511 | CH-17116 | `AN_EMPTY_PLAN_IS_PUBLISHED` | An empty plan is published |
| 170512 | CH-17117 | `A_CANCELLED_PRACTICES_PLAN_IS_PUBLISHED` | A cancelled practice's plan is published |
| 170513 | CH-17118 | `A_PLAYER_AT_THE_PRACTICE_IS_IN` | A player at the practice is in no pairing of a Course block |
| 170514 | CH-17119 | `A_PLAN_CANT_TURN_OVER_TO_ITS` | A plan can't turn over to its other layout |
| 170515 | CH-17120 | `A_PLAYER_IS_IN_TWO_OF_A` | A player is in two of a plan's groups |
| 170516 | CH-17121 | `A_ROTATION_HAS_FEWER_TURNS_THAN_STATIONS` | A rotation has fewer turns than stations |
| 170517 | CH-17122 | `A_PLAYERS_SCORES_OR_OWN_WORK_DONT` | A player's scores or own work don't load on their plan |
| 170518 | CH-17123 | `THE_COACH_PUBLISHES_A_CHANGE_WHILE_A` | The coach publishes a change while a player has the plan open during practice |

## 06 — Server / system error

Status: DEFINED

Named from P013's block:

- 130645 (CH-13080): three saves in a row failed
- 130646 (CH-13081): publish went through, or a refusal reopens the confirm
- 130647 (CH-13082): Delete draft refused
- 130648 (CH-13083): a new drill saved
- 130649 (CH-13084): offline while editing
- 130691 (CH-13286): one part of a page does not load
- 130607 (CH-13204): a section crashes while drawing (Practice's boundaries
  are `practice.*`)

Scheduled publish (RULES F6, 2 Dec 2026; migration `20261201100000`, held):

- The publish confirm has a small "Publish at…" beside Publish: Night before or Practice day, and a time, in the team's zone
  (`golf_team_settings.timezone`). It opens on 8:00 PM the night before, or on the time already set. It is held whenever Publish
  is held (R9), and hidden until the plan row carries `publish_at` (the migration is applied).
- `schedulePracticePublish` / `cancelScheduledPublish` (`practice-schedule.ts`) read the day and time in the team's zone and call
  `golf_practice_plan_set_publish_at`, which only the team's coaches may run. It refuses a time not in the future, or at or after the
  practice's start ("Pick a time before practice starts."), a cancelled or all-day practice, and a published plan with no edits. Setting
  a time does not change the plan's version. A refusal is CH-17020, in the option's own words; a cancel that fails says the publish
  still goes.
- While a time is set the plan bar says "Publishes Tue 8:00 PM" with Cancel.
- At that minute `/api/cron/practice-scheduled-publish` publishes the saved draft through the coach's own publish
  (`runPracticePublish`, `src/lib/golf/practice-publish-core.ts`): the same `validatePlan`, the same notices to the same players.
  The version records the coach who set the time as its publisher (R19).
- If it can't publish (a problem in the plan, a cancelled practice, a coach who left the team, or 30 minutes of failures with no
  reason), the schedule is cleared and the coach who set it is told once by push and bell: "Wednesday's plan didn't publish", with
  the reason. A plan saved after the cron read it waits for the next minute.
- Any publish clears the schedule: publishing by hand first, Run's shift, Discard edits and the scheduled publish itself.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 170601 | CH-17001 | `A_PLAN_SAVE_FAILS` | A plan save fails |
| 170602 | CH-17002 | `PUBLISHING_A_PLAN_FAILS` | Publishing a plan fails |
| 170603 | CH-17003 | `REPUBLISHING_A_PLAN_FAILS` | Republishing a plan fails |
| 170604 | CH-17004 | `TAKING_A_PLAN_DOWN_FAILS` | Taking a plan down fails |
| 170605 | CH-17006 | `SAVING_OR_COPYING_A_DRILL_FAILS` | Saving or copying a drill fails |
| 170606 | CH-17008 | `DELETING_A_PLAN_FAILS` | Deleting a plan fails |
| 170607 | CH-17009 | `CREATING_A_MAKE_UP_FAILS` | Creating a make-up fails |
| 170608 | CH-17014 | `THE_PLAN_CARD_DOES_NOT_POST_TO` | The plan card does not post to team chat after a publish |
| 170609 | CH-17201 | `A_PLAN_CANNOT_BE_READ` | A plan cannot be read |
| 170610 | CH-17020 | `SETTING_CHANGING_OR_CANCELLING_A_SCHEDULED_PUBLISH` | Setting, changing or cancelling a scheduled publish fails (RULES F6) |
| 170611 | CH-17206 | `A_SCHEDULED_PUBLISH_DIDNT_GO_OUT` | A scheduled publish didn't go out (RULES F6) |
| 170612 | CH-17010 | `MARKING_OWN_WORK_OR_A_MAKE_UP` | Marking own work or a make-up done fails |
| 170613 | CH-17215 | `A_PLAYERS_MAKE_UPS_DONT_LOAD_ON` | A player's make-ups don't load on Practice home (the read failed; missing Practice tables are not this) |
| 170614 | CH-17216 | `A_PLANS_MAKE_UPS_DONT_LOAD_ON` | A plan's make-ups don't load on the coach's plan page (the read failed; missing Practice tables are not this) |
| 170615 | CH-17021 | `MOVING_A_PRACTICES_START_FROM_RUN_FAILS` | Moving a practice's start from Run fails (PRAC-2) |

## 07 — Network / offline

Status: DEFINED

Offline and slow saves are the shell's; the builder's own offline line is the
row named under 06.

A score saved in Run with no signal (PRAC-5, owner pick A, 3 Dec 2026) is kept on this phone (`lib/kept-scores.ts`, local
storage keyed by user and plan) and sent when the signal returns: on the next open of the plan, on `online` and when the page
is back in view (`useKeptScoreSender`). Its chip carries a champagne dot (", kept on this phone" to a reader) and Run says
"N scores kept on this phone. They send when you have signal." A score the server refuses once sent is shown in words
on its row and stays on the phone, unsent, for a week or until it is entered again. Each goes with its writer (`writerId`): the
server saves it only while the person who entered it is signed in, and otherwise it waits here for them. Kept scores are cleared when they send and on sign-out (`clearAllKeptScores` in `sign-out.ts`).

From the shell (P001): 10701 CH-1901, 10702 CH-1902, 10703 CH-1903,
10704 CH-1905, 10705 CH-1909, 10706 CH-1910, 10707 CH-1912, 10708 CH-1913,
10709 CH-1915, 10710 CH-1914, 10790 CH-1990, 10791 CH-1991.

## 08 — Permission / authorization

Status: DEFINED

A player on a coach address is redirected (PAGE.md, Addresses); no catalog row
names it yet.

Scored drills (RULES.md F5, 1 Dec 2026, kept simple by the owner; held migration `20261201140000`):

- A team drill may carry a score format: makes out of N (1 to 100) or points, with an optional best note. The drill page's
  Scoring sets it ("Score this drill" / Change) and lists the team's recent results, newest first. Library drills stay unscored.
- A coach enters any active player's score in Run, for the block under way (team drill or station drill). A player enters
  only their own, on their plan's "Your practice", while the plan is live and the practice is not cancelled. Entering again
  replaces the score; a player never replaces one their coach entered ("Your coach already entered this score."). Only a coach
  clears one. A score starts blank, never at 0, and Save waits until one is entered: nothing entered never saves as a zero
  (a 0 typed or stepped to is a real score). Run's player chips say first names, with a last initial where two first names
  are the same ("Jake M.", "Jake T."; the full name if those match too, `chipNames`).
- A player reads only their own results ("Only you and your coaches see your scores.", their last five per drill). There is no
  leaderboard, no trend and no team median. The database holds this (`golf_practice_drill_results` RLS, pgTAP
  `golf_practice_drill_results.sql`), not only the app.
- Results are practice only: they never feed round stats, strokes gained or anything recruiting-facing.
- Refusals use the existing codes: a value out of range or a refused entry is CH-17112, a failed save CH-17006. With the
  migration not applied, scoring reads answer nothing and every page draws without it.

Rules F3 and F4 (`RULES.md`, 1 Dec 2026), own-work completion and make-ups
(`practice-makeups.ts`, migration `20261201100500`):

- A player marks only their own Own work lines, only in the plan's live
  version, only while its practice stands (not cancelled, not taken down).
  `golf_practice_line_done_set` is the only write; the table
  `golf_practice_plan_line_done` has no INSERT, UPDATE or DELETE grant. A coach
  cannot mark a player's work.
- Coaches of the team read every mark; a player reads only their own. Nobody
  reads another player's lines or marks.
- A make-up is made by a coach of the source plan's team, from its live
  version, for one player on that plan, due from today to 60 days out in the
  team's zone. Its body names that player only (`buildMakeupBody`): their
  team blocks, their group's stations, a Course block they were in, and their
  own Own work line. It is published at once and that player alone is told,
  through the publish fan-out, linking to their Practice.
- A player reads their make-ups through `golf_practice_my_makeups` and its
  blocks through `golf_practice_plan_player_view` (PR #2710), never the
  versions table. They, or a coach, mark it done
  (`golf_practice_makeup_complete`).
- Every action refuses with nobody signed in, before any read.

From the shell (P001): 10801 CLUBHOUSE_GATE, 10802 ROLE_SCOPED_NAV,
10803 TEAM_SWITCH_IS_A_HEAD_COACHS, 10804 CH-1911.

## 09 — Success

Status: N/A — no Practice row is minted in this category yet; see PAGE.md,

"Rows the catalog does not have yet", for behaviour that has tests and no code

## 10 — Warning

Status: DEFINED

The plan's two warnings, from `validatePlan` (`src/lib/coachhelm/v3/practice-plan/model.ts`): they show on the plan and never hold a publish.

R10 (1 Dec 2026): CH-17106 is also given per block, naming each block that ends past the practice ("Rotation runs past 5:00."), and
the builder marks those rows "Past 5:00". Review offers "Extend the practice to 5:10" (the plan's end rounded up to 5 minutes),
which moves the event's end through the calendar's own `updateGolfEvent`; a new end past midnight is left to the calendar.

R15 (1 Dec 2026), the practice shortened after publish: when the event now ends before the live version does, and earlier than the
end the version was published against (`body.eventEnd`; a version without one counts as shortened), the coach's plan page says
"This plan now runs N past the practice". Trim the last blocks shortens the draft from the last block back (5-minute steps, never
under 5 minutes, a Stations block by its turn, never removing a block); Extend to X moves the event's end through `updateGolfEvent`.
Neither republishes. `shortenedOverrun` and `trimToFit` in `src/lib/coachhelm/v3/practice-plan/lifecycle.ts`.

R18 (1 Dec 2026), roster changes: the coach's page names active players who are not in the plan, and plan players in no group while
the plan has Stations ("2 players aren't in this plan"). Add puts them in the draft, each in the group with the fewest players (the
earlier group on a tie), newcomers ordered by last name, first name, id; the coach then republishes (`rosterGaps`, `addToPlan`).

Running late (PRAC-2): when a move would end the plan past the practice's end, the sheet says so in amber ("Ends 5:20, 10 min
past the practice. Extend the practice in Calendar if you need to.") and the move still goes. Practice Insights (PRAC-3): a week over the team's weekly limit says by how much
in amber ("3 h 10 over the week, with Saturday still planned"), and a finished week short of its days off says so.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 171001 | CH-17105 | `A_PLAYER_IS_IN_NO_GROUP` | A player is in no group |
| 171002 | CH-17106 | `THE_PLAN_RUNS_PAST_THE_END_OF` | The plan runs past the end of practice |

## 11 — Destructive

Status: DEFINED

- 131101 (CH-13580): another coach saved first (stale save)
- 131102 (CH-13581): a block deleted, with Undo
- 131103 (CH-13582): Split evenly replacing groups
- 131104 (CH-13583): a group removed, with Undo and no confirm (owner, 2 Dec 2026)

Rules from `RULES.md` (1 Dec 2026):

- R16, a published plan is taken down before it is deleted. `deletePracticePlan` refuses a published plan ("This plan is
  published. Take it down first, then delete it."), deletes only a draft, and fails when no row was removed.
  A draft with drill scores (one taken down after practice) is refused too, because the scores would go with it. Take down tells
  players when "Tell players" is on (`takeDownPracticePlan` with `notify`).
- R13, Discard edits: on a published plan with edits, the plan bar offers Discard edits. `discardPracticePlanEdits` saves the
  live version's body (with its Own work lines) and title over the draft, then republishes it with no changes and
  `p_notified = false`, which is what clears "Edits not published". Nobody is told.

Archive a team drill is undone by Restore (no catalog row yet): an archived drill is listed under Archived on
Drills, marked on its page, and keeps its name in every plan that names it (RULES R8, 1 Dec 2026).

## 12 — State preservation

Status: N/A — no Practice row is minted in this category yet; see PAGE.md,

"Rows the catalog does not have yet", for behaviour that has tests and no code

Behaviour without its own row yet (1 Dec 2026): the block sheet (CH-13895) holds a draft, and Cancel leaves the
plan as it was; New plan (CH-13395) makes the practice and its plan together or nothing (`createPracticePlan`, RULES
R2), so a failed Create leaves no empty practice. Proposed rows for the catalog: "Block sheet Cancel keeps the plan",
"New plan made nothing" (no codes minted here).

## 13 — Optimistic UI

Status: DEFINED

- 170612 (CH-17010): a player's Own work check (`OwnWorkCheck`) ticks at
  once; if the save fails, it goes back and says so. Mark done on a make-up
  says so the same way.

Rules F3 and F4, what each side sees:

- Player plan page: "Your own work", each own-work line with a check and
  "1 of 2 done".
- Coach plan page, beside Seen by on a published plan: "Own work 6 of 8 done"
  (players with own work; done is every live line done), which opens who isn't
  done, each Not done or Overdue. Overdue begins at the end of the practice
  day in the team's zone (`golf_team_settings.timezone`), the next local
  midnight, so a day the clocks change is 23 or 25 hours long. A player may
  still mark it after.
- Coach plan page: "Make-up", or "Make-ups 1 of 3 done", opens the make-ups
  made from this plan (Done, Not done, Overdue) and a player and due date to
  send a new one. Nobody is picked to begin with, and Send stays off until
  someone is. Players marked absent from this practice come first, as "Name ·
  absent". A player who already has one from this plan can't be sent a second
  from the sheet, which says so. When the make-ups' read fails, the button
  reads "Make-ups" and the sheet says they didn't load, with Try again
  (CH-17216); a new one can still be sent. It never reads as none.
- Player Practice home: a card per make-up, "Make-up · due Fri", with its
  blocks and Mark done; a done one stays until its due day passes. A make-up
  has no page of its own. When the read fails, "Make-ups" says they
  didn't load, with Try again (CH-17215), never no section as if there were
  none. Missing Practice tables still draw no section.

## 14 — Retry / recovery

Status: N/A — no Practice row is minted in this category yet; see PAGE.md,

"Rows the catalog does not have yet", for behaviour that has tests and no code

## 15 — Data freshness / sync

Status: DEFINED

Another coach saved the plan first: the save is refused as stale and the builder offers Load latest (the screen row is P013's CH-13580, same copy).

Rules from `RULES.md` and the audit of 1 Dec 2026:

- R13, after a publish, edits are a draft on top of the live version. Players, Run and Print read the live version
  (`golf_practice_plan_versions`, `is_live`); the coach's plan page and the builder read the draft. Run's Move the rest is held
  while the plan has unpublished edits ("Publish or discard your edits to move the rest of practice."), because a move saves and
  republishes the draft.
- R12 (1 Dec 2026), drills are frozen at publish: `golf_practice_plan_publish` writes each drill's card (name, goal, setup, scoring,
  levels, diagram) into the version body under `drills`, keyed `src:id`. Players, Print and Run read that card; a version without
  `drills` falls back to the bank as it is now (Print and the coach only). The coach's page and the builder say "Drill updated since
  publish" when the bank's card changed (`drillFace`) or was archived since; a drill the read could not see claims nothing.
- Run's phases (1 Dec 2026): "Starts in N" from 2 hours before the start, the live block with the minutes left, and "Practice is
  over" for 2 hours after the end, all from epochs (`runPhase`), so a practice across midnight is one practice. Times are in the
  team's zone.
- Running late (PRAC-2, owner pick A, 3 Dec 2026): while practice is live Run offers Move the rest (`shiftOffered` is `rest`);
  before the start it says "Starts 2:00" and offers Move the start (`start`). Both open one sheet (`RunningLate.tsx`): a step
  (5 min earlier, 5, 10 or 15 min later), the times that move before and after (`latePreview`), the new end, an amber note when
  the rest would run past the practice's end, and Tell players (off by default). Move the rest grows or shrinks the block that
  was under way when the button was pressed (a Stations block by its turn, 5 to 60 minutes) and saves then publishes the draft
  (`notify` now or none). Move the start writes the calendar event's start and end through `movePracticeStart`
  (`practice-schedule.ts`, wrapped by `withAdminObserved`): only before the start, only by 5 to 15 minutes, refused as stale when
  the start changed since Run read it, and it tells players only when Tell players is on (CH-17021). The plan is untouched.
- Run keeps the screen awake while practice is live (PRAC-4: `lib/use-wake-lock.ts`, released when the phase ends or the page
  hides, taken again when it returns), and says "Screen stays on during practice". A browser without the Wake Lock API says
  nothing.
- Practice home on the day (PRAC-1): inside Run's window Up next becomes On now (`OnNowCard.tsx`), drawn from the live version
  the loader reads (`readLiveBody`, R13) once `now` is within 2 hours of the start. Before the start it counts down; during
  practice it shows the block, the minutes left, a bar, each group's stop and the Then line, with one key, Open Run, to the plan
  page at `#run`; after the plan it is Up next again. It ticks every 30 seconds and when the page is back in view, and never
  refetches.
- Up next's keys (PRAC-7): the lead is the step the plan waits for (`up-next.ts`): Review and publish (a draft), Publish edits
  (edits not published), Build plan (no plan), Open plan (published). Review and publish and Publish edits go to the builder's
  Review (`?step=review`); Home never publishes. The lead is filled on the phone and the desk (owner, 3 Dec 2026), so a desk has
  two filled keys, New plan and the lead.
- Plan rows (PRAC-8): a coach row has one quiet line, `data-ch="row-follow"`: "Seen by N of M" on a coming published plan, and
  own work done and open make-ups on the newest 20 past plans (`practice-home-follow.ts`, four batched reads for the team). A
  count whose read failed is left off, never shown as zero, and Home never fails for it. Champagne marks what still needs
  someone. A player's rows never carry it (R20). The scored count is not on the row yet.
- The player's Practice tab works out Now and Next on the phone every 30 seconds and when the page is back in view (`useNow`
  with `onVisible`, `stopsAt`), as their plan page does; the loader's flags stand until the first tick. During practice the card
  leads with the stop on now (PRAC-6, `NowStop`): Now, until when and the minutes left, the drill (else the place) large, a
  quiet bar, then the next stops. The player's own work for that plan sits on the card (`OwnWorkCheck`, F3).
- Practice Insights' Hours tab (PRAC-3) reads each week against the team's own limits, Calendar's `limitsFor` on the saved
  Practice hours settings (`data/hours-settings.ts`), never a flat 20 hours: "of 8 h" or "No weekly limit", the rule in words,
  days off so far, and an amber line when a week is over. A team with no saved settings is read against NCAA Division I in
  season and told so, with a link to Calendar › Practice hours; a settings read that failed says so the same way.
- Print says which plan it prints (`printSource`): the published plan (what players have), a draft, or the coach's edits, marked Draft.
- R14, a stale save names the coach who saved first when the server can read it (`golf_practice_plans.updated_by`), and keeps
  this coach's changes in the tab. After Load latest the builder offers "Re-apply my changes" or "Discard them".
- R19, the plan's state line says who published the live version: "Published by Coach Lin, Tue, Dec 1, 4:12 PM", from
  `golf_practice_plan_versions.published_by` (an existing column; no migration).
- Edits in the builder are kept in the tab (session storage) on every change, with the version they were made on, and the
  pending save starts at once on `pagehide` or a hidden page. A copy made on an older version is never put over a newer plan.
- The builder drops players who left the team on load, and every save drops them too, so a departed player can't lock the plan.
- The publish's clock is the team's zone from `golf_team_settings` (`loadTeamZone`), as the rest of Practice reads it.
- CoachHelm's reasoning for a block is coach-only (`why.note` in `coach_why`); a block's Note is what players read, and the
  Note field says so. Drafts saved before the move have it lifted out of the note on the builder's load.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 171501 | CH-17505 | `ANOTHER_COACH_SAVED_THE_PLAN_FIRST` | Another coach saved the plan first |

## 16 — Micro animation

Status: DEFINED

Run's block handoff (MO-8, 3 Dec 2026): when a block ends, Now's name and times and the Then line swap in place through
`ui/Swap` (settle, keyed on the block: the old copy fades over the quick beat, the next rises 6 px over the base beat),
and the block's row leaves Up next through `ListPresence` (to .96 over 180 ms while the rows below close up over
260 ms). A timer at the next boundary (`nextBoundary`: the start, a block's end or a group's next stop) lands it, and
W11's done line, on time instead of at the next 30 s tick. No haptic. A shift keeps the block, so its new times change
in place. The score keypad (RunScores) is never inside a swap, so typed digits never remount. On the last block the Then
line goes with the block (nothing follows it), and Up next's last row gives way to "This is the last block." at once.
Reduce Motion: both crossfade over 180 ms with nothing rising or closing up; Animations off: at once.

- 131605 (CH-13640): Run, a block ends while the page is open

Run's moved times (PRAC-9, owner pick A, 3 Dec 2026): after Move the rest, each Up next time that changed rolls its changed
digits through `ui/DigitRoll` (280 ms, the iOS curve; `RunTime.tsx`), and "Ends" takes the linen wash (`--ch-sel`) in and out
over the reveal beat (`RunEnds`). Earned change only: never on first paint or a revisit, and unchanged times stay still. Reduce
Motion: a changed time crossfades over 180 ms and there is no wash; Animations off: at once. No haptic (the publish's toast is
the feedback). The Running late sheet opens and closes as the shared Modal does. DigitRoll's named figures include these
times (`.claude/rules/clubhouse.md`, pinned by `ui/__tests__/DigitRoll.test.tsx`).

## 17 — Haptic

Status: N/A — no Practice row is minted in this category yet; see PAGE.md,

"Rows the catalog does not have yet", for behaviour that has tests and no code

Kept scores (PRAC-5): when scores kept on the phone send, the success haptic plays once for the batch, and only while the page is
in view. A score saved with signal keeps its own success haptic as before.

## 18 — Accessibility

Status: DEFINED

- 131822 (CH-13895): a block's sheet on a phone, or Swap
- 131823 (CH-13896): the time ribbon changes

## 19 — Responsive layout

Status: N/A — no Practice row is minted in this category yet; see PAGE.md,

"Rows the catalog does not have yet", for behaviour that has tests and no code

## 20 — Keyboard / input

Status: N/A — no Practice row is minted in this category yet; see PAGE.md,

"Rows the catalog does not have yet", for behaviour that has tests and no code

## 21 — Performance

Status: N/A — no Practice row is minted in this category yet; see PAGE.md,

"Rows the catalog does not have yet", for behaviour that has tests and no code

## 22 — Analytics

Status: N/A — no Practice row is minted in this category yet; see PAGE.md,

"Rows the catalog does not have yet", for behaviour that has tests and no code

## 23 — Logging / observability

Status: DEFINED

The publish fan-out (Home's plan line and the players' notifications) logs a warning as `practice.fanout` when it fails; nothing shows on screen.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 172301 | CH-17205 | `HOMES_PLAN_LINE_OR_THE_PLAYERS_NOTIFICATION` | Home's plan line or the players' notification fan-out fails |

## 24 — CI / automated test

Status: N/A — no Practice row is minted in this category yet; see PAGE.md,

"Rows the catalog does not have yet", for behaviour that has tests and no code

## 25 — Helm Bridge action

Status: DEFINED

What the Bridge does with this page (owner decision D4, plan §6): it opens the
page as a dossier, reads the signals the page sends, and builds the page's
context pack for Claude Duet. The rows below are the Bridge's, not the page's,
so they never count as the page's own contract (B11 drift list 8).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 172501 | — | `OPEN_IN_BRIDGE` | The Bridge opens P017 Practice as a dossier (B02): its contract, states, controls, actions and docs, read from the graph this deploy shipped with. |
| 172502 | — | `SIGNAL_THE_BRIDGE_READS` | P017 Practice's signals (views, actions, outcomes, failures) reach the Bridge through POST /api/ch/signal and are read against the graph (plan §4). |
| 172503 | — | `CONTEXT_PACK` | The Duet desk (B13) builds P017 Practice's context pack: the contract, the code, what to read, how to reproduce and what done means (plan §9.1). |
