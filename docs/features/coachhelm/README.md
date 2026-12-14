# CoachHelm (AI coach)
Status: current. Behavior lives in the Clubhouse page docs linked below; this hub only routes. Owner: Nick.

## Purpose and roles
CoachHelm reads a team's and a player's golf data and turns it into insights, plans and chat answers for coaches and players.

## Observable behavior
Written down and approved in the Clubhouse page docs. Read these, not this file:

| Page | Behavior, design, wiring | Every state (errors, empty, loading, toasts) | Every button and action |
| --- | --- | --- | --- |
| P013 — CoachHelm | [page docs](../../../docs/clubhouse/pages/P013-coachhelm/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/coachhelm.md) | [manifest](../../../config/clubhouse/pages/P013-coachhelm.json) (5 actions) |

## Implementation pointers
- Engine and reads: `src/lib/coachhelm/` (start at its `README.md`).
- UI: `src/clubhouse/screens/coachhelm/`, route `src/clubhouse/routes/coachhelm.tsx`, page `src/app/golf/(dashboard)/dashboard/coachhelm/`.
- API: `src/app/api/coachhelm/`. How Helm calls Claude: the `helm-claude-sdk` skill.

## Shared references
- `docs/clubhouse/pages/P013-coachhelm/`; `docs/architecture/coachhelm-evidence-contract.md`;
  `docs/architecture/coachhelm-visual-playbook.md`.

## Verification
Tests beside the code in `src/lib/coachhelm/**/__tests__/`; `npm run test:file -- src/lib/coachhelm`.

## Consent to send to Anthropic (App Store 5.1.2(i))

CoachHelm chat sends nothing to Anthropic until the signed-in person allows it.

- Stored per person in the auth account's metadata
  (`user_metadata.coachhelm_ai_consent`: `{ status: 'granted' | 'declined', at,
  version }`), written by the person's own session with `auth.updateUser`. No
  table, no migration. Rules: `src/lib/coachhelm/ai-consent.ts`
  (`AI_CONSENT_VERSION`: raise it when the sheet names a new recipient or kind
  of data, and everyone is asked again).
- Enforced on the server: `POST /api/coachhelm/v3/chat/stream` makes one
  `auth.getUser()`, checks `hasAiConsent` on that user's metadata (a failed read
  is no user: 401, and no consent) and hands the same user to
  `resolveCoachChatContext(sb, { user })`, so there is no second auth read.
  Without a grant it refuses 403 `{ kind: 'consent' }` before the gate, rate
  limit, budget claim or any write, for coaches and players, messages and card
  decisions alike.
- Whose permission covers what: a coach's grant covers the team data their
  CoachHelm reads, a player's rounds, stats and messages included, whether or
  not that player has allowed it (the coach's tools are not filtered by player
  consent; that is Nick's call, see PR #2988). A player's grant covers the
  player's own questions, uploads and round recaps. The player's sheet and the
  privacy policy say so.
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

- 2026-12-13: CoachHelm chat asks for consent before sending to Anthropic
  (section above), and the same grant gates round recaps, review paragraphs and
  the two file readers. Session replay is off in the iOS app (Sentry, Datadog,
  PostHog), and the privacy policy names Anthropic and PostHog.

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
  and announce. New reads: get_messages, get_recruits. Player RSVP is not built
  (the action ledger is coach-only; needs a schema change). Details:
  `src/lib/coachhelm/v3/chat/engine/CONTRACT_NOTES.md`, "2026-12-11 (ACTIONS)".
- 2026-12-11: Ask's figures carry their counts and Ask reads more of what the
  app holds (owner package): attempts beside every rate, one metric id per Stats
  row, shot-tracked or estimated strokes gained always stated, the trend against
  the previous window, splits (round type, event round, course, hole
  conversions, putts by break, driving distance), a new `explain_change` read,
  and drill results against the targeted stat (`get_practice` part
  `drill_outcomes`). Ask no longer compares with any division or level average
  (owner rule, 11 Dec). Detail: `src/lib/coachhelm/v3/chat/TOOLS.md`.
- 2026-12-10: the hidden v2 writer is retired. The after-round run
  (`triggerPlayerInsightsAfterRoundImpl`, `src/app/golf/actions/insights-coachhelm.ts`) writes no
  `metadata.v2_engine` rows, no longer sweeps them to `dismissed` after 3 days, and pushes the coach only
  the count of reads that run made visible (`metadata.first_visible_at`, through `applyInsightVisibility`).
  The coach file's dismissed/Undo list reads v3 rows only (`V3_ENGINE_FILTER`). Existing v2 rows stay in
  the table, unread.
- 2026-12-10: `src/lib/coachhelm/v2/` is renamed `src/lib/coachhelm/core/` (git
  mv, every importer repointed, no shim). Dead parts went with it: the uncalled
  Scan Team action `generateAlerts` (`actions/alerts.ts` keeps `getAlertCounts`)
  and the orchestrator's threshold helpers, the old warmup-hole and tee-strategy
  generators, `convertV2ToInsightRecord` / `weightInsightsByPhilosophy`, and
  seven unreachable modules. Layout: `src/lib/coachhelm/README.md`.
