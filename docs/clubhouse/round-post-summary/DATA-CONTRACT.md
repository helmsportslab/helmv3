# Data contract and wiring

Repo `njrini99-code/helmv3` at `e0684910`. **Exists** means the code is there
today and is reused as is. **New** means code or a read to add. No migrations
are needed for the first version (see "Season average" for the one place a
column would help later).

## 1. The post itself (exists, unchanged)

`RoundCompleteSheet` in `src/clubhouse/screens/rounds/track/round-sheets.tsx`
calls `onSubmit`, which calls `s.current.submit(stats)` on the round session
(`handleRoundSubmit` in `src/lib/golf/round-session/use-new-round-session.ts`,
guarded by `isSubmittingRef`).

That calls the server action `submitGolfRoundComprehensive` in
`src/app/golf/actions/round-submit.ts`.

What the post **waits for** (blocking):

1. RPC `submit_round_atomic`: the round and its shots.
2. `updateQualifierEntryStats`: the qualifier entry, when the round is a
   qualifier round.

What runs **after** the response, inside `after()` (non-blocking):

- Stats cache rebuild via `invalidateOnRoundComplete` (writes
  `golf_player_stats_cache`, including `scoring_average`).
- CoachHelm round analysis.
- `revalidatePath` calls and the coach push notification (fire and forget).

The recap is **not** written during posting. `useRoundRecap`
(`src/clubhouse/screens/rounds/use-round-recap.ts`) calls `generateRoundRecap`
when the review opens.

So the button's Posted state maps exactly to the action resolving with a
`completedRoundId`. Nothing about posting moves.

## 2. Client state the new button reads

From the session (exists):

| Field | Used for |
| --- | --- |
| `session.submitting` | Posting |
| `session.completedRoundId` | Posted |
| `session.error` (and `!session.qualifierClosed`) | Didn't post, with its message |
| `submitRetry` / `submitGoBack` | Try again / Back to 18 |
| slow timer at `SUBMIT_SLOW_MS` (15 s) in `RoundRuntime.tsx` | Slow |

**New:** an `offlineQueued` flag on the session. Today, offline at submit goes
through the failure path: `persistFailedSubmission` writes the round to
IndexedDB with `submissionIntent: 'submit'` and a `terminalSubmission` payload
(plus the `emergencySave` localStorage copy). The button needs to tell "failed
with signal" from "saved, no signal". Set `offlineQueued = true` when the submit
is refused because `!navigator.onLine && !connectionStatus.isConnected` (the
same WKWebView-safe test the start path uses) and `persistFailedSubmission`
resolved.

## 3. Dropping the two boxes (new)

In `src/clubhouse/screens/rounds/entry/RoundRuntime.tsx`:

- `overlayOpen` (line ~125), its state and `SubmitOverlay` are removed. No flag:
  the new flow replaces the old one.
- `RoundCompleteSheet` gets a new `postState: 'ready' | 'posting' | 'posted' |
  'slow' | 'failed' | 'offline'` prop, built from the same expression as
  `overlayState` (line ~129) plus `slow` and `offlineQueued`, and a `results`
  prop (below). It renders the button and note slot from STATES.md.
- The `completedRoundId` effect (lines ~273–313) keeps `hapticPrepare('posted')`
  / `haptic('posted')`, `invalidatePrefetchTabs()` and `fetchAhead(router,
  href)`. The open timer changes from `POSTED_OPEN_MS` (2500) to **1300 ms**,
  and instead of `chPushTo(document.querySelector('.ch-rt-subm'), …)` it adds a
  `grow` class to the sheet and calls `router.replace(href)` when the grow
  transition ends (620 ms). The review route is already prefetched by
  `fetchAhead`, so the replace lands under a full-screen sheet with the same
  background and the swap is invisible.
- `REVIEW_STUCK_MS` (4 s) fallback stays: if the route hasn't committed, the
  sheet shrinks back and the button shows Posted with an "Open review" link.
- `JUST_SUBMITTED` (`?just=submitted`) stays the marker for "first open after
  posting". The review reads it through `card/just-submitted.ts` (exists) to
  decide arrival vs settled.

## 4. The three result lines

| Line | Source | Status |
| --- | --- | --- |
| "{68} saved to your rounds" | `postedScore(card)` (already passed to `SubmitOverlay` as `score`) | Exists |
| "Round {n} of the {qualifier}" | `setupData.roundType === 'qualifier'`, `selectedRoundNumber`, qualifier name from the session's qualifier list | Exists in the session; new prop |
| "{Coach} can see it now" | Coach display name for the player's team | **New**: `SubmitOverlay` is called with `coach={null}` today, so this line has never shown. Read the head coach's display name with the team (one select on the team's staff, cached with the session start). Fall back to "Your coach" when a coach exists but has no name; drop the line with no coach. |

Only show lines that are true after the action resolves. A resolved action does
not prove the qualifier update worked: `submitGolfRoundComprehensive` catches a
failure in `updateQualifierEntryStats` (around line 1493), logs a warning and
still returns success. **New:** the action returns `qualifierStatsUpdated:
boolean` (true only when that call completed without throwing; omitted when the
round is not a qualifier round). The round stays posted either way. Show the
qualifier line only when it is true. When it is false, leave the line out and
start the summary's qualifier row in its loading state, so it reads the
standings itself and lands or shows Try again.

## 5. Summary rows

### Qualifier place before and after (new read)

`getQualifierLeaderboard` in `src/app/golf/actions/qualifier-actions.ts`
(exists) returns the board for a qualifier. The review doesn't call it today.

- **After**: call `getQualifierLeaderboard(qualifierId)` from the review loader
  when the round is a qualifier round, and take the player's row (place, field
  size, rounds counted).
