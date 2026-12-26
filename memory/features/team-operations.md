# Feature: Team Operations

<!-- schema-drift-banner -->
> **⚠️ 1 identifier named below does not exist in the database.**
> Verified 2026-08-19 against production. `golf_travel_expense_splits`
>
> It is described here as if live. Do not query, type, or build on it —
> check `src/lib/types/database.ts` (or `docs/generated/database/TABLES.md`)
> before trusting any table name in this file. Declared absent
> below so `npm run docs:schema-drift` exempts them structurally
> instead of carrying them in the numeric baseline. Removing this
> reference entirely is a ratchet-down — re-run
> `node scripts/checks/check-doc-schema-drift.mjs --update` after.

<!-- schema-drift-absent: golf_travel_expense_splits -->

## Clubhouse Home motion repair — 2026-10-06

LatestRound passes the device/OS reduced-motion preference into chSwap so its
shared JavaScript duration becomes zero. Normal timing and round data stay
unchanged. Repair evidence is in
[SMOOTHNESS_AUDIT](../../docs/clubhouse/SMOOTHNESS_AUDIT.md).

## Status

- active

## Current State

Team Operations covers tasks, documents, travel, and the player-facing Team
Hub that assembles those operational objects into daily workflows. The former
standalone Player Hub is a dashboard redirect; Team Hub is the full player
operations destination.

Tasks let coaches assign work to players. Documents provide a team file library with versioning and visibility controls. Travel manages itinerary details and partially implemented budget/expense tracking. The player hub pulls travel, task, and event data into a player action center.

Clubhouse Home (`src/clubhouse/data/home.ts`, `player-home.ts`, `screens/home/`)
assembles the team's schedule and the viewer-appropriate round summaries.
All-day dates follow Calendar's literal date and inclusive date-span rules,
including ongoing multi-day events. Player Home shows dates for all-day events
and a countdown only for recorded timed starts; the countdown reserves its space
before the client clock is available. Home's section read errors remain distinct
from empty data. Page contracts and data limitations live in
`docs/clubhouse/pages/P002-home/` and `docs/clubhouse/PROGRESS.md`.

Home resolves relative event days on the team clock even when the viewer is in
another timezone. Partial invitee identities retain known names without claiming
a paired Going count against an incomplete denominator. Player scoring counts
under-par rounds only where par is recorded and draws a common par line only
when every displayed round has the same known par. Missing sand-save totals
remain unavailable rather than becoming zero.

Clubhouse Team Hub (`src/clubhouse/screens/hub/`) gives each event reply, task
and acknowledgment its own pending state and action gate. Another object can
save independently. Object gates last for the Hub visit across tab changes and
old Retry callbacks. Complete/reopen share the task gate; a refused write restores
its last confirmed state. Acknowledgment keeps the featured post until the write
confirms, then advances; failure preserves that post and the existing Retry.

## Primary Entry Points

### Routes

- `src/app/golf/(dashboard)/dashboard/tasks/**`
- `src/app/golf/(dashboard)/dashboard/documents/**`
- `src/app/golf/(dashboard)/dashboard/travel/**`
- `src/app/golf/(dashboard)/dashboard/hub/**`
- `src/app/golf/(dashboard)/dashboard/team-hub/**`

### Components

- `src/components/golf/tasks/**`
- `src/components/golf/documents/**`
- `src/components/fairway/pages/travel/**`: FairwayTravel, FairwayNextTrip,
  FairwayTripCard, FairwayTripDetail; `travel-helpers.tsx` owns trip status
  and grouping
- `src/components/golf/player-hub/**`
- `src/components/fairway/pages/team-hub/**`

### Actions

- `src/app/golf/actions/tasks.ts`
- `src/app/golf/actions/task-reminders.ts`
- `src/app/golf/actions/documents.ts`
- `src/app/golf/actions/event-documents.ts`
- `src/app/golf/actions/travel.ts`
- `src/app/golf/actions/dashboard-data.ts`

