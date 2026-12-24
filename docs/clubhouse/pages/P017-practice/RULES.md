# Practice: business rules (binding for every Practice worker, 2026-12-01)

The owner said feature, creation and business logic come first: "Feature and creation and business logic are of utmost importance."

Each rule below is a decision, with the default to use. Where today's code differs, the rule wins, and the PR records the change in `docs/clubhouse/pages/P017-practice/CONTRACT.md`. The logic-fixes PR commits this file as `docs/clubhouse/pages/P017-practice/RULES.md`.

Each finding is labelled:
- **(verified)** means checked in code on `main` today.
- **(audit)** means from the 1 Dec audit (`REPORT.md`).

## A. Creation

- **R1. One plan per practice.** A team plan belongs to exactly one practice event. This is already enforced by the unique index `golf_practice_plans_event_uniq` (verified).
  - New plan first offers the coach's next upcoming practice that has no plan yet.
  - "A new practice" is the fallback, not the default, when a fitting practice is already on the calendar.

- **R2. Creation is atomic.** The event and the plan are created in one server action, or nothing is created.
  - Today the sheet calls `createGolfEvent`, then `savePracticePlan`. If the plan step fails and the coach closes the sheet, an empty "Practice" event is left on the calendar (verified, `NewPlanSheet.tsx` `target()` and `create()`).
  - The action is new: `src/app/golf/actions/practice-create.ts`, owned by the creation worker.
  - It keeps the request-id idempotency the sheet uses today.

- **R3. Start points, in this order:**
  1. **Repeat a recent plan.** The default is the most recent plan on the same weekday, else the most recent plan.
  2. **A team template.**
  3. **CoachHelm** (Ask).
  4. **A GolfHelm starter.**
  5. **Blank.**

  The sheet opens on Repeat when the team has a past plan. Otherwise it opens on CoachHelm when the team has data, otherwise on a starter. It should take no more than two taps from Practice to an open builder.

- **R4. Length follows the source.**
  - **New practice:** the end time is the start time plus the source's length (template, copy or starter), rounded to 5 minutes.
  - **Existing practice whose length differs from the source:** the sheet says so before Create, for example "This plan is 3 h 15; the practice is 2 h". It offers two choices: "Extend the practice to 6:15", which updates the event so the calendar notifies attendees, or "Fit it later". Never start a plan silently over time.
  - Today, starter "Qualifier day" (315 min) against the default 3:00 to 5:00 practice starts 3 h 15 over (verified, `starters.ts` and `defaultNewPractice`).

- **R5. Titles.**
  - **Plan title:** the source's name (template name, the copied plan's title, the starter's name). With CoachHelm or Blank, it is "Practice" plus the chosen focus, for example "Practice · Putting, Approach", else "Practice".
  - **Event title:** stays "Practice" unless the coach names it (calendar convention).

