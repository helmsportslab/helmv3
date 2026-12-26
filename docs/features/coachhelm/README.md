# CoachHelm (AI coach)
Status: current. Behavior lives in the Clubhouse page docs linked below; this
hub only routes. Owner: Nick.

## Purpose and roles
CoachHelm reads a team's and a player's golf data and turns it into insights,
plans and chat answers for coaches and players.

## Observable behavior
Written down and approved in the Clubhouse page docs. Read these, not this file:

| Page | Behavior, design, wiring | Every state (errors, empty, loading, toasts) | Every button and action |
| --- | --- | --- | --- |
| P013 — CoachHelm | [page docs](../../../docs/clubhouse/pages/P013-coachhelm/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/coachhelm.md) | [manifest](../../../config/clubhouse/pages/P013-coachhelm.json) (5 actions) |

## Implementation pointers
- Engine and reads: `src/lib/coachhelm/` (start at its `README.md`).
- A player's own reads go through
  `src/lib/coachhelm/delivery/own-reads-client.ts` (`readsClientFor`), never
  the player's own session. Coaches keep their session.
- UI: `src/clubhouse/screens/coachhelm/`, route
  `src/clubhouse/routes/coachhelm.tsx`, page
  `src/app/golf/(dashboard)/dashboard/coachhelm/`.
- API: `src/app/api/coachhelm/`. How Helm calls Claude: the `helm-claude-sdk`
  skill.

## Shared references
- `docs/clubhouse/pages/P013-coachhelm/`;
  `docs/architecture/coachhelm-evidence-contract.md`;
  `docs/architecture/coachhelm-visual-playbook.md`.

## Verification
Tests beside the code in `src/lib/coachhelm/**/__tests__/`; `npm run test:file
-- src/lib/coachhelm`.

## Consent to send to Anthropic (App Store 5.1.2(i))

CoachHelm chat sends nothing to Anthropic until the signed-in person allows it.

- Stored per person in the auth account's metadata
  (`user_metadata.coachhelm_ai_consent`: `{ status: 'granted' | 'declined', at,
  version }`), written by the person's own session with `auth.updateUser`. No
  table, no migration. Rules: `src/lib/coachhelm/ai-consent.ts`
  (`AI_CONSENT_VERSION`: raise it when the sheet names a new recipient or kind
  of data, and everyone is asked again).
- Another person's choice is read by the server with `golf_ai_consent_of` (a
  service-role function that returns only that key; migration
  `20261224050000`), and by the auth admin API only if that fails. The admin API
  loads the whole account and fails on a row it cannot parse, which once left
  players out of Ask who had not said no. A choice neither can read is left out.
- Enforced on the server: `POST /api/coachhelm/v3/chat/stream` makes one
  `auth.getUser()`, checks `hasAiConsent` on that user's metadata (a failed read
  is no user: 401, and no consent) and hands the same user to
  `resolveCoachChatContext(sb, { user })`, so there is no second auth read.
  Without a grant it refuses 403 `{ kind: 'consent' }` before the gate, rate
  limit, budget claim or any write, for coaches and players, messages and card
  decisions alike.
