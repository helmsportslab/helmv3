# Golf Platform — Helm Sports Labs

> College golf team management + CoachHelm AI intelligence
> Last updated: 2026-07-03 (spot-checked against the tree; counts below
> that used to be hardcoded now point at the auto-regenerated source —
> see `docs/generated/database/TABLES.md` / `memory/projects/golfhelm.md`)

---

## Overview

GolfHelm provides college golf coaches with full team management and an AI-powered coaching intelligence system (CoachHelm). Players record rounds, track stats, and participate in team operations.

**All routes under:** `/golf/*`

---

## User Types

### Golf Coach (Administrator)
- Create team, invite players via invite code
- Full team management: roster, events, calendar, tasks, documents, travel
- View all player rounds, stats, and development
- CoachHelm AI: insights, patterns, predictions, round reviews
- Philosophy settings control AI prioritization

### Golf Player (Consumer + Data Provider)
- Join team via invite link from coach
- Record rounds with shot-by-shot tracking (50+ stats per round)
- View personal stats, development areas, and AI insights
- RSVP to events, complete tasks, view announcements
- Upload class schedule for conflict detection

---

## Directory Structure

```
src/app/golf/
├── (auth)/                      # Login, signup, forgot/reset password
├── (onboarding)/                # Coach (3-step) and player (4-step) onboarding
├── (dashboard)/dashboard/       # All dashboard pages (35+ routes)
│   ├── hub/                     # Dashboard home
│   ├── roster/, roster/[id]/    # Team roster + player profiles
│   ├── rounds/, rounds/new      # Round history + creation
│   ├── rounds/[id]/, rounds/[id]/review  # Round details + AI review
│   ├── rounds/continue/[id]     # Resume in-progress round
│   ├── calendar/                # Team calendar + RSVP
│   ├── qualifiers/              # Qualifier events + brackets
│   ├── stats/, stats/team       # Player + team statistics
│   ├── messages/                # Team messaging
│   ├── announcements/           # Team announcements
│   ├── tasks/                   # Task management
│   ├── documents/               # Document library
│   ├── travel/                  # Travel itineraries
│   ├── classes/                 # Player class schedules
│   ├── settings/                # User settings
│   ├── settings/coaching-intelligence  # CoachHelm philosophy
│   ├── development/             # Team development (coach)
│   ├── my-development/          # Personal development (player)
│   ├── my-insights/             # Personal AI insights (player)
│   ├── my-qualifiers/           # Qualifier history (player)
│   ├── intelligence/            # CoachHelm intelligence hub
│   ├── analytics/, analytics/coachhelm  # CoachHelm analytics
│   ├── patterns/                # Pattern analysis
│   ├── insights/                # Team insights
│   ├── alerts/                  # Performance alerts
│   ├── coachhelm/               # CoachHelm main hub
│   ├── courses/                 # Course library
│   ├── players/, players/[playerId]  # Player directory (coach view)
│   ├── recruiting/              # Recruiting HQ
│   ├── team/, team-hub/         # Team info
│   ├── my-game-profile/         # Player game profile
│   ├── my-standing/             # Player standing/rankings
│   └── whats-new/               # CoachHelm changelog
├── actions/                     # Server action files (see memory/projects/golfhelm.md for the current list)
├── join/[code]/                 # Team join via invite
└── admin/                       # Admin panel

src/components/golf/             # 256+ components
├── layout/                      # Header, nav, mobile nav
├── calendar/                    # Calendar system (30+ components)
├── roster/                      # Roster management
├── rounds/                      # Round entry and display
├── coachhelm/                   # CoachHelm AI (80+ components)
│   ├── insights/, settings/, patterns/, round-review/
│   ├── analytics/, alerts/, player/, reviews/, v2/
├── messages/, tasks/, qualifiers/, classes/
├── stats/, documents/, travel/
├── settings/, profile/, player-hub/
└── announcements/

src/hooks/golf/                  # Hooks (see memory/projects/golfhelm.md for the current list)
src/stores/auth-store.ts         # Auth state (Zustand) — shared with baseball, NOT golf-specific
src/lib/types/golf.ts            # All golf types
src/lib/types/golf-course.ts     # Course types
src/lib/coachhelm/               # CoachHelm AI engine (V1 + V2)
```

---

## Database Schema

`golf_` tables in production (current count and full alphabetical list
auto-regenerate into `docs/generated/database/TABLES.md` — don't hand-copy a number
here, it drifts). Key table groups:

