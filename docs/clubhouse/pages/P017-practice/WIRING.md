# P017 — Practice: wiring map

## Entry point

```text
Route:                    /golf/dashboard/practice and eight children (PAGE.md, Addresses)
Page:                     src/app/golf/(dashboard)/dashboard/practice/**/page.tsx, each calling
                          redirectUnlessClubhousePractice() first
Clubhouse route adapter:  src/clubhouse/routes/practice.tsx (PracticeHomeRoute, PracticeDrillsRoute,
                          PracticeDrillRoute, PracticeGroupsRoute, PracticeTemplatesRoute,
                          PracticePrintRoute, PracticeBuilderRoute, PracticePlanRoute, PlanFormatRoute,
                          PracticeInsightsRoute)
Screen:                   src/clubhouse/screens/practice/**
Loaders:                  data/practice-home.ts (loadCoachPracticeHome, loadPlayerPracticeHome,
                          loadPlanForBuilder), data/practice-plan.ts (loadCoachPlan, loadPlayerPlan,
                          loadPlayerPractice, loadPlanDrills), data/practice-library.ts (loadDrills,
                          loadDrill, loadGroups, loadTemplates), data/practice-insights.ts
                          (loadPracticeInsights; the sums in data/practice-insights-shape.ts)
```

## Actions

The ids are in `config/clubhouse/pages/P017-practice.json`. Each reaches the
server through a `'use server'` file; no action lists a Bridge ID because the
contracts that cover them are P013's (CONTRACT.md).

| Action | Control | Component | Server action |
| --- | --- | --- | --- |
| ACT-P017-SAVE-PLAN | autosave, Create plan, Run shift | `builder/useAutosave.ts`, `NewPlanSheet`, `PlanRun` | `savePracticePlan` |
| ACT-P017-PUBLISH | Publish, Republish, shift | `builder/Builder.tsx`, `PlanRun` | `publishPracticePlan` |
| ACT-P017-PLAYER-STOP | A stop on the player's plan (computer) | `StopsDesk` | none (on the page) |
| ACT-P017-RAIN-SWITCH | Use the rain plan, Use the dry plan | `RainSwitch` | `switchPracticeVariant` |
| ACT-P017-TAKE-DOWN | Take down | `CoachPlanBar` | `takeDownPracticePlan` |
| ACT-P017-DELETE-PLAN | Delete draft | `builder/Builder.tsx` (also Team Hub) | `deletePracticePlan` |
| ACT-P017-COPY-PLAN | Copy a past practice | `NewPlanSheet` | `copyPlanBody` |
| ACT-P017-OPEN-PLAN | a player opens a plan | `coachhelm/plan/player/PlayerPractice.tsx` | `recordPracticePlanOpen` |
| ACT-P017-NEW-DRILL | New drill | `builder/Sheets.tsx` | `createTeamDrill` |
| ACT-P017-EDIT-DRILL | Edit, Copy to your bank, Archive | `LibraryPages` | `updateTeamDrill`, `copyLibraryDrill`, `archiveTeamDrill` |
| ACT-P017-SAVE-GROUP | Save or delete a group | `LibraryPages` | `savePracticeGroup`, `deletePracticeGroup` |
| ACT-P017-SAVE-TEMPLATE | Save, rename, delete a template | `LibraryPages` | `savePracticeTemplate`, `renamePracticeTemplate`, `deletePracticeTemplate` |
| ACT-P017-NEW-PRACTICE | A new practice | `NewPlanSheet` | `createGolfEvent` (calendar-events.ts) |

Server actions live in
`src/app/golf/actions/practice-{plans,publish,library}.ts`;
their error codes are the design's CH-17xxx (PAGE.md). The plan's body model and
limits are `src/lib/coachhelm/v3/practice-plan/model.ts`; the helper is
`builder/HelperSession.tsx` through `useCoachHelmChat({ surface:
'practice_helper' })`.

## Data

Tables: `golf_practice_plans`, `golf_practice_plan_versions`,
`golf_practice_plan_lines`, `golf_practice_plan_opens`,
`golf_practice_plan_formats`, `golf_practice_groups`,
`golf_practice_templates`, `golf_team_drills`; Documents rows for published
plans
(`golf_documents.practice_plan_id`). A player reads only the published version.

Insights and planned hours read, coach only: `golf_events` (the window, paged),
`golf_practice_plan_versions` (live, by event, 200 a request), `golf_team_drills`
and `golf_drills` (areas a snapshot lacks), the active roster, and the rounds for
strokes gained (`loadSeasonRounds`). Nothing is written.

## Impact notes

Team Hub deletes a draft through `deletePracticePlan`; the plan sheet and
player plan page are P013's; Calendar
creates the practice for New plan. A change to `model.ts` limits changes the
server's validation codes.

## Widgets (2027-01-01)

The sums are in `data/practice-widgets-shape.ts`, the extra reads in
`data/practice-widgets.ts`. Every widget says when its read failed; a failed
read is never a zero.

| Widget | Where | Data | Opens |
| --- | --- | --- | --- |
| Practice time beside strokes gained | coach home | `loadPracticeInsights` (live plans, six weeks; team strokes gained) | Insights |
| Player hours, week by week | coach home | the same read, with the hours settings | Planned hours |
| Last practice | coach home | `loadLastPractice`: the newest plan that is over, its scores beside the time before, own work done (left off when unread) | that plan |
| What this plan trains | coach plan page, builder | plan page: `loadPlanBuckets`, each drill as published, the bank only for one the version didn't keep; builder: the plan's own blocks | Insights |
| The game lead, practice by practice | Insights | `loadPracticeInsights` | each practice |
| This week, its limit, week chart | Planned hours | `loadPracticeInsights` | the week below |
| What the bank covers | Drills | `loadDrills`; use counted from plans already played | that area's drills |
| The team, practice by practice | Drill | `loadDrillScoring`, coach only | on the page |
| Names in a row | Groups | the roster already on the page | New group, with them picked |
| How they scored, group by group | Groups | `loadGroupScores`: the newest scored practice's `golf_practice_drill_results` for this team, averaged by saved group, coach only | each drill |
| The plan to its clock | Templates | the template's own blocks | on the page |
| My scores | player home | `loadMyDrills`: `golf_practice_drill_results` by the player's own id | the plan it was scored in, when they can open it |
| My practice time | player home | the plans the player was in | on the page |
| A drill's own score line | player plan, in its stop | the player's own results already read for the plan | on the page |
| Next practice, stops to scale | player home, player plan | the published version | the plan |

A player's Practice reads no strokes gained, no hours limit and no
team-mate's score.