- Whose permission covers what: a coach's grant covers the team data their
  CoachHelm reads. A player who said no (Not now, or withdrawn) is left out of
  it: their rounds, stats and focus reads (`readPlayersWhoDeclinedAi`, put on
  the turn as `ctx.ai_left_out`, `v3/chat/ai-left-out.ts`), and direct messages
  with anyone who has not said yes (`v3/chat/message-reads.ts`). Team averages
  are worked out without them, a course's scoring by hole included (today's
  roster only), and Ask says who was left out. A player who was never asked
  still counts as before. Events, practice, lineups and qualifiers still name
  everyone. An older chat holds what was read before the no, so an earlier turn
  goes to the model again only if it already left out everyone who is left out
  now (`data-turn-left-out` on the stored turn, `leftOutNow` and `replayable` in
  `v3/chat/engine/store.ts`); the coach still sees the whole chat. A message, a
  coach's saved note, a tournament's review, reflection or note, a trip's notes
  or a recruit's notes and next step that name a player who said no aren't sent
  either (`namesLeftOut`, `freeWriting`); accents, apostrophes and capitals
  don't matter, but a nickname that isn't on the roster can't be recognised. A
  typed title, name or label that names them (a thread, trip, task, event,
  document, goal, plan, drill, class, term, qualifier or tournament) is sent as
  "Title not included" with its id (`freeWriting(...).title`), while the coach's
  own cards keep it; a request to change something by its title still names it
  in the chat's own record of that change. A typed place that names them (an
  event's location, a trip's destination, start or hotel, a tournament's host)
  is sent as "Place not included" and counted; a golf course's name is sent as
  it is. When an action's own sentence names them, the model is told only what
  became of it, and the coach reads the sentence on the card (`mayTell`). The
  app's own refusal that a player has said no is still told. A name
  that is also an everyday word, or a short half of a hyphenated one (Ji-Won),
  counts only with its capital. A thread read keeps whose
  words it held on the stored turn (`data-turn-words-from`, account ids, never
  sent to the model or the browser). They are asked about again on every later
  turn (`withWithdrawnWords`), and that turn stays out once any of them has said
  no, on the roster or not. For that every saved row is read, in pages of 300,
  while only the newest 300 go to the model again (`loadConversation`,
  `buildHistory`). If the roster can't be read, the turn is refused
  with a 503 before anything is claimed or stored, because nobody's choice was
  read. A player's grant covers the player's own questions, uploads and round
  recaps. The player's sheet says so.
- The sheet must name what Ask reads: `src/clubhouse/shell/__tests__/
  coachhelm-consent-covers.test.ts` fails when the chat's code opens a table
  the coach's list has no word for.
- Asked in the browser: `useCoachHelmChat` calls the shell's gate
  (`src/clubhouse/shell/CoachHelmConsent.tsx`) before every request. The sheet
  opens only on a send; Not now sends nothing and leaves a `consent` notice
  whose Try again asks again. Withdraw or allow in Settings › Account › Privacy.
- The same grant gates every other model call that carries a person's data:
  - `compose()` (`src/lib/coachhelm/v3/llm/compose.ts`, the round recap and the
    round-review paragraph) asks the person the request is about before the
    budget or any write: its player, else (a team-level request) its billing
    coach; a request about nobody is refused. Without a grant it returns the
    caller's template with `fallback_reason: 'no_ai_consent'`, no model call and
    no call row. The read is `composeSubjectConsented`
    (`src/lib/coachhelm/ai-consent-admin.ts`): service role, profile → `user_id`
    in `.in()` chunks of 100, then `auth.admin.getUserById` 8 at a time, every
    failure a no. No cron calls `compose()` today; one that does gets the same
    gate, and should batch with `readPlayersAiConsent`.
  - `round-recap.ts` and `round-review-narrative.ts` check the player whose
    round it is first, and without a grant return the template without storing
    it, so the first view after the player allows it writes the model's text.
  - The plan format reader (`readPlanFormat`) and the schedule photo reader
    (`extractClassesFromScheduleImage`) refuse without the sender's own grant
    (`kind: 'consent'`); Plan format and the schedule importer ask the shell's
    gate first.
- Not gated: the admin-only RCA and verification ensemble
  (`src/lib/admin/rca.ts`, `src/lib/admin/ensemble/`), which send operator
  incident reports (errors, stacks, deploys), not a person's golf data. Every
  prompt there passes through `redactDiagnosticText`
  (`src/lib/admin/redact-diagnostic-text.ts`): email addresses become `[email]`
  and UUIDs `[id]`. The privacy policy names it as separate operator
  diagnostics.
- `ai-consent-admin.ts` logs one warning per batch (counts only, no ids) when
  the service-role client can't be made or auth lookups fail, so a silent "no"
  for everyone shows in the error log.

## Gaps and history
Older plans and audits stay where they are; link them here when they matter.

