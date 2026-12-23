# Feature: Settings And Preferences

## Clubhouse popup layout — 2026-10-06

Phone form/list sheets initially focus their labelled heading for reading; this noninteractive heading has no control outline. Keyboard focus indicators on interactive controls remain available.

Clubhouse phone form/list/picker bars wrap long titles while retaining action space. Long action-sheet copy scrolls within the available viewport. These sizing repairs preserve dirty/busy dismissal guards and preference writes. See [popup audit](../../docs/clubhouse/POPUP_AUDIT.md).

## Clubhouse motion repair — 2026-10-06

Desktop and phone Settings mount the requested section without waiting for an
exit. One 260ms entrance remains normally; OS reduced motion and Animations
off use zero duration, including validation/save feedback. Desktop fixture
measurements and device verification limits are in
[SMOOTHNESS_AUDIT](../../docs/clubhouse/SMOOTHNESS_AUDIT.md).

## Status

- active

## Current State

Settings is the role-aware configuration hub for account information, preferences, notifications, golf profile/scoring, team settings, CoachHelm toggles, and coaching intelligence.

The per-category notification page is the player-scoped V3 notification authority. It excludes coach-only categories from the player matrix, rolls back failed optimistic saves, and shows a non-404 unavailable state when a coach without a player profile reaches the route.

Some preferences are saved locally and not yet consumed globally, so agents should distinguish persisted UI preferences from behavior that is actually applied.

The shared appearance store hydrates from localStorage after its first client
mount, preserving the default server snapshot. Later consumers reuse that
snapshot without invalidating existing consumers. Same-tab updates and changed
localStorage events publish new preferences; clearing localStorage restores
defaults. Events with unchanged values retain the existing snapshot identity.
Clubhouse's reduced-motion hook consumes this store, so redundant notifications
would otherwise affect controls throughout the Clubhouse tree.

## Primary Entry Points

### Routes

- `src/app/golf/(dashboard)/dashboard/settings/page.tsx`
- `src/app/golf/(dashboard)/dashboard/settings/notifications/page.tsx`
- `src/app/golf/(dashboard)/dashboard/settings/coaching-intelligence/page.tsx`

### Components

- `src/components/golf/settings/**`
- `src/components/golf/coachhelm/settings/**`

### Actions And Services

- `src/app/golf/actions/v3/notification-prefs.ts`
- `src/app/golf/actions/coaching-philosophy.ts`
- `src/app/golf/actions/teams.ts`
- src/lib/coachhelm/v3/foundation/flags.ts was removed 2026-07-03 (`b0a45ea31`, knip dead-code prune); per-team toggles live in `src/lib/coachhelm/v3/foundation/generator-toggles.ts`

## Core Data

- `users`
- `golf_coaches`
- `golf_players`
- `golf_teams`
- `golf_team_settings`
- `golf_coachhelm_settings`
- `golf_coach_philosophy`
- notification preference columns/tables depending on current migration state.

## Business Rules

- Account/profile updates must be scoped to the authenticated user.
- Coach team settings require coach/team authorization.
- Coaching intelligence settings affect CoachHelm behavior and should be reviewed as product logic, not only preferences.
- Notification settings must match actual notification delivery behavior.
- LocalStorage-only preferences should not be described as server-enforced.

## UI Contract

- Settings should clearly separate account, preferences, golf settings/profile, AI features, team, legal, and danger zone.
- Role-specific panels should not show controls that cannot apply to the current role.
- Notification controls should disclose email/push distinctions.
- Coaching intelligence controls need clear sensitivity, threshold, weighting, and toggle semantics.
- A route's `loading.tsx` reserves the page's paint at t=0 — for a
  `'use client'` page holding its own `loading` state that is that
  component's loading branch, not its settled layout. A route whose
  `page.tsx` is a pure `permanentRedirect` shim renders `bg-canvas` only:
  no geometry, and no real `<h1>` for a screen that never mounts.
  Reference implementation: `dashboard/alerts/loading.tsx`.

