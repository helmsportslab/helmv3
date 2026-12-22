# Feature: Qualifiers
<!-- schema-drift-absent: golf_qualifier_db_hardening, golf_qualifier_selection_reasons, golf_qualifier_score_corrections, golf_qualifier_entry_reasons, golf_qualifier_entrant_names, golf_qualifier_board_rounds, golf_teammate_reads_narrow -->

## Status

- active

## Current State

Clubhouse course/tee picker loading regions use status semantics with their
existing accessible loading labels. The [popup audit](../../docs/clubhouse/POPUP_AUDIT.md)
records this accessibility repair; course selection and writes are unchanged.

Qualifiers are multi-round golf team qualification events. Coaches create qualifier events and entries, players submit linked rounds, and leaderboards aggregate scores, ties, totals, and completion progress.

There are three user surfaces:

- Coach/team qualifier list, creation, detail, and leaderboard.
- Player "My Qualifiers" view for entered qualifiers.
- CoachHelm V3 qualifying surfaces for more intelligence-oriented standing/board views.

The routes render the Clubhouse screens, the only coach and player UI since
Fairway retired on 2026-11-14 (see "Clubhouse surfaces" below). "My
qualifiers" is a `next.config.mjs` redirect to Qualifiers.

## Primary Entry Points

### Routes

- `src/app/golf/(dashboard)/dashboard/qualifiers/page.tsx`
- `src/app/golf/(dashboard)/dashboard/qualifiers/new/page.tsx`
- `src/app/golf/(dashboard)/dashboard/qualifiers/[id]/page.tsx`
- `src/app/golf/(dashboard)/dashboard/qualifiers/[id]/edit/page.tsx`
- `src/app/golf/(dashboard)/dashboard/my-qualifiers/page.tsx` (was removed with Fairway, 2026-11-14)
- `src/app/golf/(dashboard)/dashboard/coachhelm/qualifying/**`

### Components

- `src/components/golf/qualifiers/**`
- `src/components/golf/coachhelm/v3/QualifyingBoard/**`
- src/components/fairway/pages/qualifiers/FairwayQualifiers.tsx (was removed with Fairway, 2026-11-14)
- src/components/fairway/pages/qualifiers/QualifierRoundSegments.tsx (was removed with Fairway, 2026-11-14)
- src/components/fairway/pages/qualifiers/FairwayQualifierDetail.tsx (was removed with Fairway, 2026-11-14)
- src/components/fairway/pages/qualifiers/FairwayQualifierLeaderboard.tsx (was removed with Fairway, 2026-11-14)
- src/components/fairway/pages/qualifiers/qualifier-season.ts (was removed with Fairway, 2026-11-14)
- src/components/fairway/pages/qualifiers/FairwayQualifierFieldStats.tsx (was removed with Fairway, 2026-11-14)
- src/components/fairway/pages/qualifiers/qualifier-stats.ts (was removed with Fairway, 2026-11-14)
- src/components/fairway/pages/my-qualifiers/FairwayMyQualifiers.tsx (was removed with Fairway, 2026-11-14)
- Clubhouse: `src/clubhouse/screens/qualifiers/**`, loader
  `src/clubhouse/data/qualifiers.ts`, route `src/clubhouse/routes/qualifiers.tsx`

### Actions And Engine Code

- `src/app/golf/actions/qualifier-actions.ts` (split out of the former `golf.ts`)
- `src/app/golf/actions/v3/qualifying.ts`
- `src/app/golf/actions/qualifier-setup.ts` (squad size and entrants, D-32)
- `src/lib/coachhelm/v3/qualifying/**`

## Core Data

- `golf_qualifiers`
- `golf_qualifier_entries`
- `golf_rounds.qualifier_id`
- `golf_shots` and `golf_holes` through linked round submission.

Use `docs/generated/database/COLUMNS.md` for exact columns.

## Data Flow