- 2026-12-23: a player who never opened Notifications gets the CoachHelm
  updates the settings page says are on (`DEFAULT_CHANNELS`,
  `src/lib/coachhelm/v3/notifications/router.ts`): the page, the send and the
  database default read alike. The weekly digest stays in the app only. If the
  saved choice can't be read, the update goes to the bell and nowhere else.
- 2026-12-22: Stop, a dropped line and Back. Stop now reaches the server, which
  ends the answer and its cost there; a card still counting down is taken back.
  A coach who locks the phone, reloads, leaves the page or loses the line finds
  the answer finished, or still being written, when they come back; a stopped
  answer keeps its words. "Try again" after either works at once. The browser
  leaving no longer ends a coach's turn; a player's still ends, because a
  player's Ask is not stored. Several cards can be approved together with one
  Undo, and the batch stops at the first that fails and says which. A failed
  card no longer offers "Try again" when nobody can tell whether it was saved.
  Found on staging in WebKit with a stand-in for the API; no live model call
  yet. Detail: `engine/CONTRACT_NOTES.md`, 2026-12-22 (REHEARSAL).
- 2026-12-21: the coach's Ask runs on Claude Sonnet 5.6 and answers in a new
  shape. A look-up is one or two sentences. A question that needs judgement gets
  a one-sentence verdict, the figures behind it, then one to three things to do
  this week (it was at most four sentences in one paragraph).
  The golf block gained what each finding usually calls for, with no distance or
  target in it: those come from a read. While Ask works, a coach sees a short
  live title of what it is thinking about; titles are never stored, and a player
  sees none. The read markers under an answer are placed by our own check of its
  figures (`engine/marks.ts`), because the API's citations are off: they are
  suspected of holding the words back until the end, which is not proven until a
  live run. `@anthropic-ai/sdk` is 1.24.0, taken before the repo's seven-day
  cooldown because it is the first release with the Sonnet 5.6 types. The eval
  scores judgement questions on the new shape. Details and what was not adopted:
  `src/lib/coachhelm/v3/chat/engine/CONTRACT_NOTES.md`, 2026-12-21.
- 2026-12-21: Ask can create, change, cancel and restore a tournament
  (`src/lib/coachhelm/v3/chat/tasks/tournament-tasks.ts`,
  `tournament-edit-tasks.ts`), each on a card the coach confirms, through the
  app's own actions. From a finished qualifier its picks become a draft lineup;
  a tie at the cut is asked, never broken. Nobody is told unless the coach asks
  for invitations. A name that matches two courses is a question; a day that has
  passed and a tournament already there are said on the card. A card confirmed
  late checks again: a round that has started, a locked lineup or a passed reply
  day stops it, and nothing is changed. Nothing deletes.
  What each wraps and who is told: `tasks/INVENTORY.md`. Also fixed: the squad
  card's "Next" line names the tournament a qualifier picks for (the link is to
  round 1's calendar event, not to the tournament's row).
- 2026-12-21: Ask can work out a stat the app does not keep
  (`work_out_stat`, `src/lib/coachhelm/v3/chat/work-out/`), for a coach and for
  a player's own rounds. Ask decides the golf (which holes or shots count, what
  counts as done, how to split it) and the server counts it from every hole or
  shot logged, over the rounds Stats counts, with the sample beside each figure.
  The answer and its card say how it was counted. What was not logged is left
  out and said, never counted as a miss; a player who had none is in the list
  at 0. A stat a screen has still comes from
  that screen's read. Detail: `engine/CONTRACT_NOTES.md`, 2026-12-21 (WORK OUT).
- 2026-12-21: three questions coaches asked that Ask could not answer.
  On coach surfaces `get_team_stats` and `get_player_stats` take a round
  type (tournaments, qualifiers or practice only), last season, or a day range;
  rows, places, team average, samples and early reads are all over the filtered
  rounds, and the label says the filter. `get_distance_report` reads the whole
  active roster pooled when no player is named, lists who contributed, and can
  set the table beside last season's with a verdict on each change (steady,
  tentative, too few shots). `get_practice` part `plan` reads one saved plan
  block by block (minutes, drill, stations, who it is for), by plan id,
  practice event id, or the plan open on screen. It reads the saved draft, so
  an edit made in the last moment may not be in it. Last season covers players
  on the roster today. Detail: `src/lib/coachhelm/v3/chat/TOOLS.md`.