- **Before**: the board without this round. Two ways, pick in OPEN-DECISIONS #2:
  - (a, recommended) Snapshot the player's place in the session when the Round
    complete sheet opens (one call to the same action, in the background, while
    the player is checking the card). Pass it through to the review with the
    `just=submitted` state. Works for the first open, which is the only time the
    roll plays. Revisits show "after" with the movement text if the snapshot is
    still in session storage, otherwise just the place.
  - (b) Compute "before" on the server by ranking the field with this round's
    entry removed. Correct on every visit, more server work.
- Both reads are of data that exists after the blocking post, so the row is
  ready at open. No loading state.

### Season average and change (new read, waits for stats)

`golf_player_stats_cache.scoring_average` is rebuilt in `after()` by
`invalidateOnRoundComplete`, so it is stale for a moment after the post.

- **Before**: read `scoring_average` when the Round complete sheet opens (same
  moment as the qualifier snapshot) and carry it with the post.
- **After**: the review polls the cache row (or the existing stats loader,
  `getPlayerStatsDashboardCritical`) every 1.5 s for up to 12 s until its
  updated timestamp is later than the round's `completed_at`. Then show the new
  value and `after − before`.
- Timeout → "Couldn't update yet. Try again". Try again re-reads once; it does
  not re-run the rebuild. If the rebuild genuinely failed, the next post or the
  nightly job fixes it, which is today's behavior.
- Rounds that don't count toward the average (the cache's countable-round rules,
  `20260924120000_golf_countable_round_stats_cache.sql`) leave the row out. Use
  the same predicate the cache uses so the row never promises a change that
  won't come.
- Later, optional: return `scoring_average_before` from
  `submitGolfRoundComprehensive` so "before" comes from the server. No migration
  either way.

### Coach row

Same coach name read as the result line.

### Round read (exists, new visible states)

`useRoundRecap(roundId, stored, pending)` returns `string | null` and swallows
failure (`chReport`, severity low). **New**: return `{ text, status: 'writing' |
'ready' | 'failed' }` and a `retry()` that clears `askedFor` and calls
`generateRoundRecap` again. The action is idempotent and single-flight, so retry
is safe. Add the 20 s "still reading" timeout in the hook.

### Score, record chips, tiles, scorecard

All exist (`RoundReview.tsx`, `RecordChips.tsx`, `CarriedRoundHero.tsx`). Only
the arrival motion is new, gated on `just=submitted`.

## 6. Offline auto-post (exists, needs a visible state)

Checked in code, not on a device:

- Offline or failed submit → `persistFailedSubmission` stores the round in
  IndexedDB with `submissionIntent: 'submit'` and a `terminalSubmission`
  payload.
- `src/lib/offline/sync-engine.ts` listens for `online`, runs every 30 s, and
  for rounds with `submissionIntent === 'submit'` posts them from
  `terminalSubmission` (around line 715). So **posting by itself when signal
  returns already exists**.
- **New**: when the sync engine's `onItemSynced('round', …)` fires for a
  terminal submission, show the "Your {68} at {Finley GC} posted." toast through
  `OfflineSync.tsx`, and delete the session's `offlineQueued` copy.
- **To verify before shipping**: that a round queued this way also runs
  `updateQualifierEntryStats` (it goes through the same action, so it should),
  and that `navigator.onLine` on WKWebView fires `online` reliably; if not, the
  30 s interval still catches it.

## 7. Analytics

Reuse today's submit events. Add `round_post_v2_shown`,
`round_post_v2_summary_row_failed` with `{ row: 'average' | 'read' }`, and
`round_post_v2_retry` with `{ row }`.

## Summary of new work

1. Button and note slot states on `RoundCompleteSheet`; `SubmitOverlay` removed.
2. 1.3 s hold and sheet grow in place of the 2.5 s box and `chPushTo`.
3. `qualifierStatsUpdated` on the submit result; qualifier line only when true.
4. `offlineQueued` on the session and the "posted" toast from the sync engine.
5. Coach name read.
6. Qualifier place before (snapshot) and after (`getQualifierLeaderboard`).
7. Season average before (snapshot) and after (poll the cache).
8. `useRoundRecap` status and retry.
9. Summary arrival motion gated on `just=submitted`.