## Core Data

- `golf_tasks`
- `golf_task_assignments`
- `golf_task_templates`
- `golf_task_reminders`
- `golf_documents`
- `golf_document_versions`
- `golf_travel_itineraries`
- `golf_travel_budgets`
- `golf_travel_expenses`
- `golf_travel_expense_splits`
- Player hub also reads travel, tasks, events, and RSVP records.

## Data Flow

```txt
Task create
  -> createTask()
  -> READ golf_tasks: the same coach, team, title, description and due date in
     the last 2 minutes returns that task's id and stops (a retry after a lost
     response); a failed read goes on to the insert
  -> INSERT golf_tasks
  -> INSERT golf_task_assignments per player

Task complete
  -> completeTask()
  -> UPDATE golf_task_assignments with status/upload/notes

Document upload/version
  -> documents action/storage flow
  -> WRITE golf_documents or golf_document_versions
  -> may link to announcements or events

Travel create
  -> createGolfTravelItinerary()
  -> WRITE golf_travel_itineraries
  -> optional event_id link to calendar

Travel read (/golf/dashboard/travel, redesign 2026-09-28)
  -> trips grouped by getTripStatus on calendar days: past = Completed
     (after the return day; a trip with no return date ends the day after
     departure), current = In transit / Departed, else upcoming
  -> the next (or current) trip leads: a hero on phones, the default
     selected trip sheet on desktop; past trips collapse
  -> trip sheet: Depart, Wear, Bring, Stay (tel: + Maps links), Return, Notes,
     then the linked calendar event
  -> selecting a trip pushes ?trip=<id> (back gesture returns to the list);
     inbound ?trip= from Calendar / Team Hub still auto-selects

Player hub
  -> reads travel, tasks, and events
  -> lets player act on tasks and RSVPs

Player Team Hub
  -> resolves active team membership, then reads task assignments, travel,
     announcements, classes, and team timezone in parallel
  -> presents an Overview plus Tasks, Announcements, Travel, and Class schedule
  -> derives "next trip" from departure_date >= today's team-local date; past
     itineraries remain visible only in the Travel detail tab
  -> completeTask() is the only write and stays in the client wrapper
  -> a failed task, travel, class, or announcement read is displayed as a
     retryable load failure, never as a cheerful empty state
```

## Business Rules

- Coach task/document/travel writes must be team-scoped.
- Removing a player from a roster must fail safe when they have a saved
  in-progress round: retain the round and tell the coach to have the player
  finish or explicitly discard it. This is a handled warning, not a server
  error.
- Player task completion must only update assignments for that player.
- Task templates create defaults, but assigned task records remain the operational truth.
- Travel itinerary data can include hotel, flight, room, packing, and uniform details; treat as potentially sensitive.
- Documents need visibility controls and safe versioning.
- Every document write is coach-only on the document's own team, checked in the
  action before storage or the row is touched: create, upload, update, delete,
  delete version and restore (`resolveTeamRole` in `documents.ts`). A player
  reads a document, its versions, preview or text only when it is shared with
  players (`is_public`). A delete that matched no row is a failure, not success.
  Pinned by `src/app/golf/actions/__tests__/documents-coach-only.test.ts`.
- Files attached to an announcement must be the team's own documents, checked
  before the announcement is written; a post whose file links fail reports
  `attachmentsError` beside the id (`announcements.ts`).
- A `golf_documents` row with no `file_url` is a published practice plan
  (N-00 `20261026010400`), not a file. Every reader that lists, attaches,
  opens or signs files leaves it out or refuses it without throwing (the N-10
  reader shim): `getDocuments` returns files only unless the caller passes
  `{ plans: true }` (only Team Hub does, and opens a plan row as its plan);
  event attachments, the announcement picker, check and detail, Ask's
  documents list and the admin upload feed filter `file_url IS NOT NULL`;
  `getPreviewUrl` answers `noContent`, `getDocument` and `getTextFileContent`
  say it is a plan. Pinned by
  `src/app/golf/actions/__tests__/documents-plan-rows.test.ts`.