- 2026-12-18: the SDK and the cost ledger (Ask accuracy plan, PR 07).
  `@anthropic-ai/sdk` 1.16.0 to 1.20.0, the newest release past the repo's
  seven-day cooldown (`.npmrc` `min-release-age`); 1.21 to 1.23 are not
  adoptable yet. A local-server test
  (`engine/__tests__/model-client-stall.test.ts`) runs the production client
  against a stalled, silent and overloaded upstream: it ends as a timeout at the
  call's own deadline, a disconnect aborts at once, an abort is never retried
  and one call is at most three HTTP attempts. It passes unchanged on 1.16 and
  1.20. The ledger now prices a cache hit per model (`CHAT_RATES.cacheRead`):
  0.05x of input on Sonnet 5.5 and Opus 5.5, 0.025x on Fable 5.2, 0.1x on Sonnet
  5, Haiku 5.5 and the rest (Anthropic's pricing page, read 18 Dec 2026). Before
  this a cache hit was 0.1x on every model, so a Sonnet 5.5 turn's recorded
  `cost_usd` was too high by its cache-read tokens x $0.10 / MTok; rows written
  before this date keep that figure (the table is `RATE_CARD_VERSION`). An
  unknown model, or an API iteration type this code has no name for, is billed
  at the dearest card instead of as Sonnet, and the turn says so:
  `citations.unpriced` and `citations.rate_card` on the row and a Sentry
  warning, names only. `advisor_message` iterations are priced on their own
  model (Opus 5.5 and Fable 5.2 are in the table, on no surface yet). The
  pre-flight admission estimate (`llm/types.ts`) keeps one-tenth for every model
  on purpose: it is a ceiling, and no model's real hit rate is above it.
- 2026-12-19: the Ask accuracy flags are gone. `ask_influence_v1`,
  `ask_metric_scope_v1` and `ask_distance_report_v1` were removed from
  `config/feature-flags.yml`, along with their loader fields in the route, the
  switched-off read, the plain table and the tests of those off paths. The
  influence section, the distance report and the matrix are always on. There is
  no kill switch: rollback is a deploy rollback.
- 2026-12-18: Ask accuracy hardening (plan PR 10 and 12). A steady comparison
  carries an experiment brief (`chat/practice-experiment.ts`: baseline, three
  measures read separately, a station split in 5-minute steps, the review rule
  and "Waiting for comparable shots."); a tentative one says what would settle
  it. The brief is a line in the read, not a tool: the existing
  `draft_practice_plan` makes the draft and `publish_practice_plan` publishes it
  behind Confirm and Undo, and a test pins that no new write path was added.
  Each contrast also carries `lie_change`, the same cell against the rounds
  before it, which is how a practice is measured afterwards.
  A tapped cell now reads the holes behind it (`get_distance_report` with `cell`,
  `chat/distance-cell.ts`): the calculator keeps the round, hole and strokes of
  every approach it counted (`approachCellHoles`), and the list is shown only if
  it adds up to the cell. Each comparison is also repeated on the courses where
  both lies were played (`matched_courses`). Runbook, release ladder, rollback
  and support notes: `docs/features/coachhelm/ASK_ACCURACY_RELEASE.md`.
- 2026-12-18: "What would change my mind?" for the strokes-to-hole-out table
  (Ask accuracy plan, PR 08).
  `get_distance_report` also returns how well each lie-against- fairway
  comparison holds up (`chat/distance-influence.ts`): its 95% range, the gap
  without the harder lie's single worst shot, the distance mix held fixed (a mix
  that reverses the overall gap), and the rounds before the window (the next
  wider Stats window minus this one, so no new data path). Each comparison is
  steady, tentative (with its reasons), thin (under 5 shots in a cell) or not
  supported, and prompt rule 12 makes the answer say so. The calculator's
  approach cells now also carry sum of squares, smallest and largest value. The
  flags this work registered were removed on 19 Dec 2026 (owner's request); it
  is on wherever the code is deployed. Not done: per-shot
  replay, and any live evaluation of the wording. Cells already come only from
  shot-tracked holes, so a measured-only recompute would change nothing.
- 2026-12-23: Ask wears the Daylight look for coach and player, with no feature
  flag (RD-010). It opens on the greeting and one line; the findings, digest,
  setup and focus are in a sheet behind that line, and the starter questions
  come up when the empty box is tapped. While it works the turn shows one status
  line; the steps open once it is over. No data, action or prompt changed.
  `docs/clubhouse/pages/P013-coachhelm/changes/2026-12-23-ask-daylight.md`.
- 2026-12-17: the coach's Ask is option A (light and airy, one green), on iPhone
  and desktop, with no feature flag. It is the only design Ask has: the old one was deleted
  on 2026-12-22, so no preview can show it. A player's Ask has
  the same look since 2026-12-21, with only their own data on it: no finding,
  digest, roster or saved chat, and no live thinking title. It opens with
  questions about their own golf (`buildPlayerSuggestions`): the last round
  from one completed round, what costs shots and what to practice from three
  that are in their figures (not practice or part rounds), then the week.
  Build notes and shots: `docs/clubhouse/coachhelm-ask/BUILD.md`.
- 2026-12-16: Ask on the phone. A write held for a scheduled time (`held_until`
  more than a minute out) shows a clock and "Not saved yet." (with
  "Publishes Thu 2:00 PM" when it is within two weeks), never a seconds ring.
  An answer card says its sample once, in the provenance line under the figures.
  Ask's page paints `--ch-page-paint` like every other screen (it painted flat
  linen). Dev builds draw the Next.js indicator and, on previews, the Vercel
  Toolbar over the composer; neither is Ask UI.

