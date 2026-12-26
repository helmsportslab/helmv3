# Feature: Golf Round Lifecycle

<!-- schema-drift-banner -->
> **⚠️ 1 identifier named below does not exist in the database.**
> Verified 2026-08-19 against production. `golf_round_holes`
>
> It is described here as if live. Do not query, type, or build on it —
> check `src/lib/types/database.ts` (or `docs/generated/database/TABLES.md`)
> before trusting any table name in this file. Declared absent
> below so `npm run docs:schema-drift` exempts them structurally
> instead of carrying them in the numeric baseline. Removing this
> reference entirely is a ratchet-down — re-run
> `node scripts/checks/check-doc-schema-drift.mjs --update` after.

<!-- schema-drift-absent: golf_round_holes, golf_round_recap_locks, golf_round_recap_provenance, golf_qualifier_board_rounds, golf_teammate_round_totals -->

## Status

- active

## Current State

The golf round lifecycle covers creating a round, saving drafts, continuing
in-progress rounds, submitting final scoring and shot detail, generating reviews
or recaps, and feeding CoachHelm intelligence after the round.

Both shells run the offline sync engine (`src/lib/offline/sync-engine.ts`) for
the whole session. Fairway starts it in `OfflineProvider`, and Clubhouse starts
it in `src/clubhouse/shell/OfflineSync.tsx` (swap audit F-14, 2026-09-30).
Queued rounds, holes and shots therefore sync on the engine's interval, after a
reload and on reconnect, not only while a round screen is open. With the
Clubhouse flag on, `/golf/dashboard/rounds/recover` opens the Clubhouse recovery
screen. New and Continue round use that destination when submission requires
recovery. The screen exposes device snapshots with Restore, Retry and explicit
Discard, rather than sending the player to a library that cannot read them
(resolved F-02, `docs/clubhouse/SWAP_AUDIT.md`). Source and unit verification
are recorded there; a physical-device failed-submit journey remains unverified.

This is one of the highest-risk product areas because a broken write path can
lose user-entered golf data, corrupt stats, or feed bad evidence into CoachHelm.

As of 2026-08-22, partial-save child failures preserve the in-progress parent
round for retry. A player cannot enter tracking until that parent is committed,
and each completed hole waits for its server checkpoint before the player
advances. Every unfinished committed round appears through Continue Round;
local emergency storage is fallback-only and is not a routine library surface.
An emergency snapshot that contains the same persisted progress as the server
is cleared without a recovery prompt. Once all holes have been server
checkpointed, app backgrounding does not create a redundant final-scorecard
snapshot while the player is deciding whether to submit.

Every newly-entered shot also creates a synchronous browser recovery snapshot
and a best-effort v2 IndexedDB mirror before the normal network autosave. Those
unfinished snapshots do not expire by time: they are removed only after the
server confirms that same or newer progress, final submission succeeds, or the
player explicitly deletes the round. A partial recovery saves an in-progress
round and opens Continue Round; it never marks an unfinished round complete.
When a completed-hole checkpoint fails, the player stays on that hole with a
single retry action while the device backup remains intact. Reopening a hole by
editing or deleting its final holed shot clears its completed-scorecard entry
before the next partial save, so a server snapshot never contains both a
completed score and active shots for that hole.
The partial-save server boundary materializes sparse legacy hole entries as
explicit uncompleted values before validation, so a cached client cannot reject
a checkpoint merely because it predates the current payload shape. Background
re-saves do not duplicate a direct checkpoint's player-facing failure state.
If a terminal atomic submit commits after its HTTP response is lost (including
Safari/WKWebView's opaque `Load failed` transport rejection), the action
confirms the authenticated player's completed round before returning success;
an unconfirmed outcome preserves the in-progress round and recovery backup for
an explicit retry rather than guessing or rebuilding it.

As of 2026-09-02, a device that falls behind the server on a round it is
tracking (a second device/session/tab wrote to it) can no longer silently
resync its optimistic-lock token and overwrite the newer server state — both
round screens now block further writes until the player reloads, with one
narrow self-healing exception for this device's own unreadable write (a
background beacon, or — since 2026-09-15 — a foreground save the browser
killed on phone lock). A round's start date can no longer be set in the future
from
either round-start screen. Full mechanics for both live in
`memory/features/shot-tracking.md`, since the RPCs and client guards they
touch are shared with shot tracking, not lifecycle-specific.