- A player reads a teammate's display columns (name, avatar, class year,
  handicap) only through `readGolfPlayerProfiles` (`src/lib/golf/player-profiles.ts`,
  the player-profiles database function), never a `golf_players` table read or
  embed: email, phone, gpa, school, hometown and state are for the player and
  their coaches (security review S4). Until `20261017004000` is applied the
  reader falls back to the table, so the app ships before the migration;
  `20261017005000` (which removes the teammate branch of `golf_players_select`)
  stays held until every teammate read is confirmed to use the function
  (`supabase/migrations/HELD.md`).
- Travel expense split support is incomplete; do not assume per-player split logic exists.

## Practice plans (flag off, migrations held)

<!-- schema-drift-absent: golf_practice_plans, golf_practice_plan_versions, golf_practice_plan_lines, golf_practice_plan_opens, golf_team_drills, golf_practice_groups, golf_practice_templates, golf_practice_plan_formats, golf_practice_plan_player_view, golf_practice_plan_player_live, golf_practice_drill_results, golf_practice_drill_result_record, golf_practice_plan_scored_drills -->
The tables and functions in this section do not exist in production yet.

The Clubhouse plan page and its writes are always on (the `golf_practice_plans` flag was retired
2026-11-07; the table keeps the name). The migrations are written and held for
production; the second Supabase project, which preview reads, has them.
`supabase/migrations/HELD.md` is authoritative for their order and preconditions.

- Route: `src/app/golf/(dashboard)/dashboard/practice/plan/[planId]/page.tsx`
  renders `src/clubhouse/routes/practice.tsx`. With the flag off, or with no
  session, it redirects to Calendar. A plan that does not load (gone,
unpublished,
  or the tables missing) shows an empty state with a way to Calendar. It never
  shows a 404.
- `src/app/golf/(dashboard)/dashboard/practice/page.tsx` is the Practice tab, in
  the nav with the flag (`practiceNavEnabled`, `ChNavFeatures.practice`):
  `loadCoachPracticeHome` for a coach, `loadPlayerPracticeHome` for a player,
  which reads live versions only. `practice/plan/[planId]/edit/page.tsx` is the
  coach's builder (`loadPlanForBuilder`, `screens/practice/builder/`); a player
  on it is sent to the plan page.
- The builder saves by id with the version it read, 800ms after an edit
  (`useAutosave`). `savePracticePlan` takes a null version only for a first save
  by event, and a save on a plan another coach changed is stale, never merged.
- Every save sends `toSaveBody(body)` (`lib/coachhelm/v3/practice-plan/model.ts`):
  a Stations block whose grid is automatic (`grid: null` in the client) goes
  without a `grid` key, because the save function reads a null grid as one empty
  cell and refused the save (coach audit, 13 Nov 2026). `parsePlanBody` reads a
  missing grid back as `null`.