- 2026-12-13: CoachHelm chat asks for consent before sending to Anthropic
  (section above), and the same grant gates round recaps, review paragraphs and
  the two file readers. Session replay is off in the iOS app (Sentry, Datadog,
  PostHog), and the privacy policy names Anthropic and PostHog.

- 2026-12-11: Ask digests ("answers that come to you"). After a tournament or a
  qualifier finishes, the hourly `coachhelm-ask-digest` cron writes each coach
  a digest of two to six lines, drawn at the top of Ask's home; each line fills
  the message box with a question. Figures come from the screens' loaders
  (`src/clubhouse/data/ask-digest.ts`); the model (Claude Opus 5.5, effort low,
  Message Batches at half price) only words them and a template stands when it
  does not (`src/lib/coachhelm/v3/ask-digest/`). Daily cap
  `COACHHELM_ASK_DIGEST_DAILY_USD` (default $1). Table
  `golf_coachhelm_ask_digests` is held (`20261211150000`, HELD.md); push is
  off per team until `preferences.ask_digest_push` is true. Wording and push
  are claimed by conditional updates, so overlapping runs never double-send;
  digests are kept 30 days. Change note:
  `docs/clubhouse/pages/P013-coachhelm/changes/2026-12-11-ask-digests.md`.
- 2026-12-16: Ask digests honour CoachHelm's Anthropic consent (App Store
  5.1.2(i)). The digest cron called the model outside `compose()`, so it had no
  consent check. Now a digest is worded by the model only when its coach and
  every player its lines name have said yes (`composeSubjectConsented`'s rule;
  the squad line carries `playerIds`); otherwise it keeps the template. If
  consent can't be read nothing is sent that tick. The run summary counts
  `no_consent`.
- 2026-12-11: the player's Ask can act (owner, 11 Dec 2026). Two tasks, each
  behind the player's own Confirm and the 8 s Undo: `rsvp_event` (going, maybe,
  not going, through `respondToEvent`) and `acknowledge_announcement`
  (`acknowledgeAnnouncement`), in
  `src/lib/coachhelm/v3/chat/tasks/player-tasks.ts`. The player id is the
  session's, never the model's. A card is a ledger row the player owns
  (`golf_coachhelm_action_runs.player_id`, migration 20261211130000, HELD until
  the owner applies it; until then the player is told actions are not available
  yet and nothing is offered). The player's Confirm runs with no model call
  (`player-actions.ts`): the receipt card is the record. A confirmed card
  commits after its 8 s window in the same request (`after()`), page open or
  not; a card whose function was cut off is committed at the start of the
  player's next request (`sweepPlayerHeld`, the coach sweep `sweepHeld` made
  owner-generic). Not built: a note on an RSVP (the app has none for a player
  and clears `notes` on a player's write) and answering a poll (the app writes
  votes from the browser only, no server action to wrap).