| Group | Tables | Purpose |
|-------|--------|---------|
| Core | golf_coaches, golf_players, golf_teams, golf_team_members, golf_team_settings | User and team entities |
| Rounds | golf_rounds, golf_holes, golf_shots | Round and shot tracking |
| Courses | golf_courses, golf_course_holes, golf_player_courses | Course management |
| Events | golf_events, golf_event_attendance, golf_event_documents, golf_calendar_feeds, golf_calendar_notifications + more | Calendar and scheduling |
| Qualifiers | golf_qualifiers, golf_qualifier_entries | Competition |
| Communication | golf_announcements (+ acknowledgements, documents, recipients, tasks), golf_conversations, golf_messages | Team communication |
| Tasks | golf_tasks, golf_task_assignments, golf_task_templates, golf_task_reminders | Task management |
| Documents | golf_documents, golf_document_versions | Document library |
| Travel | golf_travel_itineraries, golf_travel_budgets, golf_travel_expenses | Travel logistics |
| Academics | golf_player_classes, golf_academic_exclusions | Class schedules |
| Stats Cache | golf_player_stats_cache, golf_round_stats_cache, golf_percentile_cache, golf_player_attendance_stats | Performance metrics |
| CoachHelm | golf_coach_philosophy, golf_coach_insights, golf_patterns_v2, golf_predictions, golf_round_reviews, golf_insight_* (effectiveness, exposure, outcome, action, feedback, ...) + more | AI intelligence |

Full schema: `docs/generated/database/COLUMNS.md`

---

## Server Actions

Located in `src/app/golf/actions/` (file count grows continuously —
see `memory/projects/golfhelm.md` for the current auto-generated list;
don't hardcode a count here). Selected categories:

| Category | Files |
|----------|-------|
| Auth & Setup | auth.ts, onboarding.ts, golf.ts, teams.ts, roster.ts |
| Rounds | round-drafts.ts, round-reviews.ts, round-review-system.ts, shot-analytics.ts, round-recap.ts |
| Communication | messages.ts, message-attachments.ts, communication.ts, announcements.ts |
| Events | recurring-events.ts, attendance.ts, event-documents.ts |
| Calendar | calendar-sync.ts, calendar-feeds.ts |
| Tasks | tasks.ts, task-templates.ts, task-reminders.ts |
| Documents | documents.ts, recruit-documents.ts, recruit-documents-categories.ts |
| Analytics | stats-data.ts, stats-intelligence.ts, stats-leak-maps.ts, player-profile-stats.ts, dashboard-data.ts |
| CoachHelm | coachhelm-analytics.ts, coachhelm-data.ts, intelligence-dashboard.ts, pattern-management.ts, insight-management.ts, insight-evidence.ts |
| CRM (outreach) | crm-sequences.ts, crm-templates.ts, crm-automations.ts, crm-coach-signs.ts, crm-gmail-send.ts, crm-activity.ts, crm-timeline.ts + more (`crm-*.ts`) |
| Recruiting | recruiting.ts, player-fingerprint.ts |
| Admin | admin-dashboard-data.ts, admin-system-data.ts, admin-tracer-data.ts |
| Other | courses.ts, travel.ts, development.ts, alerts.ts, drills.ts |

---

## Separation from Baseball

GolfHelm is mostly independent from BaseballHelm:
- Separate routes (`/golf/*`)
- Separate database tables (`golf_*` prefix)
- Separate components (`/components/golf/*`)
- Separate types (`golf.ts`, `golf-course.ts`)

**Shared:** UI components, Supabase client, Tailwind config, utilities,
and — as of the `golf-auth-store.ts` → `src/stores/auth-store.ts`
consolidation — the client-side auth store. Auth state is no longer
sport-specific.

---

## Documentation

| File | Purpose |
|------|---------|
| `memory/projects/golfhelm.md` | Full project context |
| `docs/generated/database/TABLES.md` | All tables, views, functions and enums (generated; the current count lives there) |
| `docs/generated/database/COLUMNS.md` | Every column of every table (generated) |
| `memory/context/coachhelm-ai.md` | CoachHelm AI engine reference |
| `docs/features/coachhelm/` | CoachHelm specs and blueprints |
| `docs/features/SHOT_TRACKING_DATA_FLOW.md` | Shot tracking data flow |
