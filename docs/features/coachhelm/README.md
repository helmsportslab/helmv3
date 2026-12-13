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
- Stored per person in the auth account's metadata (`user_metadata.coachhelm_ai_consent`:
  `{ status: 'granted' | 'declined', at, version }`), written by the person's own session with
  `auth.updateUser`. No table, no migration. Rules: `src/lib/coachhelm/ai-consent.ts`
  (`AI_CONSENT_VERSION`: raise it when the sheet names a new recipient or kind of data, and everyone is asked again).
- Enforced on the server: `POST /api/coachhelm/v3/chat/stream` reads it from `auth.getUser()` beside the context
  (`readCoachHelmAiConsent`, fails closed) and refuses 403 `{ kind: 'consent' }` before the gate, rate limit, budget
  claim or any write, for coaches and players, messages and card decisions alike.
- Asked in the browser: `useCoachHelmChat` calls the shell's gate (`src/clubhouse/shell/CoachHelmConsent.tsx`)
  before every request. The sheet opens only on a send; Not now sends nothing and leaves a `consent` notice whose
  Try again asks again. Withdraw or allow in Settings › Account › Privacy.
- Not gated yet (they also call Anthropic, and are disclosed in the privacy policy): round recaps
  (`src/app/golf/actions/round-recap.ts`), the `compose()` narratives and insights (`src/lib/coachhelm/v3/llm/compose.ts`,
  including the crons), the practice plan formatter and the class-schedule photo reader (`src/lib/golf/schedule-vision.ts`).

## Gaps and history
Older plans and audits stay where they are; link them here when they matter.

- 2026-12-13: CoachHelm chat asks for consent before sending to Anthropic (section above). Session replay is off in
  the iOS app (Sentry, Datadog, PostHog), and the privacy policy names Anthropic and PostHog.

- 2026-12-11: Ask actions. New tasks (deferred, found by tool search):
  update_qualifier, confirm_qualifier_selection, publish_lineup, close_poll,
  unpublish_practice_plan, update_recruit_stage; create_trip can link its event
  and announce. New reads: get_messages, get_recruits. Player RSVP is not built
  (the action ledger is coach-only; needs a schema change). Details:
  `src/lib/coachhelm/v3/chat/engine/CONTRACT_NOTES.md`, "2026-12-11 (ACTIONS)".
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