- **R6. Players.**
  - A new plan starts with the active roster.
  - Copying or repeating maps the source onto the current roster. Departed players are dropped from `players`, from every group, and from own-work lines.
  - The same pruning runs on every builder load and every save (the logic worker's fix 5).

- **R7. Groups always cover stations.** If a plan has any Stations block, two things must both hold:
  - every plan player is in exactly one group;
  - every group appears in the block's rotation.

  How the creation worker fills groups:
  - When a template, starter or copy brings empty or stale groups, fill them from the team's saved default groups if there are any. Otherwise split the roster evenly into the source's number of groups (stable order: saved order, else by last name).
  - Today the starters make groups with `players: []`, and the template path only sets `players`, so every Stations starter publishes with empty groups and players get no stops (verified).
  - Fix starter "Class-day 75": it has 3 groups but its stations rotate only g1 and g2, so Group C never rotates (verified). Make it 2 groups, or 3 stations.

  Validation (the logic worker's `validatePlan`): a Stations block with an ungrouped plan player, an empty group, or a group missing from the rotation is a publish **error**. The builder offers "Split into N groups" inline.

- **R8. Copied drills.** A copied plan keeps its drill references. A reference to an archived or missing drill is flagged on its block: "Archived drill: restore or replace". It is never dropped silently.

## B. Publishing

- **R9. Publish needs a clean save:**
  - no save pending, failed, offline or stale;
  - no validation errors;
  - one publish at a time, so a double tap does nothing;
  - the body sent is exactly the one the coach sees.

- **R10. Time over the end is a warning, not an error.** The warning names the late blocks ("Past 5:00") and offers "Extend the practice to 5:10", which updates the event. The coach may run long on purpose.

- **R11. Who is told.**
  - Publishing notifies the players in the plan. Coaches are not notified.
  - The confirm counts only who will actually be told. Today it says "Tells 8 players and 3 coaches" but writes 8 notifications (audit).
  - Republishing notifies only when a time, place, group or the player's own stops change. A wording-only change notifies nobody (this exists).

- **R12. Published plans are frozen.** Publishing snapshots each referenced drill's name, goal, setup, scoring and diagram into the version body. Players, print and Run read the snapshot.
  - Today drills are resolved when the page is read (`loadPlanDrills`, `data/practice-plan.ts:214`, verified), so editing or archiving a team drill silently changes a plan players already have.
  - The builder says "Drill updated since publish" when the live drill differs from the snapshot.

## C. After publishing

- **R13. Edits after publishing are a draft on top of the live plan.**
  - Players, Run, print and "what players see" read the live version.
  - The coach sees "Edits not published", with Publish and "Discard edits". Discard edits reverts the draft to the live body.
  - Discard edits never republishes a drill that changed in the library since the publish: the draft is set back, players keep their drills, and the plan still reads "Edits not published" until the coach publishes (Codex review of PR #2714).
  - Run's time shift is built from the live body and leaves the draft as it is (the logic worker's fix 4).

- **R14. Two coaches editing at once.** Saves are version-checked, as today.
  - When a save comes back stale, the builder says "Coach X saved changes", reloads their version, and keeps this coach's unsaved changes as a recoverable copy ("Re-apply my changes"). Edits are never lost silently.
  - A save keeps a local copy until the server confirms it, and flushes on page hide and on navigation (the logic worker's added fix).

- **R15. The event changes after publishing.**
  - **Moved:** the calendar already notifies attendees (`notifyEventUpdate`, verified). Block times follow, because they are relative. No extra plan notification.
  - **Shortened so the plan runs over:** the coach sees "This plan now runs 30 min past the practice", with a one-tap Fix (trim or extend). Nothing is republished automatically.
  - **Cancelled:** players see the plan as gone (exists: DF-P-09 / DF-C-08, `practice-plan.ts:66`). Restoring the event brings the plan back.

- **R16. Deleting.**
  - Drafts can be deleted.
  - A published plan must be taken down first. The server and the database refuse a delete of a published plan (the logic worker's fix 8).
  - Taking a plan down tells its players.

- **R17. Past practices become a record.** After the event ends, the plan is read-only: no edit, publish or shift. "Repeat this plan" creates a copy for another practice (R3).

- **R18. Roster changes after publishing.**
  - A player who joins the team, or a plan player in no group, raises a coach banner: "2 players aren't in this plan", with Add. Add places them with the R7 balancing; the coach then republishes.
  - A departed player is pruned on the next save (R6).

## D. Roles and visibility

- **R19. Staff.** Any team coach, head or assistant, may create, edit, publish, take down and delete drafts, as today and as comparable products do.
  - Every publish records who published it, and the plan shows "Published by Coach X, Tue 4:12 PM".
  - A head-coach-only setting is out of scope.

- **R20. What a player sees:**
  - the team blocks, their own group and stops, notes written for players, and their own own-work lines;
  - never CoachHelm or coach reasoning (`why`), other groups' members, or anyone else's own-work lines.

  This holds in the app and in the database (the RLS worker's player function). The Note field says "Players see this".

## E. New features (owner, 2026-12-01: "extend the abilities and function and UI")

Ranked by value, and grounded in the competitor research (Clippd, Toptracer, TrackMan, Arccos, TeamBuildr).

- **F1. Practice insights (coach only).**
  - **What it shows:** minutes planned for each area (putting, short game, bunker, approach, tee, course, fitness, mental) across the last 2, 4 or 6 weeks of published plans. Beside each area is the team's strokes-gained (SG) trend for the same period, and per player for each player's own work.
  - **How it reads:** for example, "40% of minutes on putting · SG putting +0.3 since 1 Oct".
  - **Where the area comes from:** the block's drill area, else the block's stated area, else unassigned. Unassigned is shown honestly; it is never guessed.
  - **Visibility:** coach only. A player's SG weaknesses never reach other players.

- **F2. Planned hours (college; the page says "Planned hours", since Calendar's Practice hours is the attended log).** A weekly sheet of team practice minutes from published plans, for the compliance office. Each week shows the day, start, end, minutes and which blocks were own work, with a total against 20 hours.
  - It is labelled as a draft for compliance, not as a certified record.
  - It exports to CSV or PDF.

- **F3. Own-work completion.**
  - **Player:** marks each of their own-work lines as done.
  - **Coach:** sees not started, done and overdue for each player, plus a team roll-up next to "Seen by".
  - **Deadline:** overdue begins at the end of the practice day, in the team's zone.

- **F4. Make-up plans.** Wire up the existing database functions (`golf_practice_makeup_create`, `_complete`, `_my_makeups`).
  - **Removed 23 Dec 2026** (owner: "No practice makeup's"). The database
    functions and rows remain.
  - **Coach:** for a player who missed practice, makes a make-up from the published plan, with a due date.
  - **Player:** sees it on their Practice home and completes it.
  - **Coach:** sees whether it was completed.

- **F5. Scored drills and team tests.**
  - **What it is:** a drill can carry a score format: makes out of N, points, or proximity.
  - **Entering scores:** in Run (coach) or on the player's plan.
  - **Benchmarks:** trend over time, private to the team.
  - **Weighting:** kept separate from tournament SG and weighted below rounds. It never feeds tournament stats or anything recruiting-facing.

- **F6. Scheduled publish.** "Publish at 8 PM the night before", which can be cancelled until it fires.

- **F7. Run alerts.** At each block change, a local notification from the iOS app on the lock screen ("Next: Putting rotation, 3:50"), so the coach can keep the phone in a pocket.

## Who does what

| Rules | Owner |
|---|---|
| R1–R8 (creation sheet, `practice-create.ts`, starter fixes, group fill on create, R4 extend prompt at create) | creation redesign worker (`agent/practice-create-redesign`) |
| R7 validation, R9, R10, R11, R13, R14, R16, R19 (published by) | logic worker (`agent/practice-logic-fixes`) |
| R20 (database part) | RLS worker (`agent/practice-player-rls`): the player function also returns nothing for a taken-down plan or a cancelled event |
| R12 (drill snapshot), R15 (shortened event), R17 (read-only past), R18 (roster banner) | follow-up lifecycle PR, started when the logic PR is done (with the plan, Run and print redesign) |
| Rendering warnings and banners on home and library | home and library worker, plus the follow-up |
| F1 insights, F2 hours | insights worker (`agent/practice-insights`): new files only, starts now |
| F3 completion, F4 make-ups | wave 2, after the logic and creation PRs land |
| F5 scored drills, F6 scheduled publish, F7 Run alerts | wave 3 |