- 2026-12-11: Ask depth. A coach's "why" question (classifier in
  `engine/effort.ts`, no model call) runs at effort high for that turn only,
  by a per-message effort on the turn's system message (beta
  `mid-conversation-output-config-2026-07-01`, feature group `turn_effort`);
  the next turn goes back to medium. The player's Ask is unchanged (Haiku 5.5
  is already at high). Verified answers: 15 of the most-asked questions
  (`verified-answers.ts`) are matched from the words, the turn note tells the
  model to call `get_verified_answer`, which runs the existing read with a
  fixed input; the answer leaf shows a Verified mark. Details:
  `src/lib/coachhelm/v3/chat/engine/CONTRACT_NOTES.md`, "2026-12-11 (DEPTH)".
- 2026-12-11: Ask actions. New tasks (deferred, found by tool search):
  update_qualifier, confirm_qualifier_selection, publish_lineup, close_poll,
  unpublish_practice_plan, update_recruit_stage; create_trip can link its event
  and announce. New reads: get_messages, get_recruits. Player RSVP: see the
  entry above. Details: `src/lib/coachhelm/v3/chat/engine/CONTRACT_NOTES.md`,
  "2026-12-11 (ACTIONS)".
- 2026-12-11: Ask's figures carry their counts and Ask reads more of what the
  app holds (owner package): attempts beside every rate, one metric id per Stats
  row, shot-tracked or estimated strokes gained always stated, the trend against
  the previous window, splits (round type, event round, course, hole
  conversions, putts by break, driving distance), a new `explain_change` read,
  and drill results against the targeted stat (`get_practice` part
  `drill_outcomes`). Ask no longer compares with any division or level average
  (owner rule, 11 Dec). Detail: `src/lib/coachhelm/v3/chat/TOOLS.md`.
- 2026-12-10: the hidden v2 writer is retired. The after-round run
  (`triggerPlayerInsightsAfterRoundImpl`,
  `src/app/golf/actions/insights-coachhelm.ts`) writes no `metadata.v2_engine`
  rows, no longer sweeps them to `dismissed` after 3 days, and pushes the coach
  only the count of reads that run made visible (`metadata.first_visible_at`,
  through `applyInsightVisibility`). The coach file's dismissed/Undo list reads
  v3 rows only (`V3_ENGINE_FILTER`). Existing v2 rows stay in the table, unread.
- 2026-12-10: `src/lib/coachhelm/v2/` is renamed `src/lib/coachhelm/core/` (git
  mv, every importer repointed, no shim). Dead parts went with it: the uncalled
  Scan Team action `generateAlerts` (`actions/alerts.ts` keeps `getAlertCounts`)
  and the orchestrator's threshold helpers, the old warmup-hole and tee-strategy
  generators, `convertV2ToInsightRecord` / `weightInsightsByPhilosophy`, and
  seven unreachable modules. Layout: `src/lib/coachhelm/README.md`.
- 2026-12-11: Ask is measured (branch `agent/ask-measure`). Each chat turn
  stores a `data-turn-measure` part with its row (never sent or drawn): surface,
  attempt, chip, how it ended, the API's stop reason, cost, cache read/write
  tokens, ms to first word and in all, steps, dropped features, fallback model,
  and each tool call's name and outcome kind (no input, no figure). The row's
  `cost_usd` is filled, and the browser's message id is the stored row's id. A
  question from a follow-up chip carries a `data-ask-source` part on its user
  row. Coaches and players rate an answer (thumbs and an optional reason,
  `rateAnswer` in `src/app/golf/actions/coachhelm-feedback.ts`, RLS client). The
  held migration `supabase/migrations/20261211120000_coachhelm_ask_measure.sql`
  adds `golf_coachhelm_chat_feedback` and five ledger columns; until it is
  applied a rating is `unavailable` (kept on screen) and the ledger row is
  written without the columns. Weekly report, SELECT-only:
  `node scripts/coachhelm/ask-usage-report.mjs`.
