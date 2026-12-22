# Feature: Player Hub

<!-- schema-drift-banner -->
> **⚠️ 1 identifier named below does not exist in the database.**
> Verified 2026-08-19 against production. `golf_task_completions`
>
> It is described here as if live. Do not query, type, or build on it —
> check `src/lib/types/database.ts` (or `docs/generated/database/TABLES.md`)
> before trusting any table name in this file. Declared absent
> below so `npm run docs:schema-drift` exempts them structurally
> instead of carrying them in the numeric baseline. Removing this
> reference entirely is a ratchet-down — re-run
> `node scripts/checks/check-doc-schema-drift.mjs --update` after.

<!-- schema-drift-absent: golf_task_completions -->


## Status

- active

## Current State

Player Hub is the player’s personal action center. It combines upcoming travel, assigned tasks, event invitations, RSVP actions, announcements, and lightweight insight signals into one landing surface.

It depends on Team Operations, Calendar, and Team Communications. Because it aggregates multiple systems, it is especially sensitive to stale data and cross-table truth mismatches.

## Primary Entry Points

### Routes

- `next.config.mjs` `redirects()`: `/golf/dashboard/hub` to `/golf/dashboard` (the stub page was deleted in plan phase 7b)

### Components

- src/components/fairway/pages/hub/hub-parts.tsx — the legacy golf player-hub component tree was removed: most of it with the legacy dual-tree (`ffd0fd8ab`), and its last file, HubInsightSignalCard.tsx, in the 2026-09-24 golf audit dead-code sweep

### Actions

- `src/app/golf/actions/dashboard-data.ts`
- `src/app/golf/actions/travel.ts`
- `src/app/golf/actions/tasks.ts`
- `src/app/golf/actions/attendance.ts`

## Core Data

- `golf_travel_itineraries`
- `golf_tasks`
- `golf_task_assignments`
- `golf_task_completions`
- `golf_events`
- `golf_event_attendance`
- `golf_announcements`
- related player/team membership records for scoping.

## Data Flow

```txt
Player opens hub
  -> load player team context
  -> read upcoming travel
  -> read assigned tasks and completion status
  -> read upcoming events and RSVP state
  -> read recent announcements
  -> render action cards with inline RSVP/task affordances
```

## Business Rules

- Home leaves cancelled events (`cancelled_at` set) out of the player's Today
  and Upcoming and the coach's upcoming count (2026-10-17); held migration
  `20261017111000` does the same in `get_coach_today_schedule` and
  `get_player_hub_events`. The hub's trips carry `event_id`.
- Player Hub must only show data for the authenticated player's team and assignments.
- RSVP actions update event attendance, not generic task state.
- Events (hub and Home Today/Up next) list a meeting only when the player is
  invited to it; a failed invite read hides every meeting. See "A meeting is
  visible to a player only when they are invited to it" in
  `memory/features/calendar-events.md`.
- Task completion truth must match the write path used by `completeTask()`.
- Travel details can include sensitive logistics and should stay team/player scoped.
- Headline numbers (scoring average, best round, putts/18, birdies/18, SG)
  count only countable rounds; see "Countable rounds" in
  `memory/features/stats-analytics.md`. The dashboard aggregates per-round
  rows (`aggregateCountableRounds`) and falls back to the player cache only
  when the per-round read fails.

## UI Contract

- Hub should prioritize near-term action: travel, due tasks, event RSVPs, announcements.
- Cards should make overdue, upcoming, mandatory, urgent, and completed states visually distinct.
- Inline actions must update the visible card state or clearly show pending/error behavior.
- Empty states should distinguish no travel, no tasks, no events, and no announcements.
- Mobile density matters; this screen should get users to content quickly.

## Known Risk Areas

- Known high-risk mismatch: Hub reads `golf_task_completions`, while `completeTask()` writes `golf_task_assignments`.
- Hub can become stale if it aggregates data without revalidating after RSVP/task actions.
- Calendar/travel/task/announcement dependencies mean a change in one feature can break the hub.

## Tests To Prefer

- Browser/mobile smoke for hub load, RSVP action, and task completion visibility.
- Action tests for any dashboard-data aggregation change.
- Tests or assertions for the task completion source of truth before modifying hub task UI.

## Related Docs

- `memory/features/team-operations.md`
- `memory/features/calendar-events.md`
- `memory/features/team-communications.md`
- `memory/context/golfhelm-features.md`