```txt
Coach creates qualifier
  -> createGolfQualifier()
  -> INSERT golf_qualifiers
  -> INSERT golf_qualifier_entries

Player enters a qualifier round
  -> rounds/new with qualifier context
  -> savePartialRound() establishes an in-progress parent with qualifier identity
  -> submitGolfRoundComprehensive() resolves that persisted identity before
     validating or writing the completed scorecard
  -> WRITE golf_rounds.qualifier_id / qualifier_round_number (never clear or
     retarget a started round from stale browser recovery data)
  -> WRITE golf_holes and golf_shots
  -> updateQualifierEntryStats() reads completed linked rounds and verifies its
     privileged aggregate write affected the entrant row

Leaderboard reads qualifier (FairwayQualifierLeaderboard)
  -> useQualifierRealtime(): entries + counted golf_rounds (completed, not test)
  -> compareStandings / sameStanding (src/lib/coachhelm/v3/qualifying/ranking.ts)
  -> position, T ties, tiers and "Tie at cut"
```

## Business Rules

- Only authorized coaches should create or manage team qualifiers.
- Test qualifiers (OD-03, 2026-09-27): `golf_qualifiers.is_test = true` hides a
  QA qualifier from the team list, the coach home count, My Qualifiers and the
  new-round qualifier picker. The qualifier detail page (by id) still opens.
- Players can see qualifiers they are entered in through My Qualifiers.
- Qualifier rounds must remain normal rounds too; do not fork scoring logic.
- Leaderboard aggregation must handle ties and incomplete entries consistently.
- Round submission is the source of truth for qualifier progress; do not manually drift entry stats away from linked rounds.
- Qualifier lifecycle rejections (closed qualifier, duplicate round number,
  configured-round limit) are expected outcomes, not faults: their
  `{ success: false }` envelopes carry the stable codes `qualifier_closed`,
  `qualifier_round_already_exists`, and `qualifier_round_limit_reached`,
  which `observe-action-result.ts` classifies as handled warnings (no
  Sentry capture). Keep the codes on these envelopes when rewording the
  user-facing messages.
- Scheduled dates and end dates are calendar metadata, never an automatic
  player-entry deadline. A player can be blocked from entering only when a
  coach explicitly closes the qualifier or when the coach-configured round
  count has been reached.
- Every entry refusal must name the corrective action: resume the saved round,
  ask the coach to reopen the qualifier, or ask the coach to raise the round
  count. It must never present a generic failure or imply that a calendar date
  closed the qualifier.
- For a multi-round qualifier, players advance through the first unused
  configured slot (1 -> 2 -> 3). A recovered out-of-order historical record
  must fill its missing slot rather than skip to a new number or strand the
  player at the cap.
- A coach who can explicitly close a qualifier must be able to reopen it from
  the qualifier workspace; closing is not a one-way lockout.
- The configured `num_rounds` cap is an entry rule and must be written atomically
  with the qualifier itself. A multi-round qualifier must never be created as a
  one-round qualifier and repaired later in a best-effort follow-up write.
- A coach must explicitly acknowledge the one-round cap in the creation UI;
  missing `numRounds` is rejected by the server action rather than defaulted.
- Round-cap edits must reject, rather than coerce, a missing, fractional, or
  out-of-range value. The database also rejects a cap reduction below a
  submitted or in-progress qualifier round, regardless of the caller.
- Scheduled dates are calendar metadata, never a player-entry deadline. A
  qualifier remains open until a coach explicitly closes it. When entry is
  unavailable, the player-facing error must explain the accurate next step:
  continue a saved round, ask the coach to reopen it, or ask the coach to raise
  the configured round count.
- Past its last day (P009-D3, `endedLive`, held against `endDayFor`), an open
  qualifier, live or never started, reads "Waiting on n rounds" or "Past last
  day", never "Live" or "Upcoming", and the coach is asked to close it ("Review
  and close"; Close qualifier on the page). The close question names who is a
  round short (`missingRounds`: "Samanyu: no R3 posted"). Nothing closes on its
  own: closing stays the coach's act.
- Multi-round progression always returns the first unused configured round
  number (1 → 2 → 3). It must not use `max(completed) + 1`, because historic or
  out-of-order rows can contain a gap that should be repaired rather than
  skipped.
- An existing in-progress round's persisted qualifier identity is authoritative.
  A stale or recovered client may not remove, change, or silently overwrite its
  round type, qualifier link, or qualifier round number during final
  submission. The terminal database RPC also rejects closed qualifiers and
  duplicate numbers; only a verified legacy missing-number row may be filled.
  Continue Round presents that legacy player with only server-derived unused
  round numbers before final submit; it never guesses a result number from
  local recovery state.