## Known Risk Areas

- Appearance preferences are saved but not broadly consumed.
- Location defaults are saved but round creation may not prefill from them.
- Notification UI can drift from actual push/email implementation.
- Coach notification preferences are still not generalized into a V3 coach-scoped notification state table; coach preferences remain a backend/product backlog item.
- CoachHelm toggle/settings can affect AI behavior without obvious downstream feedback.

## Tests To Prefer

- `src/test/coachhelm/v3/notifications.test.ts`
- Browser/mobile checks for settings panels touched by a change.
- RLS/action tests when account, team, or notification persistence changes.

## Related Docs

- `memory/context/golfhelm-features.md`
- `memory/features/coach-intelligence-triage.md`
- `docs/clubhouse/phone/push-opt-in.md`

## Clubhouse view (the Clubhouse UI flag in `config/feature-flags.yml`, 2026-09-29)

Behind the flag, `/golf/dashboard/settings` renders the Clubhouse Settings (`src/clubhouse/routes/settings.tsx`) for coaches and players: one page with a section rail (`?section=`), and `/settings/notifications` and `/settings/coaching-intelligence` open their section of it.
- Loader: `src/clubhouse/data/settings.ts` reads everything server-side with a per-section error flag; a failed section never renders a blank, saveable form. It reads no-row defaults instead of creating rows on read; the CoachHelm philosophy row is created on the first save (`src/clubhouse/screens/settings/writes.ts`).
- Writes keep the current tables and actions. Changes: deleting an account needs "delete" typed; a new invite code asks first; blank organization fields can be cleared.
- When a player's account is deleted, the migration `20261223043000_deleted_player_leaves_only_rounds.sql` removes everything tied to the player in the same transaction and keeps only their rounds and nameless results. Its rules list names every table; a new table that points at `golf_players` must be added there.
- Deleting an account first removes the files the person sent in chats (`golf-attachments`), because the rows that name them go with the account. If one can't be removed the delete stops, the account stays and the person is told.
- Deleting an account also empties the rows tied to it in `admin_events` and `error_logs`, deletes their `login_attempts` rows, and adds five rows to `account_deletion_requests`, due in 30 days: one per outside company, and `own_logs`. The daily `log-retention` job runs `clear_deleted_person_from_logs` for each waiting `own_logs` row, which clears log rows that only hold the email or account id in their details. That reads both tables (13 s on production, 2026-12-23), so it never runs while the person waits. The job also warns a week before a row is due. A person sends the outside requests; nothing calls those companies.
- `push_announcements` is now accepted and defaulted on by `updateNotificationPreferences` / `getNotificationPreferences` (it was stripped by the schema, so the switch saved nothing).
- Web push status (`src/hooks/golf/use-push-subscription.ts`, called on every open of Settings, in production builds): the mount check does not call `pushManager.getSubscription()` until the notification permission is `granted`, because a subscription cannot exist before that and the call locks the page's main thread in WebKit (Playwright's build, service worker registered; 2026-11-18). Test: `src/hooks/golf/__tests__/use-push-subscription.test.tsx`.
- The philosophy row mapping moved to `src/lib/coachhelm/philosophy-map.ts` (shared by the hook and the loader).
- Shown preferences are only those Clubhouse honours: animations (every Clubhouse transition) and haptics. Checklist: `docs/clubhouse/screens/settings.md`; decisions D-18, D-19 in `docs/clubhouse/PROGRESS.md`.

## Clubhouse keyboard alternatives, October 6

Phone priority reordering preserves its visible arrow-key handle and the
Move up/down alternatives. Those alternatives reveal on keyboard focus instead
of remaining inside a clipped one-pixel wrapper. Ordinary assistive labels and
live-region hints remain hidden. See `docs/clubhouse/PREMIUM_AUDIT.md`.
