# P011 — Rounds: wiring map

<!-- clubhouse:release-audit:start -->
## Current ownership audit — 2026-10-06

Root: `src/clubhouse/screens/rounds`. The AST inventory found 37 source files,
25 overlay/control sites and 0 motion nodes. Round
library/setup/tracking/review, scorecard and recovery/discard sheets.

Exact call sites, direct package imports, responsive styles and mapped tests
are in the [all-page audit](../../ALL_PAGE_AUDIT.md#p011-rounds). Shared
Modal/Menu/PhoneScreen owners and shell behavior are audited once there;
counts include wrappers rather than unique popups.
<!-- clubhouse:release-audit:end -->

## Entry points

The library, the review and round entry (setup, then the shot screen) are
routed. Until 2026-11-14 each was behind `golf_clubhouse_ui` for the player;
since Fairway's retirement that day (#2527) every page below is Clubhouse only,
chosen by the dashboard role (`getGolfDashboardRole`). Round entry runs over the
round engine in `src/lib/golf/round-session/` (#2104), which the Fairway clients
also used until then; the dev preview is unchanged. Since this map was first
written the page also holds a coach's team rounds (2026-10-21), a course's
history (2026-10-25), the live view (P-6) and the recovery page; their blocks
follow.

```text
LIBRARY (routed)
Route:                   /golf/dashboard/rounds
Page:                    src/app/golf/(dashboard)/dashboard/rounds/page.tsx (dashboard role player -> ClubhouseRoundsRoute,
                         coach -> ClubhouseTeamRoundsRoute (TEAM ROUNDS below), else nothing; force-dynamic)
Clubhouse route adapter: src/clubhouse/routes/rounds.tsx ClubhouseRoundsRoute (session; a coach renders nothing; the
                         team only sets today's time zone)
Server loader:           src/clubhouse/data/rounds.ts loadRoundsLibrary (pure steps in data/rounds-shape.ts; each failed
                         read logs through chLogServer('rounds', …) and never throws)
Screen:                  src/clubhouse/screens/rounds/RoundsLibrary.tsx -> frame/RoundsHead.tsx, parts.tsx (UnfinishedCard, ParChart, RoundRow)
Skeleton:                src/clubhouse/screens/rounds/RoundsSkeleton.tsx (CH-11401), from rounds/loading.tsx, which draws
                         TeamRoundsSkeleton instead for a coach (useClubhouseRole; ClubhouseSwitch was deleted)
Route error:             rounds/error.tsx (the shared RouteErrorBoundary, which draws Clubhouse's RouteErrorView inside the Clubhouse shell; corrected 2026-10-17)

REVIEW (routed)
Route:                   /golf/dashboard/rounds/[id]
Page:                    src/app/golf/(dashboard)/dashboard/rounds/[id]/page.tsx (after the uuid check and the session:
                         always ClubhouseRoundReviewRoute, with ?hole= and ?from=)
Clubhouse route adapter: src/clubhouse/routes/round-review.tsx ClubhouseRoundReviewRoute (viewer: a player who is not a coach,
                         or the coach's active team; no viewer is the same "not here" page; a round in progress redirects
                         to /rounds/continue/[id]; CH-11307 is the not-here page)
Server loader:           src/clubhouse/data/round-review.ts loadRoundReview (pure steps in data/round-review-shape.ts; logs
                         through chLogServer('rounds.review', …)); the round-type options beside it
                         (data/rounds-type-options.ts readRoundTypeOptions, CH-11522)
Screen:                  src/clubhouse/screens/rounds/RoundReview.tsx (frame/RoundsHead, card/RoundCard, HoleCard, RoundMenu) and ReviewLoadFailed.tsx (CH-11206)
Recap:                   screens/rounds/use-round-recap.ts useRoundRecap: a completed round with no stored recap (`recapPending`)
                         asks generateRoundRecap once after mount, as Fairway's useDeferredRoundRecap did (111504)
Skeleton:                RoundReviewSkeleton from rounds/[id]/loading.tsx (110206; ClubhouseSwitch was deleted)
Route error:             rounds/[id]/error.tsx (the shared RouteErrorBoundary; Clubhouse's view inside the shell)

NEW ROUND (routed, player)
Route:                   /golf/dashboard/rounds/new
Page:                    src/app/golf/(dashboard)/dashboard/rounds/new/page.tsx (no player profile -> the shell's
                         PlayersOnlyRounds; dashboard role player -> ClubhouseNewRoundRoute, else nothing)
Clubhouse route adapter: src/clubhouse/routes/round-new.tsx ClubhouseNewRoundRoute({ playerId })
Round screen:            src/clubhouse/screens/rounds/entry/NewRound.tsx (useNewRoundSession over setup, then RoundRuntime)
Skeleton:                src/clubhouse/screens/rounds/setup/RoundEntrySkeleton.tsx (CH-11407) from rounds/new/loading.tsx and
                         NewRound before the device's day: the setup page itself, inert, with the tab bar hidden from the
                         first frame (2026-12-03, PMAC-03)
Preview:                 /clubhouse-preview/setup -> PreviewSetup.tsx (fake ports; ?state=loading draws the skeleton),
                         /clubhouse-preview/entry (the round-entry states)

CONTINUE (routed, player)
Route:                   /golf/dashboard/rounds/continue/[id] (the brief's "/rounds/[id]/continue"; /rounds/[id] redirects here for a
                         round still in progress, 110109)
Page:                    src/app/golf/(dashboard)/dashboard/rounds/continue/[id]/page.tsx (loads the round once, then
                         Clubhouse with the loaded round; a completed round redirects to its review; the Fairway client
                         and its round-type editor were removed on 2026-11-14)
Clubhouse route adapter: src/clubhouse/routes/round-continue.tsx ClubhouseContinueRoundRoute(props)
Round screen:            src/clubhouse/screens/rounds/entry/ContinueRound.tsx (useContinueRoundSession, then RoundRuntime)
Skeleton:                RoundEntrySkeleton (CH-11407) from rounds/continue/[id]/loading.tsx
Route error:             both routes' error.tsx are the shared RouteErrorBoundary (Clubhouse's view inside the shell)

SETUP (inside NewRound)
Screen:                  src/clubhouse/screens/rounds/setup/RoundSetup.tsx -> CoursePicker.tsx, AddCourseSheet.tsx, HoleConfig.tsx
Contract:                setup/shape.ts ChSetupPorts { listCourses, listTees, teeHoles, start } and ChSetupForm; start returns
                         ChStartResult (ok, or a failure with kind 'handled' | 'final', a code, a retry label)
Reads:                   entry/setup-reads.ts (listCoursesRead: recent, then the player's saved courses ("Your courses",
                         getPlayerSavedCourses, `saved:<row>` stand-in ids, left out when the library has the course), then
                         team, then the library, deduped; listTeesRead and teeHolesRead answer a saved course from its row;
                         afterSavedCourseStart touches it; toStartForm's `libraryOffer` has the engine offer an unlinked
                         one to the library and link the round, and its `yardage` is Fairway's rule (shape.ts yardageRule);
                         teeHolesRead; loadSetupQualifiers, 6 s cap) and toStartForm (the engine's NewRoundStartForm)
Refusals:                entry/setup-reads.ts startRefusal maps every NewRoundStartResult failure to a state

SHOT SCREEN AND THE ROUND'S OWN SHEETS (inside both routes)
Screen:                  src/clubhouse/screens/rounds/track/RoundTracking.tsx -> ShotEntry.tsx, HoleReview.tsx, parts.tsx, sheets.tsx
Round's own sheets:      track/round-sheets.tsx (ExitSheet, ScorecardSheet, RoundCompleteSheet, SubmitOverlay), driven by props
Runtime:                 entry/RoundRuntime.tsx RoundRuntime({ session, capture, routes, errorsHeld }): draws the shot screen and
                         every sheet from one normalised ChRoundSession (entry/session.ts) that both engines map into, and owns
                         the actions' useAction instances and their in-flight guards
Ports:                   entry/ports.ts useRoundPorts (the engine's showToast -> Clubhouse toasts, no-op nav and haptics) and
                         capture(run) (runs an engine handler and keeps what it throws or toasts for the action to draw once)
Recovery:                entry/RoundRuntime.tsx RecoveryHost (RecoveryDialog), InProgressConflictDialog (new round only)
Qualifier round number:  entry/QualifierRoundSheet.tsx (Continue's Submit opens it when the round is a qualifier)
Logic:                   src/hooks/golf/use-shot-tracking.ts useShotTracking(props, ports), shared with the Fairway screen
                         (FairwayShotTracking) until 2026-11-14; rules in src/lib/golf/shot-entry-rules.ts
Dev preview:             /clubhouse-preview/track -> PreviewTracking.tsx (the stand-in round screen)

TEAM ROUNDS (routed, coach; 2026-10-21, #2293)
Route:                   /golf/dashboard/rounds for a coach
Clubhouse route adapter: src/clubhouse/routes/team-rounds.tsx ClubhouseTeamRoundsRoute (no team -> NoTeam; also loads the
                         team's live lanes, loadLiveRounds)
Server loader:           src/clubhouse/data/team-rounds.ts loadTeamRounds (pure steps in team-rounds-shape.ts)
Screen:                  src/clubhouse/screens/rounds/TeamRounds.tsx, ExportRounds.tsx; skeleton TeamRoundsSkeleton.tsx
Cards and season line:    src/clubhouse/screens/rounds/TeamRoundsWidgets.tsx over src/clubhouse/data/team-rounds-insight.ts (pure, the loaded
                         rounds only); each figure and where it opens: changes/2027-01-01-around-the-coach-list.md (CTL-P011-320 to 328)

COURSE HISTORY (routed; 2026-10-25, #2368)
Route:                   /golf/dashboard/rounds/course/[key] (?player=, ?hole=, ?w=)
Clubhouse route adapter: src/clubhouse/routes/course-history.tsx ClubhouseCourseHistoryRoute (the key parsed by
                         data/course-key.ts; a bad key -> ClubhouseNotFound)
Server loader:           src/clubhouse/data/course-history.ts loadCourseHistory (course-history-shape.ts, course-page-shape.ts)
Screen:                  src/clubhouse/screens/rounds/CoursePage.tsx (CourseArc, HoleMap, HowItPlays, RecordChips, RoundsHere,
                         course-motion.tsx) and CourseLoadFailed.tsx

LIVE (routed, coach; P-6, 2026-10-25)
Route:                   /golf/dashboard/live (scope from the address, live/scope.ts)
Page:                    src/app/golf/(dashboard)/dashboard/live/page.tsx (no coach profile -> NotRebuilt, coach only)
Clubhouse route adapter: src/clubhouse/routes/live.tsx ClubhouseLiveRoute (LiveNoTeam, LiveDenied)
Server loader:           src/clubhouse/data/live-rounds.ts loadLiveRounds, loadEventScope, loadQualifierNames, loadQuietDay (reads only)
Screen:                  src/clubhouse/screens/live/LiveView.tsx, LiveViewPhone.tsx, PlayerLiveSheet.tsx, use-live-view.ts, live-widgets.tsx, QuietDayCards.tsx, RoundLine.tsx (figures: live/insights.ts)

RECOVER (routed, player)
Route:                   /golf/dashboard/rounds/recover (?from=submit)
Page:                    src/app/golf/(dashboard)/dashboard/rounds/recover/page.tsx (no player profile -> PlayersOnlyRounds;
                         dashboard role player -> ClubhouseRoundRecoverRoute)
Screen:                  src/clubhouse/screens/rounds/recover/RoundRecover.tsx
```

## Failed reads and page states (2026-10-01)

A read that failed reaches the screen as a flag, never as an empty or a zero,
and the screen draws a notice for that part with a retry.

- Library loader (`rounds.ts`): `rounds.error`, `unfinished.error`; per card
  `holesError` (the strip says nothing, CH-11214) and `submitUnchecked` (every
  hole scored but the posted rounds unread: no Submit, CH-11215); and
  `rounds.unscored`, the completed rounds with no score at all, which no row
  can draw (CH-11315).
- Library screen: `useLastGood` (key: the player) keeps the last library that
  landed in full while a refresh fails (CH-11213); `useRefresh` is every
  retry, and "Updating" shows while one runs (CH-11410); the search and the
  grouping are `useChSessionState`; the cards come from the page's data, and
  a discard is a list of ids to leave out.
- Review loader (`round-review.ts`): `holesError`, `shotsError`, `teeError`,
  `playerError`, `tourError`; a missing total is `score: null`, never 0;
  `coachView` says a coach is looking (a name that failed to load is null too).
- Back from a round (CH-11912): `RoundRow` notes the review it opens
  (`return-state.ts`, `sessionStorage`); the review's Back steps back in
  history when it was noted (RouteFrame restores the scroll on a popstate),
  and goes to `/golf/dashboard/rounds` otherwise or for a coach.
- Continue page: a failed round read, a failed holes or shots read, and a
  failed course-hole read that leaves a hole with no yardage all throw (the
  route boundary's retry). Only a round that is not there is `notFound()`.
- Setup (`RoundSetup.loadHoles`): each tee choice, and a course typed in by
  hand, bumps a sequence; an answer that is not the latest is dropped.

## End-to-end graph

```text
UI (RoundsLibrary: the trash buttons and the discard question; Try again on a notice; RoundReview: the hole picker and
    the steppers)
↓
Action (askDiscard, then confirmDiscard: each calls discard.run on a useAction and does nothing after it; Try again
        is router.refresh)
↓
Client controller: useAction (offline refusal CH-1903, slow notice CH-1902, chReport + error toast with Retry + haptic).
                   The follow-up (the card leaving, the question closing) is INSIDE discardRound, so Retry does it too.
↓
Writes: LIVE_ROUNDS_WRITES (writes.ts): discard -> deleteInProgressRound, then clearEmergencySave(roundId, playerId) when it worked
↓
Server action: src/app/golf/actions/round-partial.ts deleteInProgressRound (golf.ts until the 2026-10-08 split, #2176; checks the caller, deletes by round, player and
               in-progress status)
↓
Data: golf_rounds (its holes and shots cascade), and the device's emergency copy
↓
Contract outcomes: CONTRACT.md (Bridge IDs 11ccii, catalog CH-11xxx)
↓
Bridge: recorded, not wired (D-68)
↓
Tests: src/clubhouse/__tests__/rounds.test.tsx, round-review.test.tsx, round-setup.test.tsx, round-tracking.test.tsx,
       rounds-library-states.test.tsx, rounds-return-state.test.tsx,
       rounds-setup-race.test.tsx, rounds-continue-loader.test.tsx,
       src/lib/golf/__tests__/shot-entry-rules.test.ts
```

Round entry (Start, Save for later, Discard, Change to practice, Submit) has the
same shape over the engine:

```text
UI (RoundSetup's Start; RoundRuntime's Exit sheet, closed-qualifier sheet, Round complete and Submitting)
↓
Client controller: a useAction per action (rounds.start, rounds.saveForLater, rounds.discardRound, rounds.saveAsPractice):
                   offline refusal, slow notice, chReport, toast with Retry and the error haptic. Each holds its own in-flight
                   ref and reads the latest engine through a ref (111404), because a toast's Retry runs a closure made earlier
↓
Engine: src/lib/golf/round-session/ (#2104). New: useNewRoundSession({ playerId, ports, routes, logSource }) -> start(form),
        handleSaveForLater, handleDeleteRound, handleSaveAsPractice, the conflict handlers, recovery. Continue:
        useContinueRoundSession(props, { showToast }) -> the same handlers, requestRoundSubmission
↓
Server actions: savePartialRound, deleteInProgressRound, updateRoundType, submitGolfRoundComprehensive, the start guards
                (qualifier checks, the in-progress and duplicate-completed-round reads)
↓
Data: golf_rounds, golf_holes, golf_shots, the device's emergency copy
↓
Contract outcomes: CONTRACT.md · catalog CH-11007, CH-11010 to CH-11012, CH-11014 to CH-11016, CH-11514, CH-11518, CH-11519,
                   CH-11902, CH-11903 to CH-11910
↓
Tests: src/clubhouse/__tests__/round-entry-wiring.test.tsx (the real new-round engine), round-entry-continue.test.tsx (the real
       continue engine), round-entry-routes.test.tsx (nav, the pages' flag gate, the loading switch, useAction options, the
       setup reads and the notices), round-entry.test.tsx (the state components)
```

## Actions

Seven actions are registered in `config/clubhouse/pages/P011-rounds.json`
(`actions`): the library's two, and the five a routed round-entry control
reaches. The whole list is readable in
`docs/clubhouse/generated/CLUBHOUSE_ACTION_MAP.md`. Offline, an action is
refused before anything is sent (the shell's 10703, CH-1903; 110702, reserved,
no test). The failure toast carries Retry, which runs the whole action again
(111401); a Retry in round entry runs it against the round as it is now
(111404).

| Action | Control | Handler | Service | Data | Contracts |
| --- | --- | --- | --- | --- | --- |
| ACT-P011-DISCARD | The trash button on the round card and on each "more unfinished" row, then Discard round in the question | `askDiscard` (warning haptic first, CH-11701) -> `confirmDiscard` -> `discard.run` | `discardRound` -> `writes.discard` -> `deleteInProgressRound`, then `clearEmergencySave` | golf_rounds (holes and shots cascade), the device's emergency copy | question 111101 · done 110901 · refused 110601 · waits for the server 111301 · Retry 111401 · server gate 110804 (read, not run) |
| ACT-P011-TRY-AGAIN | Try again on a failed-read notice: the library's posted rounds and in-progress check, the review's card, shots and round | `refresh` (`useRefresh`: `router.refresh` in a transition; a second tap while it runs does nothing) | the server route, read again | (every read) | notices 110602 · 110603 · 110605 · 110606 · 110607 · recovery 111402 |
| ACT-P011-START | Start round in setup | `start.run(form)` (useAction `rounds.start`) -> `ports.start(form)` -> `latest.current.start(toStartForm(form))` | the new-round engine's `start(form)` (`use-new-round-session.ts`); its refusals come back as `startRefusal` states | golf_rounds, the player's saved courses | refused CH-11007 · Retry 111404 · blocked 110510 · offline 10703 · conflict CH-11514 · qualifier open CH-11907 · closed CH-11014 · unverified CH-11015 · duplicate CH-11016 |
| ACT-P011-SAVE-FOR-LATER | Save for later in the Exit sheet and the closed-qualifier sheet | `save.run` (useAction `rounds.saveForLater`) -> `handleSaveForLater` / `handleSubmitSaveAndExit` | `savePartialRound` | golf_rounds, golf_holes, golf_shots, the device's emergency copy | failed CH-11010 · Retry 111404 · offline CH-11948 (kept on this phone) |
| ACT-P011-DISCARD-ROUND | Discard round in the Exit sheet (asks again) and the closed-qualifier sheet | `discard.run` (useAction `rounds.discardRound`) -> `handleDeleteRound` / `handleSubmitDiscard` | `deleteInProgressRound` | golf_rounds (holes and shots cascade), the device's emergency copy | asks CH-11507 · failed CH-11006 (inline in Exit) or CH-11011 (toast, sheet closed) · Retry 111404 |
| ACT-P011-SAVE-AS-PRACTICE | Change to practice on a closed qualifier | `practice.run` (useAction `rounds.saveAsPractice`) -> `handleSaveAsPractice` | `updateRoundType` | golf_rounds (round_type, qualifier link) | failed CH-11012 (inline) · Retry 111404 |
| ACT-P011-CHANGE-ROUND-TYPE | Continue round: Exit › Change round type, then Practice / Tournament / Qualifier (which one, which round) and Save | `changeType.run` (useAction `rounds.changeType`, the engine's `offline`) in `ContinueRound`, then `router.refresh` in a transition; auto-save is held while the sheet is open and until the refreshed setup arrives, and the engine's qualifier round number is set to the new one | `updateRoundType`; options from `loadRoundTypeOptions` (`routes/round-continue.tsx`: the player's `golf_qualifier_entries`, and the slots their other non-abandoned rounds hold) | golf_rounds (round_type, qualifier_id, qualifier_round_number); golf_qualifier_entries, golf_rounds (read) | sheet 111121 · in flight 110212 · failed 110638 (CH-11020, permission and inactive-member copy) · didn't load 110639 · no qualifier 110417 · every round held 110511 · offline CH-1903 · Retry 111404 |
| ACT-P011-REVIEW-CHANGE-ROUND-TYPE | Review of a submitted round: Change round type (the owning player, or a coach of the player's team), then Practice / Tournament / Qualifier (which one, which round) and Save | `change.run` (useAction `rounds.review.changeType`) in `RoundReview`'s `ChangeRoundType`, then `router.refresh` | `updateRoundType` (a coach's save inserts the player's `golf_qualifier_entries` row first, as on Fairway); options from `loadRoundReview` -> `readRoundTypeOptions` (`data/rounds-type-options.ts`: the player's entries, for a coach the round's team's non-test qualifiers, and the slots the player's other non-abandoned rounds hold) | golf_rounds (round_type, qualifier_id, qualifier_round_number, via `reclassify_golf_round`); golf_qualifier_entries (read; insert on a coach's save); golf_qualifiers (read) | button 111122 · sheet 111121 · in flight 110212 · failed 110638 (CH-11020, coach and player copy) · didn't load 110639 · no qualifier 110417 · every round held 110511 · Retry 111404 |
| ACT-P011-SUBMIT-ROUND | Submit on Round complete, Post nine holes on the Exit sheet, and Retry on the Submitting overlay | `RoundCompleteSheet` onSubmit -> `handleRoundSubmit` (new) / `requestRoundSubmission` (continue, which asks the qualifier round number first); Post nine holes -> `handleFinishAsNine`, which sends the nine with `finishAsNine` | `submitGolfRoundComprehensive` | golf_rounds, golf_holes, golf_shots, the player stats cache | posted 110902 · failed CH-11005 · Try again 111403 · slow CH-11909 · saved on the device CH-11905 |
| ACT-P011-COACH-NOTE | Leave or edit the coach's note on a round's review (coach; 2026-10-21) | `save.run` (useAction `rounds.review.coachNote`) in `CoachNote` | `saveRoundCoachNote` (`actions/round-coach-note.ts`) | golf_round_reviews (coach_notes), golf_rounds | fails 110640 · did not load 110644 |
| ACT-P011-EXPORT-ROUNDS | Export rounds with their holes (player Rounds, coach Team rounds) | `ExportButton` in `ExportRounds` | `readRoundHolesForExport` (`actions/rounds-export.ts`), then the CSV (`export.ts`) | golf_holes, golf_rounds (event and strokes gained), both read through RLS, a CSV file on the device | reading 110280 · lands 110980 · fails 110680 |

### Controls inside round entry (not registered)

These run through ports, the engine's shared hook or the round screen's props.
They keep the contracts they had in the preview; the round screen now supplies
the ports.

| Control | Component | Handler -> what it calls | Contracts |
| --- | --- | --- | --- |
| Browse courses, a course, a tee | `CoursePicker` | `useRead` -> `ports.listCourses()`, `ports.listTees(courseId)` (setup-reads: recent, team, then the library; `listCoursesStrict`; each course's `image` is its `image_url`, else `resolveRealCourseImage`); a course's tees are asked for once on hover, focus or press of its card (`teesFor`, cleared when the picker opens), and only the latest answer of a read is kept | library CH-11510 · loading CH-11403, CH-11404 · didn't load CH-11209, CH-11208 · no tees CH-11311 · empty CH-11310 · stale read 111503 |
| Picking tees (the scorecard) | `RoundSetup` | `loadHoles` -> `ports.teeHoles(teeId)`, then `HoleConfig` edits stay in the form | loading CH-11405 · didn't load CH-11210 · edits counted 110103 · the nine 110111 |
| Add a course | `AddCourseSheet` | local until Start: `onDone(pick, holes, count, saveCourse, coursePhoto)`; the course is the round's own (Q-72h). Start (`toStartForm` -> `courseImage`) hands the photo of a saved, hand-typed course to `useNewRoundSession`, which after `contributeCourseFromRound` uploads it (`uploadCourseImage`, straight to the `course-images` bucket) and sets it with `setCourseImageUrl` only when the course has no image, not awaited and best-effort. `setCourseImageUrl` calls the `golf_set_course_image` RPC (migration `20261016220000`, apply after merge), so any golf team member, coach or player, may set it; until the migration is applied it falls back to `updateCourse` (PGRST202 or 42883), so coaches keep uploading and a player gets the coach-only refusal; it pins the storage host and the course's folder and writes only `image_url`, the last-edited columns and one edit-history row | CH-11511 · checks CH-11108 · start form 110110 |
| Play an open qualifier | `RoundSetup` | `playQualifier` sets the type, the course, the tees and the round; `preselectQualifierId` does the same when the engine names a qualifier round in progress | 110113 · none open CH-11312 · didn't load CH-11211 · closed 110805 |
| Recovery | `RecoveryHost` (`RecoveryDialog`) | Restore (guarded by an in-flight ref), or Discard shots after a question, through the engine's recovery state | CH-11512 · CH-11513 |
| A round already in progress | `InProgressConflictDialog` (new round only) | Continue that round, or New round after a discard question (`handleConflictResume`, `handleConfirmDiscard`, `handleStartNewRound`) | CH-11514 · CH-11007 (a failed New round) |
| Reload | `ReloadBanner` (and the conflict toast) | the engine's conflict message -> CH-11902 with Reload | CH-11902 |
| Sign in mid-round | `SignInBanner` | a save answered signed out -> the sign-in page, coming back to this round | CH-11940 |
| Next shot, Hole out | `ShotEntry` | `onNextShot` -> `useShotTracking.handleNextShot`; a holed-out hole calls `onHoleComplete(holeIndex, stats)`, which resolves true once the server or this phone holds the hole (`waiting-holes.ts` sends a waiting one) | hint CH-11101 · warning and block CH-11102, CH-11103 · limit CH-11106 · saving CH-11402 · didn't save CH-11003 · Try again 111403 |
| Undo last shot | `UndoConfirm` (in `ShotEntry`, `HoleReview`) | `dispatch(SHOW_UNDO_CONFIRM)` -> `handleUndoLastShot` (`useUndoManager`) -> `deleteShot` | CH-11502 · failed CH-11002 |
| Penalty | `PenaltySheet` | `handleAddPenalty` -> `confirmPenalty` (`usePenaltyHandler`) | CH-11503 |
| Change or delete a shot | `EditShotSheet`, opened from `HoleReview` (holed) or the open `ShotLog` (mid-hole, as Fairway's shot pills) | `handleEditShot` -> `handleSaveEditedShot` (`updateShot`), `handleDeleteShot` (`deleteShot`); "Add a shot before this" -> `handleInsertBefore`, then the same save adds the shot, moves the later ones up by one and sends the whole hole; a distance that isn't a plain number is refused first | CH-11505 · failed CH-11004 · rules CH-11105 |
| Go to another hole | `TrackStrip`, `HoleReview` | `handleNavigateToHole`; a picked-but-unrecorded result asks first (`UnsavedSheet`) | CH-11504 · CH-11805 |
| Exit | `ExitSheet` (round's own) | Keep playing closes it; Finish as nine holes asks (CH-11524), then posts; Save for later and Discard round are the registered actions above | CH-11506 |
| Scorecard | `ScorecardSheet` (round's own) | opens from the top bar (`onOpenScorecard`) | CH-11509 · region 111810 |
| Round complete | `RoundCompleteSheet` (round's own) | opens when every hole is in; closed, a note over the shot screen opens it again; Submit is the registered action | CH-11508 · CH-11910 |
| Submitting | `SubmitOverlay` (round's own) | saving, failed (Try again, Go back) and, after 15 s, the slow line with a link to Rounds | CH-11603 · CH-11909 · Try again 111403 |
| Qualifier round number (Continue) | `QualifierRoundSheet` | Submit on a qualifier round asks which round number first; none left gives the saved-card line | CH-11518 · CH-11519 |
| Engine notices | `noticeToast` (ports.ts) | the engine's own `showToast` messages become Clubhouse toasts: saving slow, backup degraded, saved on this device, practice saved | CH-11903 to CH-11906 · CH-11908 |

## Components

| Path | Purpose | States |
| --- | --- | --- |
| `screens/rounds/TeamRounds.tsx`, `TeamRoundsSkeleton.tsx` | A coach's team rounds (2026-10-21) | — |
| `screens/rounds/ExportRounds.tsx`, `export.ts` | Export rounds with their holes | 110280, 110980, 110680 |
| `screens/rounds/CoachNote.tsx` | The coach's note on a review | 110640, 110644 |
| `screens/rounds/CoursePage.tsx`, `CourseArc.tsx`, `HoleMap.tsx`, `HowItPlays.tsx`, `RecordChips.tsx`, `RoundsHere.tsx`, `course-motion.tsx`, `CourseLoadFailed.tsx` | Course history (2026-10-25) | — |
| `screens/rounds/CourseLink.tsx` | The review's way to the player's history at this course (P-7) | — |
| `screens/rounds/RoundZones.tsx`, `RoundSays.tsx`, `round-insights.ts` | The review's pictures and "What the round says" (P-7), from one set of figures | — |
| `screens/rounds/recap-check.ts` | The stored recap checked against the round's figures before it shows | — |
| `screens/rounds/round-window.tsx` | How many rounds a list draws first ("Show earlier rounds", 2026-11-15) | — |
| `screens/rounds/card/` | The round card after a submit and its share image (`RoundCard`, `share-card.ts`) | — |
| `screens/live/` | The live view (LIVE block above) | — |
| `screens/rounds/RoundsLibrary.tsx` | The library container: header, the two cards, more unfinished rounds, tools, the book, the discard question | 110101 · CH-11301, CH-11303 · CH-11201 · CH-11501 |
| `screens/rounds/parts.tsx` | `UnfinishedCard`, `ParChart`, `MonthSpark`, `RoundRow`, `TeeSwatch`, `TypePill` | CH-11202, CH-11302, CH-11304 · CH-11802, CH-11803, CH-11801 |
| `screens/rounds/writes.ts` | The writes interface and `LIVE_ROUNDS_WRITES`; preview and tests pass their own set | (none) |
| `screens/rounds/RoundsSkeleton.tsx` | Route skeletons: the library's, and `RoundRuntimeSkeleton` for a round being continued | CH-11401 · CH-11407 |
| `screens/rounds/setup/RoundEntrySkeleton.tsx`, `SetupPhoneChrome.tsx` | New round's loading: the setup page drawn inert (`LiveShareWaiting` is the live field's own wait), and the phone chrome it hides | CH-11407 |
| `screens/rounds/RoundReview.tsx` | The review: hero, figures, card, hole card, distribution, recap, notes | 110102 · CH-11204, CH-11205, CH-11305, CH-11306 · CH-11804 |
| `screens/rounds/RoundStory.tsx` | The review's What decided it, By par, Around the green and Rounds here, and the masthead's usual figures. Reasons come from the hole's own shots (`round-story.ts`); the usual and the rounds here from `figures` and `played` in `data/round-history-shape.ts` (streamed after the page; five rounds for a usual, three for the course) | 110102 · CTL-P011-042, 270 to 275 |
| `screens/rounds/ReviewLoadFailed.tsx` | The round itself did not load | CH-11206 |
| `routes/rounds.tsx`, `routes/round-review.tsx` | Route adapters (and the not-here page, CH-11307) | 110801 · 110802 |
| `routes/round-new.tsx`, `routes/round-continue.tsx` | Round-entry route adapters: hand the page's loaded data to `NewRound` / `ContinueRound` | 110114 |
| `screens/rounds/setup/*` | Setup, the picker, Add a course, the scorecard, and the neutral contract (`shape.ts`: `ChStartResult`) | 110103 · CH-11309, CH-11007, CH-11109, CH-11510, CH-11511 |
| `screens/rounds/track/*` | The shot screen, its entry, review, sheets and the round's own sheets | 110104 · CH-11101 to CH-11106, CH-11207, CH-11901 |
| `screens/rounds/entry/NewRound.tsx`, `ContinueRound.tsx` | The two round screens: an engine hook, its ports, the session mapped to `ChRoundSession`, then setup or `RoundRuntime` | 110103 · 110104 · CH-11907 · CH-11514 |
| `screens/rounds/entry/RoundRuntime.tsx` | The shot screen and every round sheet over one session; the four entry actions; `RecoveryHost` | 111404 · CH-11010 to CH-11012 · CH-11909 · CH-11910 |
| `screens/rounds/entry/ports.ts`, `session.ts`, `setup-reads.ts` | Engine ports, the normalised session, the setup's reads and `startRefusal` | CH-11014 to CH-11016 · CH-11902 · CH-11903 to CH-11908 |
| `screens/rounds/entry/QualifierRoundSheet.tsx` | The qualifier round number question on Continue's Submit | CH-11518 · CH-11519 |
| `screens/rounds/entry/{RecoveryDialog,InProgressConflictDialog,ReloadBanner,SaveAsPracticeSheet,failures,parts,labels}` | The entry states (Q-81), built earlier and now rendered by the round screens | CH-11512 to CH-11514 · CH-11012 · CH-11902 |

## Hooks

| Path | Type | Used by |
| --- | --- | --- |
| `src/clubhouse/lib/use-action.ts` (`useAction`, `normalise`, `isOffline`; options `quiet`, `retry: false \| label`, `offline`; its in-flight gate is a ref) | Clubhouse | RoundsLibrary (`rounds.discard`), RoundSetup (`rounds.start`), RoundRuntime (`rounds.saveForLater`, `rounds.discardRound`, `rounds.saveAsPractice`), HoleReview |
| `src/lib/golf/round-session/` (`useNewRoundSession`, `useContinueRoundSession`) | Shared with the Fairway clients until 2026-11-14 (#2104; not edited here) | NewRound, ContinueRound |
| `src/clubhouse/screens/rounds/entry/ports.ts` (`useRoundPorts`) | Clubhouse | NewRound, ContinueRound |
| `src/clubhouse/lib/use-phone.ts` (`useChPhone`), `shell/phone-chrome.tsx` (`PhoneTop`, `usePhoneTabsHidden`) | Clubhouse | the library, the review, setup, the shot screen |
| `src/clubhouse/lib/haptics.ts`, `track.ts`, `reduced-motion.ts` | Clubhouse | throughout |
| `src/hooks/golf/use-shot-tracking.ts` (`useShotTracking`, `ShotTrackingPorts`) with `use-shot-state-machine.ts`, `use-edit-shot-modal.ts`, `use-undo-manager.ts`, `use-penalty-handler.ts` and `use-distance-units.ts` | Shared (the Fairway screen ran the same until 2026-11-14) | RoundTracking, ShotEntry |

There are no realtime hooks: the library and the review are read once on the
server per visit.

## Services / server actions

| Name | Path | Existing/New/Held | Purpose |
| --- | --- | --- | --- |
| deleteInProgressRound | actions/round-partial.ts (golf.ts until 2026-10-08) | Existing (the legacy library's and continue-round's Discard) | Discard: deletes by round, player and in-progress status |
| clearEmergencySave | src/lib/utils/emergency-save.ts | Existing | drops the device's copy after a discard that worked |
| updateShot, deleteShot | actions/shot-actions.ts (golf.ts until 2026-10-08) | Existing (through `useShotTracking`) | change, delete and undo a shot |
| getPlayerSavedCourses, touchSavedCourse | actions/saved-courses.ts | Existing (Fairway's setup reads and touches the same) | "Your courses" in the picker, and noting a saved course's use when a round starts from it |
| listCoursesStrict, getRecentlyPlayedCourses, getTeamSavedCourses, getCourseDetail, getTeeWithHoles | actions/course-library.ts | Existing (supplied to setup as ports by `setup-reads.ts`) | the course picker |
| getNextQualifierRoundNumber and the qualifier reads | actions/ (the ones the legacy setup used) | Existing | the setup's open qualifiers (`loadSetupQualifiers`) and Continue's round-number question |
| savePartialRound, updateRoundType, submitGolfRoundComprehensive | actions/round-partial.ts, actions/round-type.ts, actions/round-submit.ts (the first and last were in golf.ts until 2026-10-08) | Existing | Save for later, Change to practice and Submit, through the engine |
| saveRoundCoachNote | actions/round-coach-note.ts | Existing (2026-10-21) | a coach's note on a round's review (golf_round_reviews.coach_notes) |
| readRoundHolesForExport | actions/rounds-export.ts | Existing (2026-11-15) | the holes, event and strokes gained behind Export on Rounds and Team rounds |
| loadTeamRounds, loadCourseHistory, loadLiveRounds | src/clubhouse/data/ | Existing | Team rounds, Course history and Live (blocks above) |
| the round's start, checkpoints, autosave, discard-from-Exit and submit | src/lib/golf/round-session/ (`useNewRoundSession`, `useContinueRoundSession`) | Existing (moved from the legacy clients in #2104) | reach the screens as `ChSetupPorts.start` and the round screen's session |
| generateRoundRecap | actions/round-recap.ts | Existing (Fairway's round page called it the same way) | writes `golf_rounds.ai_recap` once, from the review of a completed round that has none (useRoundRecap) |
| isCountableRound, withCanonicalRoundTotal | src/lib/golf/round-countable.ts, src/lib/golf/round-total.ts | Existing (shared with Home and Stats) | what counts and the one total |

## Data resources

### DATA-ROUNDS

```text
Tables:   golf_rounds, golf_holes, golf_shots, golf_course_tees (tee yards), golf_team_members (a coach's access),
          golf_players (a coach's view of the name), golf_team_settings (the time zone, through homeClock);
          setup's course library through actions/course-library.ts
RPCs:     none read by the loaders (the engine's submit, submit_round_atomic, is behind the ports)
Storage:  none
Realtime: none
Cache:    none in the loaders; the page is force-dynamic; deleteInProgressRound revalidates /golf/dashboard/rounds
RLS:      the RLS-scoped client throughout; the loaders also filter by the player, and the actions check the caller first
Read path:  the loaders, on the server, in rounds (112101): the library's for one player; the review's for the player or a
            coach of the player's team (110802)
Write path: deleteInProgressRound through writes.ts; the shot screen's writes through useShotTracking and the engine
```

## Held dependencies

None. A coach's note on a round and the recap's Focus and Keep each need data or
a decision the owner has not approved (Q-72f). (Since 2026-10-21 a coach's note
is built, ACT-P011-COACH-NOTE, on `golf_round_reviews.coach_notes`.)

## Impact notes

- Since 2026-11-14 (#2527) there are no Fairway clients and no
  `golf_clubhouse_ui` flag. The notes below that compare with Fairway, or say
  what happens with the flag off, record how things stood before then; the
  source-text tests they name (`new-round-client.*.test.ts`,
  `continue-round-client.*.test.ts`, `FairwayRecoverRound`'s) went with Fairway,
  and `round-lifecycle-parity.test.tsx` remains.
- `deleteInProgressRound` was shared with Fairway's library and continue-round
  until Fairway's retirement on 2026-11-14.
- `useShotTracking` and `shot-entry-rules` were shared with the Fairway shot
  screen (the parity tests `FairwayShotTracking.ready-state-parity.test.ts` and
  `.stale-checkpoint.test.ts` guarded the move). Both screen and tests were
  deleted on 2026-11-14 and are kept in the tag `archive/fairway-2026-11-15`;
  the hooks are now Clubhouse's alone.
- Engine change, opt-in (2026-10-17): `NewRoundStartForm.yardage` ('every' by
  default; Clubhouse passes 'none' for a library tee and 'any' for a saved
  course, Fairway's preloaded-start rules) and `NewRoundStartForm.libraryOffer`
  (Clubhouse's saved course with no library link: `handleHolesSave` runs
  `contributeCourseFromRound` with those holes and sets the engine's course and
  tee refs, as `startWithPreloadedConfigs` does, so later writes link the
  round). Only `start(form)` reads them and only Clubhouse calls it; Fairway's
  path and payloads are unchanged (the round-session and Fairway round tests,
  and `round-lifecycle-parity.test.tsx`).
- The round engine (`src/lib/golf/round-session/`, #2104) is shared with the
  Fairway clients and pinned by source-text tests (`new-round-client.*.test.ts`,
  `continue-round-client.*.test.ts`): Clubhouse reads its returned state and
  calls its handlers, and never edits it. A change to an engine handler's
  contract (what it throws, what it toasts, what it returns) changes both UIs;
  the wiring depends on `start(form)`'s failure reasons, `handleSaveForLater`
  throwing, `handleDeleteRound` and `handleSaveAsPractice` setting `error`, and
  the two engines wording the conflict message differently
  (`isRoundConflictMessage` matches both).
- The two round screens share one `RoundRuntime`; a change to a sheet or an
  action is a change to both routes.
- `useAction`'s `quiet`, `retry` and `offline` options are new and shared with
  the other Clubhouse screens; their defaults are unchanged. Its gate against a
  second run is now a ref, not the render's `pending`, so a Retry or a quick
  second call that reaches a `run` from an earlier render is judged on the
  action's real state (111404); every screen gets this.
- Both routes call `resolveClubhouseTeam`, which throws when a player's team
  membership read fails (the route error view, never "no team"). The library
  needs the team only for the time zone of "today", but a failed membership read
  still fails the whole library.
- A coach sees a review only for a player on the coach's active team (the team
  cookie), so a coach with two teams sees the other team's players' rounds as
  "not here" until they switch.
- A Clubhouse player can now review, discard, start and continue rounds
  (`/rounds/new` and `/rounds/continue/[id]` are in the shell's rebuilt list for
  a player, so New round, Continue and Submit draw everywhere
  they link: the library, Home, CoachHelm). A coach's are still not drawn. Flag
  off, all of it stays Fairway's.
- `/rounds/recover` is rebuilt for a player (swap audit F-02; it was Fairway's
  until then). A submit that could not reach the server used to open it,
  `?from=submit`; since Dec 22 it stays on the round, whose Submitting card says
  the round is saved and sends it again (CH-11905, every-page-01). On the page,
  Restore, Retry sync and Discard work on the rounds the device holds (CH-11017
  to CH-11019, CH-11520, CH-11911). Nothing in the app links to it now: the
  unfinished round is in the Library, and Continue offers the device's copy.
  Fairway's recovery is ported, not moved: `FairwayRecoverRound`'s tests pin its
  source, so the two share the lower layers (`round-missing-recovery`, the
  emergency save, the stores) and not the scan, which is duplicated until
  Fairway is retired.
- Continue's page skips the Fairway round-type editor and its qualifier reads
  for a Clubhouse player; Clubhouse's own sheet (CH-11521) reads its options in
  the route (`loadRoundTypeOptions`). A submitted round is re-typed from its
  review (CH-11522, 2026-10-17), with the Fairway round page's rules; the
  review's loader reads the options beside the holes (`readRoundTypeOptions`):
  its entries (and, for a coach, the team's qualifiers) ride in the holes' wave,
  and only the taken-slot read follows, when there is a qualifier to offer
  (`rounds-reads.test.ts`).
- The entry routes' `error.tsx` files are still the shared `RouteErrorBoundary`
  (`src/components/errors/`), once Fairway's too.
- The start's city and state (2026-10-17): a setup pick carries the course's own
  `city` and `state` (`ChSetupPick`), and `toStartForm` saves those; `place` is
  display only. A pick without them (an older fixture) still splits `place`.
- The recap (2026-10-17): `generateRoundRecap` is the only writer of `ai_recap`,
  and only a review calls it, in both UIs (Fairway's round page and, now,
  Clubhouse's). It is idempotent and single-flight on the server.
- Strokes gained on the review (2026-09-30): `loadRoundReview` also selects the
  round's five `strokes_gained_*` columns and reads `golf_teams.gender` for the
  viewer's team (a player viewer carries an optional `teamId` from the route);
  `toReview` shapes `strokesGained` and `tour`. No new table or column.