- Qualifier events can feed calendar/team surfaces, so date/course changes can have downstream UI impact.
- Correcting an already completed round's type or qualifier linkage must use
  `reclassify_golf_round`; a direct `golf_rounds` update is not a permitted
  way to change completed score history.

## UI Contract

- Coach qualifier list should distinguish upcoming, in-progress, completed, and ended qualifiers.
- Player My Qualifiers should show progress, score/to-par, status, enter-round action, and leaderboard link.
- Detail views should make ties and round-by-round breakdowns inspectable.
- Display title (`qualifierDisplayName`, `qualifier-display.ts`): the part
  before a spaced em or en dash ("Fall Qualifier — Travel Team Selection"
  shows as "Fall Qualifier") on the detail masthead, the page metadata, the
  coach list and My qualifiers. Display only: the DB name, list search and
  the edit form's value and payload keep the full name.
- List page (`FairwayQualifiers`, owner 2026-09-28, no green bands): the
  hero is the live qualifier, else the next to start (never one with an
  implausible start date). One shadow card: status, display title,
  description, and label-over-value facts (dates as a compact range, rounds,
  spots, course) beside a sunken well from `xl` (above it below). The well
  reads the same feed as the detail board (`useQualifierRealtime` →
  `deriveStandings` / `fieldProgress`, rounds from the row's `num_rounds`):
  the round up next or in play (`progressHeadline`; rounds carry no dates, so
  none are shown), per-round bars (`QualifierRoundSegments`, shared with the
  detail status card), scorecards in, and the top three with golf positions
  and to-par, then "+N more". Before anyone scores it names the entered field
  ("No players entered yet" at zero); a failed read says the leaderboard has
  the latest. The hero is keyed by qualifier id, so a search that changes it
  remounts the feed. Active and concluded cards: title and status pill,
  description, facts over a hairline, and a sunken footer carrying the
  action. A card's title is its only link, stretched over the card; the
  action is decorative and follows the card's hover. A coach's hero action is
  secondary (Create qualifier is the page's one primary); a player's is the
  primary. `loading.tsx` follows the page order: header, toolbar, the hero
  with its well, the card grid. Test: `__tests__/FairwayQualifiers.list.test.tsx`.
- Standings (`deriveStandings`): the shared standings order
  (`compareStandings`: to par, strokes, more rounds, name); players level on
  to par AND strokes share the position, every tied row reads "T", and the
  next position skips (1, T2, T2, 4); cut lines count the physical order. A
  player counts once they have a completed round with a total and a to par. Under par is the only coloured
  to-par (`toParTone`: accent ink; E secondary; over par plain ink, never
  amber). Both the board and the coach round-by-round use them.
- Detail layout (owner 2026-09-27/28, no green bands): the masthead shows the
  start date only. From `xl` a main column (board, coach round-by-round,
  selections) beside a right rail (below 1280px the expanded sidebar leaves
  too little room for the board's table beside a rail): "Where it stands" (the round up next or in
  play from `num_rounds` and the feed, never from calendar events; per-round
  bars; scorecards in; the leader and margin) over the Details card (start
  date, deadline and course only when set, rounds, spots, the on-score /
  coach's-pick split, course by round, rules only when non-blank, and each
  player's rounds played as filled/hollow dots). The DOM is the reading
  order (status card, main column, details card) and the rail is placed by
  grid lines with a `1fr` second row, never CSS `order`, so a phone stacks
  status, board, the coach's modules, then details, and focus order matches
  the screen.
- The board reports its standings up once its feed has loaded
  (`onStandingsChange`; never while loading or after a failed read), so the
  rail reads the same rows with one realtime subscription. Until then the
  status card shows the server's completed-round count and the dots show a
  skeleton. A qualifier scored straight onto its entries (no linked rounds,
  e.g. 487f30a2) says it has no per-round breakdown instead of "no rounds were
  recorded". Tests: `__tests__/qualifier-display.test.ts`,
  `__tests__/FairwayQualifierDetail.layout.test.tsx`.
- The board (slice 2, no green wash): a sunken column-header row over a
  strong rule; the leader carries an ink bar; each row shows the identity
  avatar, the lineup chip (In lineup / Selected: info tone; Bubble and Tie at
  cut: warning; Not selected: neutral), rounds as "played/of", the average through the
  metric registry, the total, and the to-par as the big figure. The
  top-score line and the stronger travel cut are labelled rules. A chevron
  (44px on a phone) opens the player's panel: each round (a coach's chip opens
  the round card; unplayed rounds read "To play", or "Not played" once the
  qualifier is completed), a static trend line with the last round against
  round 1, the gap to the lead and to each drawn line ("N shots clear/back",
  "On the line"), and, for a coach only, the season average. An entry with no
  linked round cards says it has its total only.
- Season average (coach only, `qualifier-season.ts`): each entrant's other
  countable 18-hole rounds in the qualifier's calendar year
  (`aggregateCountableRounds`; status completed, not test, this qualifier's
  rounds excluded; the round count is `scoringAverageRounds`). The route page
  reads it only for a coach and sends round ids only to a coach; a failed read
  hides the line. Tests: `__tests__/FairwayQualifierLeaderboard.board.test.tsx`,
  `__tests__/qualifier-season.test.ts`.
- "The field" (`FairwayQualifierFieldStats`, `qualifier-stats.ts`), under the
  board once it has scores, for every role: tiles on sunken wells for the
  field average (with to par a round), the low round and who shot it, the
  spread first to last, and the shots across the travel cut; then each
  round's cards as dots on one to-par scale with the average marked (and the
  latest round against round 1 over the players who played both), rounds by
  to-par bucket, and who changed places after the latest round (golf
  positions, biggest moves first). The field average, spread and cut read the
  live standings; the low round and charts read the linked round cards, and
  the card says how many scorecards they leave out. A qualifier scored as
  totals gets the totals tiles and one line saying there are no round cards
  to chart. Tests: `__tests__/qualifier-stats.test.ts`,
  `__tests__/FairwayQualifierFieldStats.test.tsx`.
- Mobile qualifier views need compact cards, clear primary action, and no stacked header utility rows.
- Empty states should explain whether there are no qualifiers, no entries, or no rounds yet.
- A route's `loading.tsx` reserves the page's paint at t=0 — for a
  `'use client'` page holding its own `loading` state that is that
  component's loading branch, not its settled layout. A route whose
  `page.tsx` is a pure `permanentRedirect` shim renders `bg-canvas` only:
  no geometry, and no real `<h1>` for a screen that never mounts.
  Reference implementation: `dashboard/alerts/loading.tsx`.

- Create qualifier (`FairwayNewQualifier`, owner 2026-09-28, no green bands):
  five section cards (The basics, When it runs, Format, Travel squad,
  Players), each a sunken band over a strong rule whose heading names the
  fieldset, beside one summary panel holding the only Create button: a tray
  pinned above the tab bar on a phone, a rail pinned under the top bar from
  `md` (the coach's CoachHelm launcher owns the bottom-right corner there).
  Dates are Fairway `DatePicker` triggers, not OS date inputs (a typed
  five-digit year once reached the database): the start is required and never
  before the viewer's today (read after mount, HYD-07); the end cannot precede
  the start; the entry deadline falls between today and the start. Days
  outside are disabled, and moving the start past a set date shows that
  field's error and blocks the create. No copy says a date closes entry. The
  one-round cap stays an explicit checkbox, and raising Rounds replaces it.
  The Course field shows at every round count and still sends `courseName`;
  courses per round stay optional. The squad reads out as seats and in the
  board's words ("Top 4 on score · 1 coach's pick", never "Top 0"), and a
  smaller squad lowers the picks with it. The roster uses `PlayerIdentity`
  (with `avatar_url`) and a find box past 12 players; a failed roster read
  throws to the route error instead of showing an empty roster. A blocked
  create focuses the first problem in page order, with its message at the
  field; a server error shows beside the Create button. The payload is
  unchanged. `loading.tsx` reserves the cards, the rail and the tray. Tests:
  `__tests__/FairwayNewQualifier.submit.test.tsx`,
  `__tests__/FairwayNewQualifier.a11y.test.tsx`.
- Edit qualifier (`FairwayEditQualifier`, audit DATA-06/07, 2026-09-23): the
  save is two writes (details, then round courses). If the second write fails,
  the error says the details WERE saved and asks for another save to retry
  the courses. An empty or zero "Rounds" value blocks the save with an inline
  field error. Test: `__tests__/FairwayEditQualifier.save.test.tsx`.
  Clearing a round's course sends that round as an empty row (only when it
  had a stored course), because `setQualifierRoundCourses` keeps every round
  it is not sent; a stored empty row reads back as no course.
- Fairway live leaderboard (P009 parity, 2026-10-17): the same round set and
  order as the selection workspace and Clubhouse. A round counts when it is
  linked by `qualifier_id`, completed, not `is_test`, with a total and a
  to-par; a second round in one numbered slot counts once (first by id). The
  stored entry aggregate is never a fallback. Order is `compareStandings` (to
  par, strokes, more rounds, name); T ties need to par AND strokes level and
  every tied row carries the T (1, T2, T2, 4); players level across the last
  place on score are "Tie at cut" (Q-114), never in/out by row order. Still
  different from Clubhouse: the average counts every round, and the Bubble has
  no ⌈rounds ÷ 2⌉ gate. Test:
  src/components/fairway/pages/qualifiers/__tests__/standings-parity.test.tsx (was removed with Fairway, 2026-11-14).
- Squad size is 1 to 12 in the New form and `createGolfQualifier`'s schema,
  the database's check constraint on `golf_qualifiers.selection_slots_total` (1 to 12).

## Clubhouse surfaces

Owner decisions D-30 to D-33 (`docs/clubhouse/PROGRESS.md`); numbered states
in `docs/clubhouse/catalog/qualifiers.md` (CH-09xxx).

- Players have one Qualifiers page in Clubhouse (owner, 2026-11-11): the
  team's list with the qualifiers they are entered in first. "My qualifiers"
  is retired there, and `/golf/dashboard/my-qualifiers` redirects to
  `/golf/dashboard/qualifiers` for a coach and a player. Fairway keeps its My
  Qualifiers page.
- Players get a read-only view of their team's qualifiers (D-30): standings
  with their own row marked, their own scorecards only, and the squad once the
  coach confirms it (`selection_state = 'selected'`), never the pick
  reasoning. Enter round waits for the Round entry rebuild.
- One ordering everywhere (swap audit §11,
  `src/lib/coachhelm/v3/qualifying/ranking.ts`): to par ascending, then total
  strokes, then more rounds, then name. The Clubhouse board, the selection
  workspace (`rankCandidates`) and confirm all use it, so the board's
  Qualified set is the set confirm selects, ties at the cut included (the
  tie rule itself is owner question Q-104). A tie in the display needs the
  same to par and total and shows as T. The average counts 18-hole rounds
  only.
- Complete cards first (owner decision 10, 2026-10-24, B13.3): on the
  Clubhouse board a player with fewer counted rounds than the most anyone has
  ranks below every complete card, whatever the total; ties are only within a
  group. The flag waits for the event to end: during play such a card shows
  its pace, "n of N rounds", and once the qualifier is completed it carries
  "Missed a round · n of N rounds" (`missed` on the row, set by `buildBoard`
  only when the status is completed; `sampleNote`). `screens/qualifiers/model.ts` `rankRows`; tests:
  `qualifiers.test.tsx` › "owner decision 10", `qualifiers-premium.test.tsx`.
  Not yet in the shared order: the selection workspace and confirm still rank
  by `rankCandidates` (`compareStandings`), so the two can disagree across the
  cut until that path takes the same rule (open, lane C report 2026-10-24).
- Only scored rounds rank: a completed round with no total is not counted,
  `updateQualifierEntryStats` writes null (not 0/0/0) when nothing is scored,
  and `rankCandidates` needs `rounds_completed > 0`.
- Selection guards (server): confirm fills the places on score around coach
  picks and never overwrites one; only confirm reaches `selected`, and its
  state flip is compare-and-set, so a repeat or concurrent confirm is refused
  and nobody is notified twice; a pick must be an entrant; a field smaller
  than the squad needs only as many picks as there are eligible players.
- Closed means closed (D-31): the notice says players can't enter or submit
  rounds, including rounds already started, until the coach reopens it.
  Reopen shows on every completed qualifier.
- Edit qualifier is the create form prefilled (D-32). It saves in order:
  details, rounds and courses, squad size, players, and when a step fails it
  keeps "Saved X, but not Y" on the form. `setQualifierSquadSize` and
  `setQualifierEntrants` run on the RLS client after `verifyTeamAccess`, and
  refuse: resizing a confirmed squad, fewer pick spots than picks chosen,
  entering a player off the active roster, and taking out a player who has a
  round (any status) or a selection row. Refusals are not filed as faults
  (`observeSoftFailures: false`). The form locks those same players in ("Has
  a round in it", "Has a squad place"). `setQualifierRoundCourses` also
  checks `verifyTeamAccess`, uuids and the demo guard before it writes.
- The selection workspace (turning the leaderboard into the travel squad) is
  hidden until it is designed (D-32); the Selections card shows who is
  qualifying now, and the confirmed squad read-only.
- Page states (owner rules, 2026-10-01): a failed read is a notice with Try
  again, never an empty or a zero ("You aren't entered", "no notes", "A
  player", "0 of 0"). The detail sends the standings, facts and squad first
  and streams the courses, tees and scorecards after them
  (`loadQualifierDetail` returns the core and a `secondary` promise that never
  rejects; the privacy filter on scorecards is unchanged). A refresh that
  fails keeps the last good standings with "may be out of date". The list's
  filter and search come back through the shell's `useChSessionState` (this tab,
  per team), its scroll through RouteFrame, and a qualifier opened from the list
  steps back to it on Back (`screens/qualifiers/return-state.ts`, the Rounds
  library's pattern); Manage selections does the same toward the qualifier. The
  selection workspace loader (`lib/coachhelm/v3/qualifying/loader.ts`) fails
  closed: a failed picks, reasons or rounds read returns null, so the tie and
  confirm writes refuse rather than count zero picks. Detail:
  `docs/clubhouse/pages/P009-qualifiers/WIRING.md`.

## Qualifiers audit 2026-12-02

Business rules Q1-Q16: `docs/clubhouse/pages/P009-qualifiers/RULES.md`.
- Mid-play ranking is like with like (`comparePace`); the short-card rule waits
  for final standings (`standingsFinal`: completed, or selection closed).
- The squad freezes at confirm; `reopenSelection` (selected → closed) is the
  one way back, and tells the squad. Confirm flips state first, then writes.
- Out of the field: `golf_qualifier_entries.status` `withdrawn`/`disqualified`
  (reason in `golf_qualifier_entry_reasons`), or left the team
  (`golf_qualifier_entrant_names`). Ranked below the field, never a place.
- Coach corrections: `golf_qualifier_score_corrections` (append-only, note
  required) overlay the round on the board only; `golf_rounds` is untouched.
  In the Adjust sheet the to par is worked out as strokes minus the round's par
  (KB-1, owner 2026-12-03): `loadQualifierSelection` hands down `roundPars`
  (`adjustRoundPars` in `screens/qualifiers/model.ts`: the tee's par, else the
  par every round in the slot agrees on, D-33), and the sheet says which. With
  the round courses or tees unread, or no par known, the to par is typed by
  hand with a ± key: never guessed.
- All three stores come from held `20261202090000`; until it is applied every
  read returns "missing" and the board ranks as before.
- Teammate reads (owner decision Q6, 2026-12-02; held `20261202140000`, apply
  after `20261202120200`, app first): a player gets score and place only from a
  teammate's rounds. The migration takes the teammate branch out of
  `golf_rounds_select`, `golf_readable_round_ids()` (holes, shots) and the
  stats cache. A player's board reads `golf_qualifier_board_rounds(uuid[])`
  (the board's round columns, completed non-test rounds of the caller's active
  teams, at most 200 ids) through `src/lib/golf/teammate-round-reads.ts`;
  until the function exists (PGRST202 / 42883) it falls back to the table, and
  any other error is a failed rounds read. Coaches read `golf_rounds` as before.
  pgTAP: `supabase/tests/rls/golf_teammate_reads_narrow.sql`.

## Known Risk Areas

- Database gaps found by the Clubhouse security review (2026-09-29), older
  than the Clubhouse screens. D-35 closed them in
  `20260929200000_golf_qualifier_db_hardening.sql` (applied 2026-10-21; pgTAP
  `supabase/tests/rls/golf_qualifier_db_hardening.sql`). The tie-rule and
  exemption stores (`20261115240000`, `20261116100000`) were applied
  2026-11-16; their "missing" branches remain only as a fallback:
  - `coach_reasoning` becomes coach-only. Signed-in users lose SELECT on that
    column, and coaches read it through `golf_qualifier_selection_reasons()`.
    Read it only through `src/lib/golf/qualifier-selection-reasons.ts`, never
    by selecting the column or `*` with a user's client.
  - The entries insert and update policies require an active member of the
    qualifier's team.
  - The remove-with-round guard runs as its owner and covers every unfinished
    round.
  - `anon` loses its grants on three qualifier tables.
  Players could also read teammates' `golf_holes` through RLS; showing only
  their own cards is a screen choice (D-36). Held `20261202140000` (Q6) closes
  that read in the database.
- Leaderboard totals can drift if entry stats are updated outside round submission.
  The aggregate refresh must check both its source read and affected-row write;
  an error-free zero-row PostgREST update is still a failure that must be logged.
- Qualifier round entry can regress if `qualifier_id` is lost through draft/continue/recover flows.
- `start_date` and `end_date` describe the planned schedule only. They must
  never prevent a player from entering, continuing, or submitting a qualifier
  round. Entrant progress also never closes a qualifier automatically; only a
  coach's explicit manual completion action can do that.
- A mismatch between the coach's intended number of rounds and `num_rounds`
  blocks the next result by design, so creation and edit saves must surface a
  failed cap write rather than reporting success.
- The new-qualifier form must state that the cap is enforced and make a
  single-round configuration an affirmative choice, not an invisible default.
- A coach-open qualifier that has reached its configured cap remains visible in
  round setup. It must show server-derived `submitted/cap` progress and an
  actionable coach-update message; it must never disappear as if closed or be
  mislabeled as a completed qualifier.
- CoachHelm V3 qualifying views may evolve faster than the older qualifier pages; update both docs and registry when new paths land.
- Calendar integration means deleting or rescheduling qualifiers can affect event views.
- A date-based entry gate is a release-blocking regression: it strands an
  eligible player and contradicts the coach-controlled qualifier lifecycle.
- Entrant notices read `users.email` with the service role (fingerprint 0f4b92c9, 2026-11-05): `createGolfQualifier`
  and `notifyPlayersOfSelectionOutcome`. `public.users` RLS is own-row only, so the coach's session read no rows with
  no error, and nobody was told (no email, push or bell). A failed read now logs on create and throws on confirm, so
  the coach sees the Q-116 "not told" state.
- `createGolfQualifier` writes the qualifier, then its round courses, then its
  entries, in separate calls. If the entries insert fails, the action returns
  "Failed to add players to qualifier. Please try again." although the
  qualifier row already exists, so the coach's retry creates a duplicate.
  The same action's created-qualifier email reads "Rounds: 1 round" whatever
  the cap, because it passes `numRounds: 1` to `notifyQualifierCreated`. Both
  found 2026-09-28 during the create-form rebuild and not yet fixed.
- **A bare (ungrouped) Base UI `Checkbox` inside a Fairway `<Form>` silently
  blocks every submit** — no POST, no console output, no visible error —
  because it registers as a permanently-invalid field outside any
  `Field.Root`. This previously killed "Create qualifier" outright; the fix
  is wrapping the control in a `CheckboxGroup`. Guarded by
  `FairwayNewQualifier.submit.test.tsx` (present in this repo), which asserts
  the server action actually gets called — a green Playwright/unit run alone
  does not prove this, only an outcome-asserting test does. See
  `memory/context/engineering-methodology.md`'s Fairway/Base UI section for
  the full mechanism and diagnostic. (STU, source:
  `baseui-ungrouped-checkbox-kills-form-submit.md` dated 2026-08-03; verified
  2026-09-05 that the guard test file exists.)

## Tests To Prefer

- `e2e/golf-qualifier.spec.ts`
- `src/test/coachhelm/v3/qualifying.test.ts`
- Round lifecycle tests when qualifier entry round behavior changes.
- RLS tests when qualifier tables or policies change.

## Related Docs

- `memory/context/golfhelm-features.md`
- `memory/context/golfhelm-database.md`

## 9-hole rounds (owner, 2026-10-31)

- A 9-hole round counts as its round. Coaches run 9-hole days on purpose
  (an 18 + 9 shootout; 9-hole rounds 4 and 5), so the board adds every
  completed round to par as it is.
- When one round number mixes 9- and 18-hole cards the coach's leaderboard
  says so (CH-09909, `mixedLengthRounds` in `screens/qualifiers/model.ts`),
  with how many played each, so a mistaken card can be fixed. No round data
  is changed.
- Submitting to a completed qualifier is open in the database too
  (`20261031134708`), as the app has been since 2026-08-31.