As of 2026-09-03, the four flight-recorder-instrumented server-action
workflows (`golf.round.submit`/`.autosave`, `golf.shot.delete`/
`.add_or_edit` — see `src/lib/observability/golf-round-flight-workflow.ts`
for the full step vocabulary) also emit a Sentry `helm.workflow.*` metric
and one structured log line per invocation, from a single hook in
`createHelmFlightRecorder`'s `finalize()`
(`src/lib/observability/helm-flight-recorder.ts`) rather than from each
call site in `golf.ts` — see `memory/features/observability-sentry.md`'s
Consumers section for what it emits and why. This is IN ADDITION TO, not a
replacement for, the pre-existing `trace_runs`/`helm_debug` persistence
those same recorder calls already write (opt-in in production; see that
file's own header for the retention/volume reasoning) — the Sentry signal
fires regardless of whether that DB persistence is enabled, so it is the
thing to check first when debugging a production round-save incident, not
`trace_runs`. `deleteInProgressRoundImpl` ("recover" — discarding an
in-progress round) is not flight-recorder-instrumented and gets its own,
separate `recordWorkflow` calls directly in `golf.ts`.

## Primary Entry Points

### Routes

- `src/app/golf/(dashboard)/dashboard/rounds/page.tsx`
- `src/app/golf/(dashboard)/dashboard/rounds/new/**`
- `src/app/golf/(dashboard)/dashboard/rounds/continue/[id]/**`
- `src/app/golf/(dashboard)/dashboard/rounds/[id]/**`
- `src/app/golf/(dashboard)/dashboard/rounds/[id]/review/**`
- `src/app/golf/(dashboard)/dashboard/rounds/recover/**`

### Actions

- `src/app/golf/actions/round-submit.ts` (`submitGolfRoundComprehensive`)
- `src/app/golf/actions/round-partial.ts` (`savePartialRound`,
  `deleteInProgressRound`)
- `src/app/golf/actions/saved-courses.ts`,
  `src/app/golf/actions/golf-action-shared.ts`
- The former `golf.ts` was split by domain; the older prose in this document
  that says `golf.ts` means these files (map:
  `src/app/golf/actions/ACTIONS.md`).
- `src/app/golf/actions/round-drafts.ts`
- `src/app/golf/actions/round-recap.ts`
- `src/app/golf/actions/round-review-system.ts`
- `src/app/golf/actions/round-reviews.ts`
- `src/app/golf/actions/round-review-content.ts` — pure deterministic content
  builders (`buildHoleBreakdowns`, `calculateComparisonAverages`,
  `generateReviewContent`); not `'use server'`, so it's also the reuse point
  for the pre-warm worker below.
- `src/app/golf/actions/shot-analytics.ts`
- `src/app/golf/actions/player-feedback.ts`

### Related Engine Code

- `src/lib/coachhelm/core/post-round-trigger.ts`
- `src/lib/coachhelm/core/shot-analysis/**`
- `src/lib/golf/round-review/deterministic-review.ts` — worker-safe
  (non-cookie, no `revalidatePath`) deterministic review generation for
  `scripts/coachhelm/coachhelm-prewarm-round-reviews.ts` (CoachHelm repair plan
  §5.5/§14.8 Package 6, the 30-day missing-review pre-warm). Insert-only:
  `writeReviewIfAbsent` always upserts with `ignoreDuplicates: true`, so it
  can create a missing review but never overwrite an existing one's
  coach-authored/published/shared state. Deliberately skips the CoachHelm v2
  enhancement branch (deterministic-only) — see the module's header comment.
- `src/lib/observability/helm-flight-recorder.ts`,
  `src/lib/observability/golf-round-flight-workflow.ts` — the
  `trace_runs`/`helm_debug` diagnostic trace AND (as of 2026-09-03) the
  Sentry `helm.workflow.*` metric + structured log for `golf.round.submit`/
  `.autosave`/`golf.shot.delete`/`.add_or_edit`. See the "Current State"
  note above.

## Core Data

- `golf_rounds`
- `golf_round_holes`
- `golf_shots`
- `golf_courses`
- `golf_holes`
- `golf_round_reviews`
- `golf_player_stats_cache`
- CoachHelm insight/evidence tables when post-round intelligence runs.
- The Standing refresh queue from held migration `20261024150000` (one upsert per active team, after the save commits,
  inside the submit's `after()`; `markTeamStandingDirty` never throws and is a no-op until that migration is applied). The standing
  refresh itself runs from the cron's dirty pass, never on the submit path (40P01).

Use `docs/generated/database/COLUMNS.md` for exact columns.

Who reads a round (owner decision Q6, 2026-12-02, held `20261202140000`): the player reads their own rounds, holes,
shots and stats-cache row; the team's coaches read the team's. A teammate gets score and place only, through the
column-limited readers `golf_qualifier_board_rounds(uuid[])` and `golf_teammate_round_totals(uuid[])`
(`src/lib/golf/teammate-round-reads.ts`, which falls back to the table only while the functions are missing). Never
add a player-session read of another player's `golf_rounds`, `golf_holes`, `golf_shots` or `golf_player_stats_cache`.

## Business Rules

- Back-nine start and failed reads (2026-10-17): a 9-hole back-nine start from
  a saved course writes its hole setup numbered 1..9 (the engine's numbering);
  the course catalog contribution keeps 10..18. The library banner's Discard
  marks the round discarded and drops its offline-queue copy, as the round
  screen does. Continue and round detail offer no qualifier when the
  taken-rounds or entries read fails, instead of showing every round free.
  Held `20261017110000` makes `recompute_golf_round_totals` keep unrecorded
  putts NULL (apply after `20260708141000`).
- Stored totals follow holes (audit F-0003, `20261114090100`, applied on
  staging 2026-11-14 and production 2026-11-15): on a COMPLETED round whose
  hole rows number `holes_played` and are all scored,
  `recompute_golf_round_totals` also sets `total_score` = SUM(score) and
  `score_to_par` = SUM(score) - SUM(par), the same sums `round-submit.ts`
  writes. An in-progress round, a completed
  round missing a hole row or a score, and the middle of submit's hole rewrite
  keep what is stored. The same file backfills the 15 rounds whose total was a
  stroke off, archiving each first (see its HELD.md row). The trigger only
  runs on a hole write, so a write to `golf_rounds.total_score` alone can
  still split the two; held `20261115210000` (launch readiness DATA-05) adds
  the nightly `run_integrity_checks()` check `completed_round_total_vs_holes`,
  which fails on any such round (same rule, count plus the 5 newest ids).
  Read a round's total through `src/lib/golf/round-total.ts` (front + back
  nine first), as today.
- Test rounds (OD-03, 2026-09-27): `golf_rounds.is_test = true` marks a QA or
  demo round. List and aggregate reads (the rounds list, home, recent
  courses) filter `.eq('is_test', false)`; by-id reads (round detail, review,
  continue), writes and the lifecycle guard ignore the flag. Flagging a
  completed round is an owner-approved data write, run as postgres with the
  same transaction-local lifecycle marker the atomic round RPCs set.
- Do not use DELETE-then-INSERT for save, submit, or sync paths. Use idempotent
  upserts or a safe stage-and-swap pattern.
- Child-write failures must preserve the `in_progress` parent round and prior
  durable children so interruption recovery can retry without data loss.
- A player may begin tracking only after an `in_progress` parent exists in the
  database. Completing a hole is a durable database checkpoint; it may not be
  treated as a fire-and-forget background write.
- A failed completed-hole checkpoint must be retryable from the affected hole
  without advancing the player. Retrying retains the original navigation
  intent; it must not be misclassified as a later score edit.
- A completed-scorecard slot and an in-progress shot collection for the same
  hole must never be persisted together. Removing a final hole-out clears the
  former before the remaining shots are saved as in-progress progress.
- The durable parent is also the authority for start-time identity such as
  round type, qualifier link, and qualifier round number. Final submission may
  use recovery data for scorecard content, but must not let stale client
  metadata change persisted identity. That identity is immutable **to the
  round-tracking path** — it is not immutable outright; see the
  reclassification rules below, which are the one sanctioned way it changes. A
  legacy missing qualifier
  round number may be filled only after the database verifies the same entrant,
  an open qualifier, and an unused valid number. Continue Round obtains those
  choices from the authenticated server and asks the player to select one at
  final submit; it never invents a qualifier result from a browser backup.
- Authenticated users must only create or modify rounds they are allowed to own
  or coach.
- Round-start validation must accept whatever the course library stores for the
  course's city and state. The library's `golf_courses.state` is free text
  (Canadian courses carry "Ontario", not "ON") and the tee picker copies it into
  the round verbatim, so both round schemas allow `courseState` up to 100
  characters — the same cap as `courseCity`; the `golf_rounds.course_state`
  column is `text`. A fresh round's first save carries no holes, so a validation
  failure on any top-level field is unsalvageable and reaches the player as a
  bare `retry` ("start round does nothing"). See
  `memory/incidents/golf_round_lifecycle/INC-2026-09-16-course-state-two-letter-rejection.md`.
- Direct database writes cannot create, mutate, or delete a completed round
  or its child shots. Only the postgres-owned SECURITY DEFINER round RPCs may
  carry the transaction-local lifecycle marker needed for their atomic write.
- CoachHelm completion bookkeeping uses a separate service-only RPC that can
  change exactly `coachhelm_analyzed_at`, `coachhelm_failed_at`, and
  `coachhelm_failure_reason` on an already completed round; it cannot alter
  the recorded round, its identity, or its children.
- Those three columns carry three populations (repair plan R3, 2026-09-12;
  `src/lib/coachhelm/v3/engine/analysis-outcome.ts`): never processed (all
  NULL); PARKED — both timestamps NULL and the reason holds a typed expected
  state (`engine_below_round_floor`, `engine_no_recent_rounds`,
  `engine_no_team_membership`, `engine_no_coach`, `engine_disabled`), woken
  only by the event its policy names; FAILED — `coachhelm_failed_at` set,
  transient codes (`engine_timeout`, `engine_transient`,
  `engine_generator_failure`) carrying an attempt count (`:r2`, then
  `:exhausted`), everything else permanent. `engine_covered_by_later_run`
  marks a parked or legacy-failed round stamped analyzed because a later run
  for the same player covered it. Only the code goes in the reason column —
  the player can read their own row — never a message or an exception.
- Draft and submit behavior must preserve partial progress and recover from
  interrupted sessions.
- The protected atomic submit RPC is the only live completion writer. On every
  RPC failure, application code must preserve the server/device backups and
  either reconcile a committed result or return the player to retry/recovery;
  it must never delete and rebuild a saved round graph.
- Atomic save and submit snapshots must reject any shot group whose hole is not
  present in the supplied hole snapshot before replacing durable data. A
  rejected snapshot leaves the existing round in progress and recoverable.
- Valid local emergency saves remain recoverable until an explicit discard or
  confirmed completion; recovery data must not expire merely because time has
  passed.
- A client-side abort after terminal submit is an unknown transport outcome,
  not proof of a database rollback. The action may report success only after
  an authenticated read confirms that exact round is completed; otherwise it
  must preserve all recovery data and return a retryable result.
- Browser recovery state is a durable fallback, not a time-limited cache.
  Normal active snapshots must survive extended interruptions and be cleared
  only after confirmed server progress, completion, or explicit deletion.
- Recovery snapshots are owner-bound to the authenticated golf-player record
  in localStorage and IndexedDB. A shared browser must neither surface another
  player's shots nor delete that player's valid backup while filtering.
  Pre-owner snapshots remain recoverable only on an already-authorized
  Continue Round route for their exact persisted server round.
- Browser-mirror save and clear operations are causally ordered. A confirmed
  older save may clear only that version; a later shot snapshot remains
  recoverable even if browser-database work finishes later.
- Local recovery UI may appear only when its scorecard or shot data differs
  from the server's persisted progress; a newer timestamp alone is not proof
  of unsaved work.
- Round review and CoachHelm triggers must use committed round data, not stale
  draft state.
- Round-review history/chronology reads by the REVIEWED ROUND's date, never
  by when the review row was generated, and the historical comparison
  baseline used to generate a review ("as played") must exclude rounds
  played on or after the reviewed round (repair plan §5.4 R4 / finding N4) —
  a strict `round_date <` comparison in the comparison query gives both the
  future-round exclusion and the same-day exclusion for free. Workflow status
  has one reconciled definition (`effectiveReviewStatus` in
  `round-reviews.ts`): the raw `status` column (only ever null or
  `'published'` in practice — `publishReviewImpl` is the only writer) takes
  precedence, then `patterns_detected.status`, then `shared_with_coach` as a
  last-resort default. Do not re-derive status inline at a new call site.
- Cache invalidation must include player-facing and coach-facing views that
  reflect the round.
- Score, hole, shot, lie, and strokes-gained calculations must stay consistent
  with `docs/v3-research-golf-domain.md`.
- Completed score history is immutable. Any post-submit derived write must use
  its explicit protected database capability: strokes gained through
  `recalculate_round_strokes_gained`, CoachHelm markers through
  `record_round_coachhelm_terminal_state`, and recap text through
  `save_round_ai_recap`. App code must never update a completed
  `golf_rounds` row directly.
- A lost local round id must not silently merge into an unrelated round, nor
  silently drop invalid data while reporting success. `savePartialRound`'s
  no-id branch (2026-09-02) reuses a course/date-matched `in_progress` round
  only when it is an empty shell or the caller passed explicit recovery/reuse
  intent, and never salvages a hole that has no durable server row without
  telling the caller exactly which hole/field is wrong (`hole_invalid`). Full
  mechanics live in `memory/features/shot-tracking.md`'s save/submit result
  contract, since the RPCs and TypeScript guards this touches are shared with
  shot tracking, not lifecycle-specific.
  - **A match of a different `round_type` is never reused (2026-10-20,
    c449552f).** The lifecycle trigger refuses a direct `round_type` change on
    an unfinished round (55000), so reusing an empty tournament shell for a
    practice start failed the start. The match must agree on `round_type` as
    well as course/date/qualifier; a mismatch goes to `in_progress_exists`
    with `startIntent`, and otherwise the save inserts its own round.
  - **A non-empty course/date match was previously an insert-fresh silent
    orphan, not a resume (R8, 2026-09-22).** Measured against production: 10
    of 54 `in_progress` rounds were abandoned duplicates of a `completed`
    round for the same player/course/date — most because the player started
    round A, abandoned it, started a separate round B, and finished B without
    A ever being offered back to them; a smaller cluster because a player
    re-triggered "start a round" against a course/date it had already
    completed, with nothing to warn them. `persistRoundStart` (New Round's
    "begin a brand-new round" call, ONLY) now passes `startIntent: true` to
    `savePartialRound`. Everything else that calls it — autosave, the
    unload beacon, the `/api/golf/rounds/partial-save` route, and
    `writeRoundRecreatingIfMissing`'s round_missing recreate — omits the 3rd
    argument entirely and is behaviorally unchanged. With `startIntent`, the
    no-id branch:
    - returns `in_progress_exists` (no insert) when the course/date/qualifier
      match has real progress and is not reused — the client routes straight
      to Continue Round for that round instead of leaving it stranded.
    - returns `duplicate_completed_round` (no insert) when no in_progress
      match exists but a COMPLETED round already occupies that exact
      player/course/date/qualifier slot — the client warns once and the
      player's next tap of the same "Start round" control re-sends
      `confirmDuplicateCourse: true` to proceed (one primary action,
      confirmed by repeating it, not a second button). A failed lookup fails
      OPEN to the ordinary insert rather than blocking a round start.
    - The Rounds dashboard also flags an `in_progress` round whose every hole
      already carries a durable `golf_holes` score with a "Ready to submit"
      pill and a "Finish submitting" CTA instead of "In progress"/"Continue"
      — same destination, since the continue engine's
      (`use-continue-round-session.ts`) own mount
      effect ("If ALL holes are already scored on mount") already re-opens
      the submit dialog once it independently sees every hole scored. This
      deliberately reads `golf_holes`, not `draft_data.submissionBackup`
      (persisted by every `submitGolfRoundComprehensive` attempt against an
      existing round, success or fail): `savePartialRound`'s `roundData`
      REPLACES `draft_data` wholesale rather than merging it, so a backup
      marker is wiped by the very next autosave tick if the player stays on
      the page — durable per-hole scores have no such fragility. This never
      auto-finalizes a round; the player still taps Submit.
- A qualifier round number derived server-side (the client sent none) must
  never re-mint a number the player's own in-progress round already holds —
  the unique index on `golf_rounds` over `(qualifier_id, player_id,
  qualifier_round_number)` (migration `20260823000000`) covers `in_progress`
  rows, not only `completed` ones. `getNextQualifierRoundNumber` and
  `savePartialRound`'s derivation share one implementation
  (`src/lib/golf/qualifier-round-number.ts`) for exactly this reason.
- A device that has fallen behind the server on a round it is tracking must
  never write to it again until reloaded (2026-09-02, B2/B9). Neither
  Continue Round's nor New Round's background status poll or explicit save
  `conflict` handling may adopt the server's `updated_at` into the
  optimistic-lock token while proving this device is behind — both
  `savePartialRound` and `submit_round_atomic` are full-snapshot REPLACE, so
  a stale device that resyncs its lock token can overwrite a genuinely newer
  server round with its own outdated in-memory holes/shots. The one
  sanctioned exception is this device's own unreadable write — a background
  beacon, or a foreground save the browser killed on phone lock (2026-09-15)
  — self-healed exactly once per lock token. Full mechanics (the
  write-blocking flag, the unreadable-write self-heal window, the Reload UI)
  live in
  `memory/features/shot-tracking.md`'s Current State — this is the same
  optimistic-lock/RPC surface the lost-round-id bullet above shares, not a
  lifecycle-specific mechanism.
- A round's date must not be settable in the future from either round-start
  screen (2026-09-02, B7): the date input caps at the local "today" and
  `validateBeforeStart` (the one gate both New Round entry points share)
  refuses a future date before `persistRoundStart` ever creates the row —
  previously only the terminal submit path enforced this, by which point an
  entire round could already have been tracked under the wrong day. Not yet
  addressed: an in-progress round already created with a future date before
  this fix has no in-app way to correct its date; only the block on new
  future-dated rounds shipped this date, tracked as an explicit gap here
  rather than silently declared solved.

### Shotgun start (2026-10-10)

- Setup offers "Starting hole" (Clubhouse `RoundSetup`, Fairway
  `FairwayNewRoundEntry`), default hole 1. It is
  stored as a POSITION 1..N in the holes the round plays
  (`setupData.startHole`), because the engine numbers a
  9-hole round's nine 1..9 (a back nine included). A 9-hole round wraps inside
  its nine.
- Only the play order changes. `holes[]`, `completedHoleStats[]` and in-progress
  shots stay indexed by
  `hole.number - 1`; scores and shots land on `hole_number` as always.
  `current_hole` stays the hole NUMBER the
  player is on, so a resume lands on the right hole with or without the start
  hole.
- Rules live in `src/lib/golf/round-session/play-order.ts`
  (next/previous/last/frontier/position and
  `decidePostHoleCompleteAction`, shared by both engines). From 6: 6..18, then
  1..5; finish after the 18th hole
  played. The finish gate walks every hole (`allHolesScored`), never `.every`
  over a sparse array.
- Persistence: `savePartialRound` writes `draft_data.startHole` on every save
  (draft_data is replaced wholesale, so
  every writer sends it); `saveRoundDraft` keeps it inside `setupData`. No
  column, no migration. A completed round
  loses it when submit rewrites `draft_data`, so the review and stats read holes
  by number (Out/In, front/back,
  ScoreFlow, sequence analysis), which is correct for scoring.
- Navigation (strip, header Prev/Next, swipe, "back to current hole", the
  unfinished card's next hole) follows play
  order; the strip and scorecard still read by hole number.

### Penalty strokes (2026-09-09)

A penalty is its own `golf_shots` row (`is_penalty`, `shot_type: 'penalty'`),
written by `usePenaltyHandler` → `buildPenaltyShot` AFTER the player records
the errant shot; the scorecard counts rows, so score = shots + penalty rows.
The row's `lieBefore` / `distanceToHoleAfter` mean "where the ball is played
from next" — that is what `CONFIRM_PENALTY`, undo, and the continue-round
reload (`lieFromShotResult`) restore position from.

- **Water / unplayable**: play on from the drop — the row keeps the current
  position (two rows, correct).
- **OB / lost ball**: stroke AND distance — the row carries the errant shot's
  `lieBefore` / `distanceToHoleBefore`, so the next stroke is entered from
  there (`getShotTypeFromState` types anything played from `tee` as a tee
  shot, not only shot 1). Before this the row copied the provisional's landing
  spot and the replayed stroke was never entered: 24 of 37 OB tee shots and
  24 of 29 lost balls in the 90 days to 2026-09-09 scored one stroke short.
- **Which stroke went (2026-09-10, `penaltyOrigin`)**: players use BOTH
  flows — enter the drive as "other" then tap Penalty (the entered shot went
  OB), or stand in the fairway with the last entered shot safely at 115 yds,
  hit the next one OB and tap Penalty without entering it. The 09-09 rule
  always replayed from the last ENTERED shot's start, which sent the second
  player back to the tee (owner's test round d69bd372, hole 1). Now
  `SHOW_PENALTY_MODAL` defaults `penaltyOrigin` via `defaultPenaltyOrigin`:
  last shot in play (fairway/rough/sand/green) → `'here'`; last shot entered
  as "other" → `'entered'`; no shot or a penalty row last → `'here'`. The
  modal shows the choice for OB/lost ("My next shot from here" · "Shot N that
  I entered") so the player can flip it. `'here'` writes TWO rows via
  `CONFIRM_PENALTY { payload, errantStroke }`: `buildErrantStroke` (the
  un-entered stroke from the current spot, result `other`, ball back at the
  same spot) then the penalty row, and the player replays from here.
  Water/unplayable ignore origin. "+ Penalty" is therefore enabled again
  before any shot exists — the un-entered stroke is recorded rather than the
  penalty being refused (the 78-of-311 stroke-short case). One Undo lifts
  BOTH rows: `useUndoManager` checks `endsWithErrantStrokePair` (a 0-yard
  "other" stroke ending where it began, followed by an OB/lost penalty that
  replays from that spot — recognised by shape so it survives a reload) and
  deletes penalty-then-errant; a player-entered "other" shot carries real
  distance, so only its penalty is lifted.
- **Stats attribution** (`getPenaltyCategory`, `golf-stats-calculator-shots.ts`)
  charges the −1.0 SG to the shot that EARNED the penalty — the nearest
  preceding non-penalty shot on the hole, else the nearest following one —
  never to the row's own (drop) position. That had put 130 tee-shot penalties
  against Approach and 16 approach penalties against Around Green. Pure
  calculator change: history corrects itself without a data migration.
- Player-facing summary that went to the coach who reported it: scores were
  right for water, one short for OB/lost; the SG split was wrong for all four.

### Reclassification — changing what a round counts toward

- **Re-typing a round is not editing it.** Changing `round_type` /
  `qualifier_id` / `qualifier_round_number` changes what a round COUNTS
  TOWARD; it does not touch a single stroke. The lifecycle guard's blanket
  refusal has twice been over-broad for this reason — once for completed
  rounds (fixed 2026-08-24 after four Guilford players were stranded) and once
  for unfinished ones (`20260830120000`, APPLIED to production 2026-08-31,
  recorded in `supabase_migrations.schema_migrations` alongside
  `20260827060000`, which had also never been applied). Immutability of SCORES
  is the invariant; immutability of CLASSIFICATION never was.
- **`public.reclassify_golf_round` is the only sanctioned write path**, and it
  is a public API: SECURITY DEFINER, granted to `authenticated`, callable
  directly with any arguments by any signed-in user. Every rule that keeps a
  qualifier coherent therefore lives IN the function — qualifier exists, is
  open, the player is entered, and the round-number slot is free. The
  TypeScript action keeps its own copies so a refusal can be a sentence rather
  than a SQLSTATE, but the action is not the enforcement and must never be
  treated as it. (Until `20260830120000` those four checks existed only in the
  action, so a direct RPC call bypassed all of them.)
- **A round counts in a qualifier because of `qualifier_id`, not
  `round_type`.** They are separate columns and both must agree. Setting only
  the type produces a round that calls itself a qualifier, passes every type
  check, renders correctly — and never appears in the standings. Converting
  away from a qualifier clears the linkage rather than orphaning it.
- **Entry in the qualifier is the tenancy boundary**, not the round's
  `team_id`. Rows in `golf_qualifier_entries` are coach-managed (all three
  write policies are `is_golf_team_coach`), so a player cannot forge their way
  into another program's qualifier. A `team_id` comparison is defence in depth
  only, and must tolerate a NULL `team_id` — production carries rounds without
  one, and refusing those would be a regression rather than a fix.
- **A qualifier round number is a slot, and a slot can be occupied.** Any
  surface offering a round number must offer only the numbers actually free
  for that player in that qualifier, and must say so when none are. Offering
  every number and defaulting to 1 is what the 2026-08-30 "players still
  cannot edit round type after the round" report turned out to be: a player
  fixing a mis-tapped round has usually already recorded the qualifier's
  earlier rounds, so 1 is precisely the slot that is not free, and every save
  failed on the clash check with nothing on screen naming an available number.
  A control that can only offer a losing move reads as a broken feature, not
  as a validation.
- **A coach entering a player IS part of changing the round type.** The
  qualifier picker used to be built only from `golf_qualifier_entries`, so a
  player with no entry row saw an EMPTY dropdown — and converting a practice
  round into a qualifier round is precisely the case where no entry exists
  yet. Measured 2026-08-31 on one production team, two players held six
  practice rounds between them and zero entries, so the one operation their
  coach was asking for was unreachable from the UI. A coach is now offered
  every open qualifier of their team, and `updateRoundType` creates the entry
  as part of the save (idempotent — `UNIQUE (qualifier_id, player_id)`).
  A PLAYER is still offered only qualifiers they are already in, because RLS
  INSERT on entries is coach-only and offering more would move the same dead
  end one step later into a silent zero-row write.
- **Scope the qualifier picker by the ROUND's team, never the viewer's.** They
  are different questions and they diverge in production: the round detail page
  grants coach access when the round's PLAYER is a member of the coach's
  cookie-resolved team, while `reclassify_golf_round` gates the qualifier
  against `golf_rounds.team_id`. Measured 2026-08-31: 12 rounds carry a
  `team_id` that is not a membership of their own player, and 8 carry none at
  all. Offering the viewer's team's qualifiers therefore lets a coach pick one
  the write then refuses — after the player has been entered into it. Ask the
  question the enforcement asks.
- **Enter the player LAST, and take it back if the write is refused.** The
  entry is created only after the qualifier, team, round-number and slot-clash
  checks have all passed, immediately before the RPC, and is deleted again if
  the RPC still refuses on a race. An entry with no round is not harmless: it
  puts the player on the coach's leaderboard at zero, produced by a save that
  reported failure.
- **A CONCLUDED qualifier is still a valid target.** Owner instruction
  2026-08-31: there is no time limit on correcting what a round counts toward.
  A round recorded as practice by mistake was always meant to count in that
  qualifier, and the competition ending does not make the mistake less wrong.
  `20260831180000` removes the refusal from `reclassify_golf_round`; every
  other rule it enforces is retained verbatim.
  - This **moves a published result** — `get_qualifier_leaderboard` recomputes
    live from `golf_rounds` — so the picker labels such a qualifier
    `(completed)`, warns before saving, and says so again in the confirmation.
    Visible, not silent, rather than forbidden.
  - It could not have been a database-only change. The refusal lived in THREE
    places: the page filtered completed qualifiers out of the picker, the
    action refused before ever calling the RPC, and the RPC refused again.
    Removing only the database check would have changed nothing a coach could
    see. When a rule appears enforceable in the database, check the layers
    above it before calling the fix a data fix.
  - **Submitting and STARTING a round in a completed qualifier are open too**,
    on the same instruction and in the same change. Opening only submission
    would have been half a fix: a round must be started before it can be
    submitted, so `getNextQualifierRoundNumber`'s closed-qualifier refusal
    would simply have become the new dead end one step earlier. Both guards
    are gone; `qualifier_closed` now has no producer, which makes the
    allowlist entry unused rather than wrong.
  - **What still protects the standings**, and is deliberately untouched: the
    player must be ENTERED, the round number must be within `num_rounds`, and
    the slot must be free. Those are the real constraints. The status check
    only ever protected the clock.
- **The empty state must name a dead end the READER can act on.** The previous
  copy told whoever was looking that "a coach needs to add them to a qualifier
  first" — while the coach was the one reading it. That is a loop, not an
  explanation, and it is what the 2026-08-31 report described.
- **The live round's type is changed by the PLAYER, on the scoring screen.**
  Owner decision 2026-08-31, after measuring: NO coach surface anywhere lists
  or links an in-progress round — all four coach-facing reads in
  `dashboard-data.ts` filter `.eq('status','completed')`, and every
  `in_progress` read in `golf.ts` is player-scoped. Letting a coach open one
  was therefore reachable only by typing a URL, and widened what a coach can
  touch for no gain; it was reverted the same day. The editor now renders on
  `/golf/dashboard/rounds/continue/[id]`, which already scopes its round to
  `player.id`, so it is always the player's own.
  - Constructed by the server component and passed into `ContinueRoundClient`
    as a presentation slot in its inset-aware resume header. The editor still
    owns its independent state; scoring, autosave and recovery do not own it.
  - Player rules apply: only qualifiers the player is already ENTERED in,
    because RLS makes entry creation coach-only.
- **A round re-typed mid-play must still submit.** Saving calls
  `router.refresh()`, which re-runs the page and rebuilds `setupData` — so the
  qualifier identity the submit path reads is the one just written. But a
  client that loaded EARLIER still carries the old value, and the submit path
  used to answer that with *"not a qualifier round. Ask a coach to update its
  type"* — for a change the player had just made themselves, on a round they
  could then no longer submit. The stale value is now DROPPED, not used to
  refuse: a client still cannot reclassify through submit, which was the
  protection that branch existed for.
- **An unfinished round has to be reachable to be re-typed.** The round detail
  page redirected every `in_progress` round to the scoring screen before
  access was even resolved, so the round-type editor did not exist for live
  rounds on any surface. With the guard also refusing them, the operation was
  blocked at both ends at once and fixing only the guard would have changed
  nothing visible. A player still goes to scoring — they want to resume — but
  a coach gets the detail page.
- **Submission completes a re-typed round as if it had started that way.** The
  submit path treats the PERSISTED round as authoritative for its qualifier
  identity (`effectiveRoundType`/`effectiveQualifierId` are overwritten from
  the stored row), so a round moved into a qualifier while in progress
  validates, claims its slot, and refreshes the standings on completion. No
  extra step is needed at completion time.
- **Moving a round between qualifiers leaves stored totals stale unless they
  are refreshed.** `get_qualifier_leaderboard` recomputes live from
  `golf_rounds`, so a coach's leaderboard is always right; but
  `golf_qualifier_entries` ALSO carries `score` / `total_score` /
  `total_to_par` / `rounds_completed`, and `getPlayerQualifiers` renders the
  player's own card from those. Submitting was the only thing that refreshed
  them, which was sufficient only while a round's qualifier identity was fixed
  at creation. `updateRoundType` now refreshes both sides of a move via
  `updateQualifierEntryStats` (`src/lib/golf/qualifier-standings.ts`, shared
  with the submit path). Do NOT reach for `public.update_qualifier_leaderboard`
  for this: it computes the same thing but is not SECURITY DEFINER, so it
  writes under the caller's RLS and a player-session call silently matches no
  row — and measured 2026-08-31 nothing in the repo or the database called it,
  no trigger being wired to it.

## UI Contract

- New round, continue round, review, loading, error, and recovery routes must
  all be usable on mobile.
- Draft/recovery screens must clearly distinguish recoverable local/session
  state from submitted server state.
- Submission should make progress and failure states visible enough to prevent
  duplicate or uncertain submits.
- Empty states should say whether the player has no rounds, no unfinished
  rounds, or no review yet.
- Continue Round uses the shared Fairway mobile header, scorecard controls,
  buttons, and recovery modal. Its save-and-exit action is secondary; the live
  shot/complete control is the only primary action in the thumb zone.
- The confirmed-course scorecard editor (`FairwayHoleConfig`) follows the
  9/18 and Front/Back controls that sit above it on the same screen: a change
  to the seeded baseline re-seeds the editable holes (compared by content, so
  the player's own par/yardage edits survive ordinary re-renders), and Start
  round saves exactly the holes on screen. Before 2026-09-01 the editor seeded
  once on mount, so "9 holes · Front 9" tapped after the course was confirmed
  still started an 18-hole round (Shenandoah field report).
- A tee picked from the course library survives a document reload before the
  round exists on the server. `handleTeePick` writes the `TeeRoundDefaults` to
  `src/lib/golf/new-round-pick-cache.ts` (localStorage, per player, 12 h TTL);
  on mount, the auto-open effect restores it through the same handler instead
  of reopening the picker, and the record is dropped once `persistRoundStart`
  succeeds or the player clears the cloud pick. Before 2026-09-17 a reload at
  the setup stage (WKWebView content-process kill, stale-asset recovery)
  remounted an empty form and auto-opened the picker — "it loaded, then reset
  to the course screen" with no message (UNCW, Oviinbyrd GC). Rounds with
  shots are still owned by the emergency-save / recovery path, not this cache.
- Any golf team member, coach or player, can set the photo of any course from
  round setup (owner decision 2026-10-16). `attachCourseImage` uploads to the
  public `course-images` bucket, then `setCourseImageUrl` calls the
  `golf_set_course_image` RPC (SECURITY DEFINER; it checks active team
  membership, coach or super admin, that the URL is in this course's folder, and
  that the course is not soft-deleted, then writes only `image_url`, the
  last-edited columns and a `golf_course_edit_history` row). Players are still
  refused every other `golf_courses` write: the UPDATE policy was not widened.
  If the RPC is missing (PGRST202 or 42883, code deployed before the migration),
  `setCourseImageUrl` logs a warning and falls back to the old coach-only
  `updateCourse` path. `removeCourseImage` stays coach-only. Before this, a
  player's photo went through `updateCourse` and its coach gate, so the upload
  succeeded and the photo silently never landed.
- A round-start failure is shown beside the control that started the round.
  On the confirmed-course path that control is `FairwayHoleConfig`'s own
  "Start round" dock, so the parent's error travels down as `submitError`
  (rendered directly above the dock, scrolled into view) and `submitting`
  disables/relabels the dock while `persistRoundStart` runs. Before
  2026-09-17 the notice rendered above the 18-hole scorecard — off-screen on
  a phone — so any start failure read as "it tries to load, then resets, no
  error" (UNCW, Oviinbyrd GC). Every start failure is also reported through
  `logError` (`component: NewRoundClient`, `action: round start`, `reason`
  offline / server_rejected / transport, with `navigatorOnLine` and the
  health-probe state) so a start that never reaches the server is visible in
  `error_logs`. A `server_rejected` report also carries `serverErrorCode` (the
  Postgres code, or `exception`) and `serverTraceId`: `savePartialRound`'s
  database and unexpected-error failures return `failure: { code, traceId }`
  beside the unchanged generic `error`, and each of those branches writes the
  same id to its server log row as `helmTraceId`, so the client report joins
  the row that holds the cause (2026-10-22, Bridge rel:5a4785bd / 9a6618a3).
  Only the code and the opaque id reach the client. The offline gate refuses only when `navigator.onLine` is false
  AND the last `/api/health` probe failed (`connectionStatus.isConnected`;
  `isOnline` merely mirrors `navigator.onLine`) — WKWebView's
  `navigator.onLine` alone is not trusted.
- A route's `loading.tsx` reserves the page's paint at t=0 — for a
  `'use client'` page holding its own `loading` state that is that
  component's loading branch, not its settled layout. A route whose
  `page.tsx` is a pure `permanentRedirect` shim renders `bg-canvas` only:
  no geometry, and no real `<h1>` for a screen that never mounts.
  Reference implementation: `dashboard/alerts/loading.tsx`.

## Known Risk Areas

- **Golf player round and shot history is an owner-level absolute constraint:
  never deletable outside the two protected write paths**
  (`submit_round_atomic`/`save_partial_round_atomic`, both `SECURITY DEFINER`
  and self-checking `player_id`; or the player-scoped JS fallback authorized by
  the player's own delete policies). A confirmed 2026-08-19 defect let any
  `assistant_coach` (not just the head coach) delete a team's entire round/shot
  history through three role-blind DELETE policies — closed by
  `memory/incidents/golf_round_lifecycle/INC-2026-08-19-assistant-coach-cascade-delete-round-history.md`.
  Any new DELETE/ALL policy on `golf_rounds`/`golf_shots`/`golf_holes`/
  `golf_round_reviews` must use `is_golf_team_head_coach()`, never the
  existence-only `is_golf_team_coach()` — see
  `memory/context/engineering-methodology.md`'s Row-Level Security section for
  the verification technique. A decrease in `golf_rounds`, `golf_shots`,
  `golf_holes`, `golf_players` or `golf_round_reviews` row counts is this class
  of incident recurring, not a discrepancy.
- Race conditions between save draft, submit, and recovery.
- Undo, edit, and delete actions share a local single-flight guard. If the
  authorized server lookup confirms a shot is already absent, Undo and Delete
  (where removal IS the intent) reconcile only their stale local reference
  instead of replaying a destructive delete or leaving the active round
  blocked. Edit (2026-09-02, B1) is deliberately different: the same
  server-confirmed-absent signal on an EDIT means the point-update path
  cannot find the shot by its (rotated) id, not that the shot itself is gone —
  the edit is applied to local history and persisted through a full-snapshot
  save instead of being reconciled away. See `memory/features/shot-tracking.md`.
- Background round-status polling is advisory for TRANSPORT failures — it
  never decides whether a player can save, continue, or recover a committed
  round on a transient outage, retrying without a player-facing alarm and
  reporting only a sustained failure once. As of 2026-09-02 (B2) it is NOT
  merely advisory for a STALENESS result: it can now block further writes on
  the active round (see the multi-device business rule above), the same way
  an explicit save `conflict` does — a stale device must never overwrite
  newer server holes, whether the staleness was noticed by a poll or a save.
  Three consecutive “Round not found or was deleted” responses pause the
  background poll; returning to the page retries it. This does not delete the
  local scorecard, change the lock token, or disable save and recovery. Other
  failures continue to retry with backoff.
- Discarding a round races any save already in flight for the same id
  (2026-09-02, C1): a `round_missing` answer that landed after the delete
  used to re-create the round. Both round screens now refuse to drop the id
  or re-create once `handleDeleteRound` has marked the round discarded. See
  `memory/features/shot-tracking.md`.
- A qualifier the coach closes between scoring and submit (2026-09-02, C3)
  leaves the round `in_progress` — `submit_round_atomic` refuses before any
  write — so the round screens no longer read that refusal as "round already
  completed"; they offer reclassify-to-practice (`updateRoundType`, whose
  RPC has accepted an `in_progress` round since migration `20260830120000`)
  as the way out instead of a retry that cannot succeed.
- Open from the same pass, none started: C2 (the v1 offline drain's
  unattended auto-submit, and a staleness compare before recovery
  re-submits), C4 (recovery-snapshot equivalence normalisation — its spec is
  committed and skipped, the fix is unwritten), the B7 correction path
  above, and the submit trigger fan-out (migration D).
- Bad route revalidation after acknowledgement or player feedback.
- Hook-order or hydration issues in round-entry and review screens.
- Schema replay drift in Supabase migrations touching round/shot/review tables.
- Stats cache mismatch after edits or recomputation.
- Lifecycle migrations that introduce a completed-round guard can strand older
  direct writers unless their compatible RPC path and regression tests ship in
  the same release.
- The post-round AI recap (`round-recap.ts`) must be handed the player's own
  first name (`golf_players.first_name`, cleaned by `promptSafeName`, falling
  back to "the player") both as a fact and in the third-person rule. Until
  2026-09-02 the prompt named nobody and offered "Nick" as an example, and the
  model copied the example into a Shenandoah player's stored recap.
- (2026-09-28, OD-03) `generateRoundRecap` returns no recap for an `is_test`
  round (no LLM call, no write), and does not serve a recap already stored on
  one. The recap's season comparison ("N strokes below the season average",
  "sets a new low") no longer reads `golf_player_stats_cache`, whose trigger
  counts `is_test` and implausible rounds (it held best_round 37 for a player
  whose real best is 69). `src/lib/golf/recap-season-context.ts` builds it from
  the player's OTHER countable, non-test rounds (the recapped round is left out
  of its own baseline), and makes no comparison at all when the recapped round
  is itself not countable. The page still renders a stored `ai_recap` directly;
  clearing the three recaps already written on test rounds is an owner-run SQL.
- (2026-09-23, UI/UX audit DATA-04) The round detail page no longer calls
  `generateRoundRecap` during Server Component render. It reads the persisted
  `golf_rounds.ai_recap` and passes `recapPending` (completed round, no recap)
  to `FairwayRoundDetail`, whose `useDeferredRoundRecap` hook calls the action
  once after mount (ref-guarded per round id, `revalidate` off) and shows a
  short skeleton until the recap arrives. A render or RSC prefetch therefore
  never spends an LLM call or writes the recap/provenance rows; the first real
  viewer still triggers generation, so the product behavior is unchanged.
- (2026-09-23, Package 8) `round-recap.ts` now takes a per-round, per-revision
  single-flight lock BEFORE the LLM call, gated behind
  `coachhelm_recap_single_flight_lock` (default off — with the flag off,
  behavior is byte-for-byte what it was before, only migration
  `20260923080000`'s cheap `ai_recap IS NULL` guard applies). Migration
  `20260923100000` adds `golf_round_recap_locks` — composite PK `(round_id,
  revision, kind)`, `holder_token`, `expires_at` — plus
  `claim_round_recap_lock`/
  `release_round_recap_lock` (service-role only, zero authenticated access —
  unlike `golf_round_recap_provenance`, which authenticated may read). No
  "recap revision" concept exists anywhere in this codebase today (checked
  `golf_rounds`' own columns and v2 insights' unrelated `evidenceRevisionKey`
  maturation mechanism); the lock hardcodes `ROUND_RECAP_LOCK_REVISION = 1`
  with the revision column present in the schema ahead of that need, for a
  future regenerate flow. The claim is an atomic lease-table `INSERT ... ON
  CONFLICT ... WHERE expires_at < now() RETURNING`, not
  `pg_advisory_xact_lock`, because the LLM call spans a network round-trip
  outside any one short DB transaction — same reasoning as
  `20260821043500_single_flight_round_submit.sql`'s `FOR UPDATE NOWAIT`. A
  losing caller polls briefly (`RECAP_LOCK_WAIT_MS`) for the winner's
  persisted result before trying one reclaim (covers a crashed holder) and
  otherwise fails closed — no LLM call, and deliberately no deterministic
  persist either, since persisting would win the RPC's own `ai_recap IS NULL`
  race against a winner still genuinely in flight, discarding its paid LLM
  call. The migration is NOT applied as of this entry; it ships in the PR for
  review.
- (2026-09-23, same PR as Package 8) The lock table was generalized in place
  — before this landed as a separate PR — to an explicit `kind` column
  (`'recap' | 'round_review_narrative'`) folded into the primary key, so a
  second feature (round-review narrative, below) can share the same lease
  table without colliding with a live recap lock on the same `(round_id,
  revision)`. `claim_round_recap_lock`/`release_round_recap_lock` both take
  `kind` as a required argument now. The claim/release/wait helpers moved
  OUT of `round-recap.ts` (a `'use server'` file, where every export becomes
  a client-callable endpoint) into a shared server-only lib module that both
  `round-recap.ts` and the new `round-review-narrative.ts` action import —
  the module itself is not `'use server'`. A loser polling for the other
  kind's result must never read the wrong column: the narrative loser polls
  only `golf_round_reviews.ai_narrative`, never `golf_rounds.ai_recap`, and
  vice versa. Migration `20260923110000` (originally a separate file for the
  narrative's own schema additions) was deleted and folded into
  `20260923100000` in place, so the lock generalization and the narrative's
  `ai_narrative` column apply atomically — no window where one is applied
  without the other.
- (2026-09-23) New surface: `getRoundReviewNarrative`
  (`round-review-narrative.ts`),
  a lazily-generated 3-5 sentence LLM paragraph for the Round Review page,
  cached on `golf_round_reviews.ai_narrative` (added in the same
  `20260923100000` migration). Gated end-to-end behind
  `coachhelm_round_review_narrative` (default off) — the flag is checked
  FIRST, before any DB read, RPC, or LLM call, so flag-off is truly zero
  cost. Uses task key `round_review_narrative` (Haiku tier,
  `FALLBACK_PRIORITY` 4) in
  `src/lib/coachhelm/v3/llm/round-review-narrative.ts`,
  deliberately its own composer rather than reusing `composeRoundReview`
  (task `round_review`), which is an ephemeral 80-150 word surface that is
  never persisted — the two must stay independently tunable. Never
  overwrites a published or coach-annotated review: "coach-annotated" means
  `coach_notes` OR `coach_feedback_text` OR `coach_rating` is set —
  deliberately NOT `coach_viewed_at` (a coach merely opening the review must
  not freeze it). The guard is enforced in the persisting UPDATE's own WHERE
  clause (`ai_narrative IS NULL AND status <> 'published' AND those three are
  null`), not just an earlier read, so a race with a coach annotating a
  moment later still can't overwrite; a 0-row UPDATE re-reads the actual
  stored `ai_narrative` rather than trusting the caller's own (possibly
  discarded) generated text. NULL-status trap: Postgres `<>` never matches
  NULL, so the WHERE uses `.or('status.is.null,status.neq.published')` and
  the read-guard uses a plain `=== 'published'` check (never `!==`) —
  otherwise every NULL-status row would be silently excluded from ever
  generating. Billing follows the DS-44 pattern also used by `round-recap.ts`:
  `resolveBillingCoachId` (a deliberately separate, unshared copy) resolves
  the player's active team's primary coach; when none is on file, the LLM
  call is skipped outright (never call `compose()` with `coach_id: null`,
  which would bypass the budget gate = unmetered spend) and the deterministic
  template fallback is used directly. RLS note: `golf_round_reviews`'s
  existing RLS lets the owning player UPDATE their own row directly, so a
  player could in principle write `ai_narrative` themselves via PostgREST —
  no worse than the `summary`/`coach_notes` columns already on that row
  today; this server action is the only code path that sets `ai_narrative`
  from a real generation. On the Round Review page, `buildNarrative()`
  (`buildReviewViewModel.ts`) gained a new top-priority tier: a
  non-empty `ai_narrative` wins over the existing `v2Body` / persisted
  composed body / `v1Summary` fallback chain. Flag off, or no narrative
  generated yet, falls through to prior behavior unchanged.
- `generateAndStoreRoundReview` (`round-review-system.ts`) returns a typed,
  additive `code` on every failure (`unauthenticated | unauthorized |
  round_not_found | round_not_completed | db_error | save_failed |
  unknown`), alongside the existing free-text `error` — see
  `memory/features/coachhelm-ai.md`'s N13-companion entry for the full
  rationale. The `golf_shots`/`golf_holes` reads inside the compute now
  check `error`: previously an unchecked failure there fell back to an empty
  array and the compute proceeded to a SUCCESSFUL upsert
  (`ignoreDuplicates: false`), which could silently overwrite a good
  existing review with empty content while reporting `success: true`.

## Tests To Prefer

- Unit tests for schemas and calculation helpers.
- Action tests for draft, submit, feedback, and revalidation behavior.
- RLS tests for round and shot ownership.
- Regression coverage for every explicit completed-round write capability and
  a migration replay/RLS suite for its grants and security boundary.
- Playwright smoke for new round, continue round, submit/review, and mobile
  recovery.
- `src/app/golf/actions/__tests__/round-review-error-codes.test.ts` — typed
  failure codes and error logging for `generateAndStoreRoundReview`'s
  compute path (2026-09-23).

## iOS shell presentation (added 2026-08-26)

The round chrome owns the iOS status-bar zone: the Capacitor WKWebView is
edge-to-edge (`contentInset: 'never'`), so `FairwayScorecardHeader`'s sticky
bar owns `env(safe-area-inset-top)` as padding for New Round or a sticky
offset below Continue Round's inset-aware context (the published
`--scorecard-height` includes the inset in both modes), and both
`FairwayNewRoundEntry` step wrappers plus `FairwayCoursePicker`'s floating
Close fold the inset into their top offsets. Off-iOS these resolve to the
prior paddings (env() = 0). No lifecycle, autosave, or navigation semantics
changed. Context: docs/audits/IOS_PREMIUM_NATIVE_AUDIT_2026-08-25.md
(F-SAFEAREA-02/03/04); change ledger entry of the same date.

Addendum (same date, live owner QA): the shared `Segmented` control — used
across round entry (front/back nine, 9/18 holes) — gained a dark-scope
accent-green selected thumb and full-contrast inactive labels
(`src/components/fairway/controls/segmented.tsx`); light mode unchanged.
The push pre-prompt sheet (`PushPermissionSoftAsk.tsx`) moved off retired
`warm-*` text tokens that rendered unreadable in dark scope. The new-round hole
editor's par chips fire the selection detent as of the same date (§32 gap closed
by live bridge-log QA).

## Related Docs

- `memory/context/golfhelm-features.md`
- `memory/context/golfhelm-database.md`
- `docs/features/SHOT_TRACKING_DATA_FLOW.md`
- `docs/features/SHOT_TRACKING_VERIFICATION.md`
- `https://github.com/njrini99-code/helmv3/blob/docs-attic-2026-09/docs/archive/2026-07/ROUND_REVIEW_ACCURACY_REPORT.md`
- `docs/archive/v3/v3-testing-standards.md`

## iOS shell chrome (updated 2026-08-26)

Round entry and tracking chrome are safe-area-native in the Capacitor shell:
`FairwayScorecardHeader` accounts for `env(safe-area-inset-top)` through
padding or its resumed-round sticky offset (publishing `--scorecard-height`
inclusive of the inset), both `FairwayNewRoundEntry`
step wrappers fold the inset into top padding, and the course-picker close
control sits below the status bar. The shared `Segmented` control renders an
accent-green selected thumb in dark scope. Presentation layer only — no
lifecycle contract change. Ledger: the round-lifecycle file under
`memory/ledgers/changes/`
(2026-08-26 entries); evidence: `~/helm-archive/design-screenshots/docs/archive/audits-2026-08/evidence/ios-premium-2026-08-25/`
(course picker, tee step, setup band, and scorecard header captures).

### Course picker viewport repair (2026-09-08)

The course/tee picker now applies top and bottom safe-area insets to its single
vertical scroll owner, not only the floating Close button. Its full-screen
surface hides the partial-sheet handle and reduces its available height with
the keyboard inset. Choosing a course scrolls the tee stage to the top; stage
transitions overlap briefly instead of waiting through an empty frame. Tee
cards do not introduce a second vertical scroller. Course, tee and round data
operations are unchanged.

Long course names wrap within the reserved close-button lane; both back and
close controls have 44px touch targets. Safe-area regression coverage is in
`e2e/golf-critical-paths.spec.ts` and only inspects the picker without starting
a round.

New-round completion shows a fixed, non-blocking loading status while its
summary/submit chunks
load. The summary remains mounted after its first finish attempt so closing can
complete the shared
sheet exit. Round-detail distribution segments keep their final layout widths
and reveal with
transforms.

### Continue Round header ownership (2026-09-08)

The resume context and round-type editor share one header below the status-bar
inset. The scorecard uses that inset as its sticky top offset, without adding
a second blank padding band. Its published offset includes the inset for
offline banners and desktop context. New Round still owns its inset inside
the scorecard. The tracking wrapper clips horizontal overflow without becoming
a vertical scroll container, and Continue Round avoids an ancestor transform
that would trap fixed status-bar chrome. Scores and save behavior are unchanged.
The completed-round Submit banner lives inside this same measured scorecard
chrome so it remains reachable while scrolling. A ResizeObserver updates the
published offset when the banner or save status changes height. The route
loading placeholder reserves the same inset, context, and editor order.

## Discard is final on every device (2026-10-31)

- Deleting an in-progress round writes a tombstone with the round, its holes
  and its shots (the discards table and trigger of `20261031141000`). The
  player reads their own rows; nobody writes them but the trigger.
- A save or submit whose round id is gone and tombstoned answers
  `round_discarded` (not `round_missing`), so no device re-creates it; the
  round hooks then mark it discarded locally and stop saving it.
- A failed tombstone read keeps the old `round_missing` path.