- After three failed saves the head says why ("Couldn’t save: <the action's
  message> · Try again"), and Back asks before leaving edits that did not save
  or CoachHelm suggestions not yet kept (`useAutosave().unsaved()`, `Builder`).
- Practice groups (`savePracticeGroup`, `deletePracticeGroup`) show in the
  Groups list as soon as the action answers; the page's next server render
  replaces that list.
- CoachHelm's Fill the draft runs the Ask stream
  and `draft_practice_plan`, which writes nothing. Its blocks are suggestions
  until kept; a kept Why reaches `coach_why` through `savePracticePlanDraft`.
- Save and publish check the flag. The other plan and drill writes do not.
- `src/app/golf/actions/practice-plans.ts`: `savePracticePlan`,
  `deletePracticePlan`, `recordPracticePlanOpen`, `copyPlanBody`.
- `src/app/golf/actions/practice-publish.ts`: `publishPracticePlan`,
  `takeDownPracticePlan`. Push and bell go out through
  `src/lib/golf/practice-fanout.ts`.
- `src/app/golf/actions/practice-library.ts`: `createTeamDrill`,
  `copyLibraryDrill`, `archiveTeamDrill`.
- `src/app/golf/actions/practice-schedule.ts`: the scheduled publish, and
  `movePracticeStart` (PRAC-2, 3 Dec 2026), Run's Move the start: it moves the
  practice's `golf_events` start and end by 5 to 15 minutes, only before the
  start, refuses a stale start, and tells players only when asked (CH-17021).
- Practice home reads Seen by, own work and make-ups for its rows in batches
  (`src/clubhouse/data/practice-home-follow.ts`, PRAC-8), and on the day the
  live version for On now (PRAC-1). Insights reads the team's Practice hours
  settings (`src/clubhouse/data/hours-settings.ts`, PRAC-3), never a flat cap.
- Run keeps scores saved with no signal on the phone
  (`src/clubhouse/lib/kept-scores.ts`, keyed by user and plan, cleared on send
  and on sign-out) and holds a screen wake lock while practice is live.
- A version body is flat, as the plan's public-body SQL function (in a held
  migration) writes it: the
  published layout's blocks at the top level, no `variants`, and Own work
  `lines` removed. Read it with `parseVersionBody`, never `parsePlanBody`, which
  is for drafts. A player's lines come from `golf_practice_plan_lines`.
- A player cannot read `golf_practice_plans` (RLS): their title and event come
  from the live version row. `toSheetModel(..., 'player', playerId)` holds only
  their own group.
- A player cannot select `golf_practice_plan_versions` either (`20261201090100`,
  coach-only policy; it also governs Realtime). Player readers call
  `golf_practice_plan_player_view(plan_id)` (plan page, Practice page) and
  `golf_practice_plan_player_live(team_id)` (Practice home, Calendar), both
  from `20261201090000`. They return the live version with the body cut for the
  caller: their own group whole, other groups as empty stubs in place (a
  group's letter is its position), every block kept (the clock adds them up),
  Stations with an explicit grid holding only their group's stations and
  cells, Course pairings that include them (others with no players), top-level
  `players` the caller alone, no `why` and no `lines`. Nothing for a plan taken
  down, a practice cancelled (`status` or `cancelled_at`), another player's
  make-up, or anyone not an active player of the team. Coaches read the table
  as before. Pinned in `supabase/tests/rls/golf_practice_plan_player_view.sql`.
- The plan save RPC (in a held migration) wants a null expected version for a
  plan's first
  save by event, and refuses any save by event once the plan exists. The card
  saves an existing plan by id with the version the last save returned, and
  Publish names the plan id and version in the thread.
- Telemetry uses the runtime feature key `practice_plans`.
- Tables: `golf_practice_plans`, `golf_practice_plan_versions`,
  `golf_practice_plan_lines`, `golf_practice_plan_opens`, `golf_team_drills`,
  `golf_practice_groups`, `golf_practice_templates` and
  `golf_practice_plan_formats`.
- Scored drills (Practice F5, held `20261201140000`): a team drill's
  `score_format` is makes out of N or points, with an optional best note.
  `src/app/golf/actions/practice-scores.ts` (`recordDrillScore`,
  `clearDrillScore`, `setDrillScoreFormat`) writes through
  `golf_practice_drill_result_record`, which resolves the live version and team
  itself; `golf_practice_drill_results` is read by the team's coaches (all) and
  by a player (their own only); a player learns which blocks are scored from
  `golf_practice_plan_scored_drills`. Results are practice only: never round
  stats, SG or recruiting. Reads (`src/clubhouse/data/practice-scores.ts`)
  answer null when scoring is not on the database, and the page goes on
  without it. Entry (`src/clubhouse/screens/practice/ScoreEntry.tsx`) starts
  blank, never at 0, so Save never records a zero nobody entered.
- Save, delete and the drill writes report a missing table as unavailable
  (`src/lib/golf/practice-errors.ts`).
- Precondition: `20261026010400` and `20261026010600` change what
  `golf_documents` holds. Read their HELD.md rows before applying either one.

<!-- schema-drift-absent: golf_documents_library -->
`golf_documents_library` is the flag for the Documents library (N-10). It is off
and no code reads it yet. Today's Documents keeps rendering.

CoachHelm drafts plans under its own flag. See "Clubhouse redesign behind flags"
in `memory/features/coachhelm-ai.md`.

## UI Contract

- Tasks need pending, overdue, completed, reminder, template, upload-required, and empty states.
- Documents need preview, version history, upload new version, category/visibility, and unsupported-file states.
- Travel needs itinerary cards, transport/hotel/packing/room assignment details, budget/expense affordances where wired, and player-friendly status.
- Travel page (`FairwayTravel`, owner 2026-09-28, no green bands): "today"
  is the team's wall-clock date (`golf_teams.timezone`, computed on the
  server like the Team Hub), and one calendar-day rule in
  `travel-helpers.tripPhase` drives the list groups (On the road / Upcoming
  / Past trips), the countdown, the status pill, the masthead counts and the
  default trip: upcoming before the departure date, on the road from
  departure through the return date (the departure day alone without one),
  past after. The desktop detail panel always shows a trip (on the road,
  else the next to leave, else the latest past trip), never an empty
  "Select a trip", and every panel action (edit, delete, expenses, export,
  the expense form) acts on the trip it shows. Phones keep list → pushed
  detail with "All trips". Expense reads are per trip with a request token
  (a late answer for another trip is dropped); a failed read shows a retry,
  and the delete confirm names an expense count only after that trip's
  read answered. `is_test` itineraries stay out of the page read. There is
  no travel roster table; room assignments render when set.