- 2026-12-22: prospects go to the model as labels. `get_recruits` returns
  "Prospect 1", "Prospect 2" and so on, as teammates already did, and the app
  puts the name back where an answer, a card or a receipt is drawn
  (`src/lib/coachhelm/v3/chat/prospect-names.ts`). Names in the coach's question
  and in the notes are replaced too, once the list has been read. Still sent:
  hometown, class, stage and the words of the notes, a name typed before the list
  is read, and a first name on its own.
- 2026-12-18: Ask quotes the Stats page's strokes-to-hole-out table (branch
  `agent/coachhelm-ask-accuracy`). `get_distance_report` (coach and the
  player's own) returns the page's own cells for the window the page uses,
  last 10 rounds by default: strokes to finish by start distance and lie
  through 150 yards and around the green, and feet left on green hits, each
  with its shots (`approachCells` and `atgCells` on the calculator output,
  from the same arrays as the displayed averages). It is drawn as a real table
  (`distance_profile`, form `matrix`). `get_shots` counts approaches: chips
  only for a range that ends inside 50 yards, tee shots only for the driver,
  never a penalty row. Its `last_rounds` are each player's own newest rounds
  that Stats counts (`loadRounds`, shared with `work_out_stat`). Its bands count
  every approach, misses in and lay-ups out, by the Stats page's own rule
  (`readApproach` in `leak-map-buckets.ts`, which `work_out_stat` calls too), and
  its rounds, holes and shots come from `loadRounds` and `loadPlay`. The Stats
  page's three bands carry its edges and metric ids. `ask-stats-parity.test.ts`
  holds the tools to the page. `measure: list` shows the holes or shots behind a
  figure (40 at most), and `engine/cross-check.ts` tells the model when two reads
  of one figure disagree. Any other band owns
  its top yardage and a standalone penalty row is not a swing. A title may
  state the read's own limit ("150 yards", "10 rounds") and is reset if it
  names a block that was not drawn; after two refused drawings in a turn
  `show_visual` is not run again; recovered retries fold into one line.
  Not done: tap-to-ask on the matrix, a header search/tab overlap fix (no
  reproduction yet), the sections/influence/trial work of the plan.
- 2026-12-18 (later): the strokes-to-finish table is drawn as a heatmap (one
  amber, deeper for more strokes or a longer finish, on the table's own scale; a
  cell with fewer than five shots is damped), and each lie and finish column has
  its own colour. Every Ask drawing carries more colour (accent titles, green
  bars, visible rules, tinted comparison cells, amber costs and green gains on a
  round, coloured qualifier board and season range). The look test names each
  new fill. A cell with a figure is a button: tapping it puts "Ask about
  the approach shots from 125–150 yards in the rough, 3.90 over 10 shots, last
  10 rounds. Which shots were they?" in the composer (PR 09, first part). The
  prompt gains two rules (state the definition applied; name one competing
  explanation before suggesting practice) and the three tone notes say the
  facts, window and scope do not change with the tone (PR 06, first part). Not
  done: the per-cell list of contributing shots (needs a new read), the sections
  protocol, deeper analysis, the action loop, experiments, the SDK upgrade.
- 2026-12-23: a player's own reads come through the server only (branch
  `agent/coachhelm-player-reads-db`, held migration
  `20261223232000_coachhelm_player_reads_through_server.sql`). The app half is
  `own-reads-client.ts` (#3164). The migration adds two restrictive rules to
  `golf_coach_insights`, so a player's own sign-in reads and changes no row of
  it; coaches, staff and admins keep what they have. It may only run once an app
  with #3164 is live. Do not add a player screen that reads this table, or
  `golf_insight_drill_attachments`, with the player's own client.