- Player Hub should not lie about task completion state; it must read the same operational truth as task completion writes.
- Player Team Hub is player-only and starts on an operations Overview; its
  ordered detail tabs are Tasks, Announcements, Travel, and Class schedule.
- Player Team navigation order is Team Hub, My Qualifiers, Roster, then Team
  Info. The Team Hub must not duplicate the roster as an inner tab.
- Empty and failed reads are different states. Only successful empty reads may
  say there are no tasks, trips, classes, or announcements.
- A route's `loading.tsx` reserves the page's paint at t=0 — for a
  `'use client'` page holding its own `loading` state that is that
  component's loading branch, not its settled layout. A route whose
  `page.tsx` is a pure `permanentRedirect` shim renders `bg-canvas` only:
  no geometry, and no real `<h1>` for a screen that never mounts.
  Reference implementation: `dashboard/alerts/loading.tsx`.

## Known Risk Areas

- `createTask` reads assignees' `users.email` with the service role (2026-11-05): `public.users` RLS is own-row only, so the coach's session read no rows with no error and no assignee got the email or the `New task` bell row. The ids are already checked by `verifyPlayersOnTeam`.
- Task reminder auto-send is missing; setting `reminder_at` does not imply notifications will fire.
- Travel expense split table exists but dedicated split calculation/assignment logic is incomplete.
- Budget/expense actions may exist even when UI exposure is partial.
- Documents and travel can carry sensitive data; review storage and visibility carefully.

## Tests To Prefer

- `src/app/golf/actions/__tests__/travel.test.ts`
- Action tests for task assignment/completion when task behavior changes.
- Browser/mobile checks for task completion, document preview/versioning, and travel itinerary display.
- RLS/storage tests when document or travel visibility changes.

## Related Docs

- `memory/context/golfhelm-features.md`
- `memory/context/golfhelm-database.md`
