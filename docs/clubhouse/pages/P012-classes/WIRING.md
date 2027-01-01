# P012 — Classes: wiring map

<!-- clubhouse:release-audit:start -->
## Current ownership audit — 2026-10-06

Root: `src/clubhouse/screens/classes`. The AST inventory found 10 source
files, 6 overlay/control sites and 0 motion nodes. Classes list, class editor,
import review and schedule synchronization.

Exact call sites, direct package imports, responsive styles and mapped tests
are in the [all-page audit](../../ALL_PAGE_AUDIT.md#p012-classes). Shared
Modal/Menu/PhoneScreen owners and shell behavior are audited once there;
counts include wrappers rather than unique popups.
<!-- clubhouse:release-audit:end -->

## Entry point

```text
Route:                   /golf/dashboard/classes
Page:                    src/app/golf/(dashboard)/dashboard/classes/page.tsx (force-dynamic; a player profile with the
                         dashboard role player -> ClubhouseClassesRoute, everyone else -> nothing; LegacyClassesPage was
                         deleted with Fairway on 2026-11-14, #2527)
Clubhouse route adapter: src/clubhouse/routes/classes.tsx ClubhouseClassesRoute (session, team; no player profile -> nothing;
                         no team, or a team where the member is not a player -> the no-team page, CH-12305)
Server loader:           src/clubhouse/data/classes.ts loadClasses (one read for the player), with its pure steps in
                         classes-shape.ts; each failed read logs through chLogServer('classes', …) and is flagged, never
                         thrown. The loader throws only when it can find no academic term for the day
Screen:                  src/clubhouse/screens/classes/Classes.tsx (the live wrapper) -> ClassesView.tsx -> ClassesCrh.tsx,
                         ClassesWeek.tsx, parts.tsx, ClassForm.tsx, ClassDetail.tsx and ImportSchedule.tsx; since P-10 class awareness (2026-10-25)
                         also ClassStatusPanel.tsx, ClassStatusDetail.tsx, ExamSheet.tsx and NoClassTodaySheet.tsx
Skeleton:                src/clubhouse/screens/classes/ClassesSkeleton.tsx (CH-12401), from classes/loading.tsx (always;
                         Fairway's skeleton for anyone else went with Fairway on 2026-11-14)
Route error:             src/app/golf/(dashboard)/dashboard/classes/error.tsx (the shared RouteErrorBoundary)
Legacy page:             none since 2026-11-14 (LegacyClassesPage.tsx was deleted; it is in the tag
                         archive/fairway-2026-11-15)
```

## End-to-end graph

```text
UI (ClassCard, AddTile, the header's Import schedule and Add class, ClassForm, ClassDetail, ImportSchedule, the remove question, Delete all classes and its question, SyncStatus)
↓
Action (a handler in ClassesView: save.run, remove.run, removeAll.run, doImport.run, or syncClasses; the import's reader runs in ImportSchedule itself)
↓
Client controller: useAction (offline refusal CH-1903, slow notice CH-1902, chReport + error toast with Retry + haptic).
                   Every follow-up (the list, the open sheet, the calendar flags, the imported view) is INSIDE the action
                   function, so Retry does it too. A save does not wait for the calendar: it starts the sync (its own
                   useAction) and returns.
↓
Writes: ChClassesWrites, createLiveClassesWrites (writes.ts), one method per write: save, remove, removeAll, sync, importRows, read
↓
Data actions: golf_player_classes through the RLS-scoped browser client; src/app/golf/actions/calendar-sync.ts
              (syncClassToCalendar, removeClassFromCalendar); src/app/golf/actions/schedule-image.ts
↓
Data: golf_player_classes, golf_events (the class events, tagged [class:<id>])
↓
Contract outcomes: CONTRACT.md (Bridge IDs 12ccii, catalog CH-12xxx)
↓
Bridge: recorded, not wired (D-68)
↓
Tests: src/clubhouse/__tests__/classes.test.tsx
```

## Actions

Each action's record is in `config/clubhouse/pages/P012-classes.json`
(`actions`), and the whole list is readable in
`docs/clubhouse/generated/CLUBHOUSE_ACTION_MAP.md`. Offline, every write is
refused before anything is sent (the shell's 10703, CH-1903; 120703). Every
failure toast carries Retry, which runs the whole action again (121401).

| Action | Control | Handler | Service | Data | Contracts |
| --- | --- | --- | --- | --- | --- |
| ACT-P012-SAVE-CLASS | Add class or Save changes in the form (Enter in a field saves too) | `ClassForm` `submit` → `onSave` → `save.run` (`saveAction`) | `writes.save`: an insert under the row id the sheet made, or an update by id and player, on golf_player_classes; then the save starts the calendar sync without waiting | golf_player_classes | rules 120501 to 120507 · done 120901 · refused 120601 · text kept 121201 · same row after a lost answer 121404 · hidden update 120609 · Retry 121401 |
| ACT-P012-SYNC-CALENDAR | Started by a save or an import; Retry sync in the header and in a class's sheet; the toast's Retry | `syncClasses` → `sync.run` (`syncAction`), one call per class | `writes.sync` → `syncClassToCalendar`, or `removeClassFromCalendar` for a class with no start or no end time | golf_events (tagged [class:<id>]) | adding 120203 · not on the calendar 120602 · not waited on 121501 · from its term 121502 · no time 121503 · wrote nothing 120610 · stored start 121402 · flag held for the visit 121504 |
| ACT-P012-REMOVE-CLASS | Remove class in the question (opened from a class's sheet, with the warning haptic first) | `removeAction` → `remove.run` | `writes.remove`: `removeClassFromCalendar(id)` first, then the delete by id and player, only if the calendar removal worked | golf_events, golf_player_classes | question 121101 · done 120901 · refused 120603 · the class leaves the list only when both landed · Retry 121401 |
| ACT-P012-REMOVE-ALL | Delete all classes in the question (opened from the button under the deck, with the warning haptic first) | `removeAllAction` → `removeAll.run` | `writes.removeAll`: `removeClassFromCalendar(id)` for every class, then one delete of the rows that came off the calendar (by id and player, returning the rows), then a read-back for any row the delete did not return | golf_events, golf_player_classes | question CH-12503 · nothing deleted CH-12005 · half-way CH-12006 · done 120901 · Retry 121401 (the manifest entry follows the registry sync, which mints these Bridge IDs) |
| ACT-P012-IMPORT-SCHEDULE | Import N classes in the review, once no row has a problem (CH-12115) | `ImportSchedule` `onImport` → `doImport.run` (`importAction`) | `writes.importRows`: `golf_import_player_classes` (the browser's own read, skip and insert when it is missing): skips a row whose name, term, days and times are saved already, one insert of the rest; then starts the sync per class from its own start (`syncStartFor`) | golf_player_classes | refused 120604 · skipped 120515 · all there 120406 · result 120902 · starts 121502 · text kept 121201 · Retry 121401 |
| ACT-P012-READ-SCHEDULE | Read schedule (pasted text), a chosen or dropped file | `ImportSchedule` `run` (its own state, not `useAction`; a late answer after the sheet closes is dropped) | `readScheduleLive`: `parseScheduleText` for pasted text, TXT and PDF text (PDF.js in the browser), `extractClassesFromScheduleImage` for a screenshot | nothing is saved by a read | nothing pasted 120510 · file 120511 120512 · reader 120513 120514 120608 · reading 120202 · offline 120701 · slow 120702 |
| ACT-P012-TRY-AGAIN | Try again on the classes' notice and on the team events' notice | `InlineNotice` → `router.refresh` | the server route, read again | (every read) | 120605 · 120606 · recovery 121403 |

## Components

| Path | Purpose | States |
| --- | --- | --- |
| `screens/classes/ClassStatusPanel.tsx`, `panel-model.ts` | P-10: the player's Class status panel (now, what coaches see, the sharing switch, No class today) | — |
| `screens/classes/ClassStatusDetail.tsx`, `ExamSheet.tsx`, `exam-form.ts` | P-10: a class's Use for class status switch and its exams | — |
| `screens/classes/NoClassTodaySheet.tsx` | P-10: No class today | — |
| `screens/classes/class-status-writes.ts` | P-10: the player's own RLS-scoped writes | — |
| `screens/classes/TermSheet.tsx`, `term-form.ts`, `TeamBreakSheet.tsx`, `InClassSheet.tsx`, `TodayStrip.tsx`, `in-class-model.ts` | P-10, coach: the term, a team break and In class now, opened from Coach Home | — |
| `screens/classes/own-changes.ts` | What this page has just saved or removed, kept over a server list read before it: a calendar write answers with the page as it was read while that write ran | — |
| `screens/classes/sheet-focus.ts` | Where focus goes when a save is refused, when a sheet's opener has closed, and when a key goes with its own answer | — |
| `screens/classes/ClassesCrh.tsx` | The term card with its week bar and Soon list, Today, and Overlaps (each opens its event) | CH-12202, CH-12207 |
| `screens/classes/ClassesWeek.tsx`, `data/classes-week.ts` | Next up, Your week (the timetable), Golf during class, Exams, Open time and a class's meetings left; the model is pure and every figure is counted from rows the page read | CH-12207, CH-12210 |
| `screens/classes/exams.tsx` | The player's exams: the read, the list and the remove question, in a class's sheet and in the status card | CH-12210, CH-12570, CH-12076 |
| `screens/classes/Classes.tsx` | The live wrapper: server data and the live writes | — |
| `screens/classes/ClassesView.tsx` | The container: header, first run, the failed-read notice, overview, deck, Delete all classes, side column, every sheet, the calendar flags and every action | CH-12201, CH-12208, CH-12209, CH-12301, CH-12203, CH-12501, CH-12503, CH-12005, CH-12006, 120407 |
| `screens/classes/parts.tsx` | `ClassCard`, `CoachNote`, `SyncStatus` | CH-12303, CH-12304, CH-12403, CH-12601, CH-12701, CH-12801, CH-12802 |
| `screens/classes/ClassForm.tsx` | Add and edit, and the discard question | CH-12101 to CH-12109, CH-12502, CH-12703, CH-12804 |
| `screens/classes/ClassDetail.tsx` | One class: when, where, its next meetings, Edit and Remove | 120103, 121503 |
| `screens/classes/ImportSchedule.tsx` | The import's steps (pick, reading, review, error, imported) and `ImportedView`; a review row opens `ClassForm` | CH-12110 to CH-12116, CH-12204, CH-12307, CH-12402, CH-12705, CH-12805, CH-12901, CH-12902, 120902 |
| `screens/classes/import-read.ts` | The reader: `screenFile`, `classifyReadError`, `readScheduleLive` | CH-12111 to CH-12113 |
| `screens/classes/writes.ts` | The writes interface and `createLiveClassesWrites`; `newClassId`; preview and tests pass their own set | — |
| `screens/classes/ClassesSkeleton.tsx` | Route skeleton | CH-12401 |
| `screens/classes/ClassesNoTeam.tsx` | A player on no team (a server component) | CH-12305 |
| `routes/classes.tsx` | Route adapter | CH-12305 |
| `data/classes.ts`, `data/classes-shape.ts` | The loader and its pure steps: term, week, overlaps, the draft's checks, `syncStartFor`, `importKey` | CH-12201, CH-12202, 122101 |

## Hooks

| Path | Type | Used by |
| --- | --- | --- |
| `src/clubhouse/lib/use-action.ts` (`useAction`, `normalise`, `friendlyReason`) | Clubhouse | ClassesView (save, remove, import, sync) |
| `src/clubhouse/lib/use-phone.ts` (`useChPhone`) | Clubhouse | ClassesView, Modal |
| `src/clubhouse/shell/phone-chrome.tsx` (`PhoneTop`, `useBackFromMore`) | Clubhouse | ClassesView |
| `src/clubhouse/lib/haptics.ts`, `track.ts` | Clubhouse | throughout |

There are no realtime hooks: the page is read once on the server.

## Services / server actions

| Name | Path | Existing/New/Held | Purpose |
| --- | --- | --- | --- |
| syncClassToCalendar | actions/calendar-sync.ts | Existing (shared with the Fairway Classes page until 2026-11-14) | a diff-upsert of the class's weekly meetings on the team calendar, over the class's term window or from `semesterStartDate`; it deletes occurrences it no longer generates |
| removeClassFromCalendar | actions/calendar-sync.ts | Existing (shared) | deletes the events tagged with the class |
| extractClassesFromScheduleImage | actions/schedule-image.ts | Existing (the current importer's reader) | reads a screenshot with the vision model |
| parseScheduleText, generateClassColor | lib/utils/schedule-parser | Existing helpers | pasted, TXT and PDF text; the stored color |
| inferTermForImport, parseSemesterDates | lib/golf/semester | Existing helpers | the term in progress and every term's window |
| isClassEvent | lib/calendar/class-events | Existing helper | keeps a class meeting out of the team's week |
| homeClock | src/clubhouse/data/home.ts | Clubhouse (Home's) | the team's zone |

## Data resources

### DATA-CLASSES

```text
Tables:   golf_player_classes (id, class_name stored as "CODE - Name", instructor, days, start_time, end_time,
          building, room, credits, color, notes, semester, created_at; player_id and team_id on insert),
          golf_events (the team's non-class events for the week, read, cancelled ones dropped in the shape step;
          the class events the sync writes), golf_team_settings (timezone), golf_event_attendance (only when the
          week has a meeting and the count function is not deployed: which meetings invite anyone, D2-8); the
          server actions also read golf_players and golf_team_members
RPCs:     golf_event_attendance_counts (migration 20261017102000, applied in production 2026-11-15), only when the week has a meeting
Storage:  none by this page (a screenshot goes to the vision action in slices)
Realtime: none
Cache:    none; the page is force-dynamic, and a change that lands updates the list in place without reading again
RLS:      the RLS-scoped client for the reads and the three direct writes: the baseline policies let only the owning
          player insert, update or delete a class, and let its player and an active coach of the team read it; the
          server actions check the caller first (120803)
Read path:  the loader, on the server, in one pass (122101); both lists are limited to 500. A week with a meeting
            adds one read after the events: its invite count (D2-8), and a failed count hides nothing
            A class that could be missing from the calendar adds one read of the player's own class meetings this term;
            when that read fails or comes back full, no class is named as missing
Write path: the browser client to golf_player_classes, and the server actions above, through writes.ts
```

### DATA-CLASSES-AHEAD

- `loadAhead` in `data/classes.ts` reads the team's trips, tournaments and
  qualifiers from this week's Monday to the end of exams (`golf_events`) and
  Team Hub's own trips (`golf_travel_itineraries`, the columns Home reads). All
  are under the player's own policies; no new table, column or function.
- A trip linked to an event is that event, widened to when the team leaves and
  is back. An event outside that list (another type, or other dates) is read by
  its id. A trip whose event is cancelled, or not the player's to see, is left
  out.
- If any of these reads fails, Golf during class says so and is never "no
  trips".
- The same trips feed the timetable, Overlaps, Next up, Open time, the term's
  marks and the warning in the class and exam forms, so no two disagree.
- The team's other events are read for this week and 14 days on (`through`).
  Next up names nothing after that day, since a practice could be missing.
- Once nothing is left of this week, the timetable and Overlaps are next
  week's and say so (`weekShown`). Open time is the next five weekdays.
- Exams are read in the browser (`useExams`), as the class sheet reads them.
  Until the first answer the Exams card waits; a failed read says so there, and
  Open time says exams aren't counted.

## Held dependencies

None. The board's grade, next deadline and Share with coach, and a sync status
column, each need an owner decision or new data (Q-75); none is written. Delete
all classes needs neither: it uses the same table and the same server action as
Remove (no migration).

## Impact notes

- `syncClassToCalendar` and `removeClassFromCalendar` were shared with the
  Fairway Classes page until its deletion on 2026-11-14, and are still shared
  with the calendar. The remove order (calendar first, then the row) was the
  Fairway page's.
- P-10 class awareness (2026-10-25) adds the player's own RLS-scoped writes in
  `class-status-writes.ts` (`golf_player_class_settings`,
  `golf_class_exceptions`, `golf_player_classes`' status switch and exams). The
  coach's term, team break and In class now sheets (`TermSheet`,
  `TeamBreakSheet`, `InClassSheet`, `TodayStrip`) live in this folder but are
  opened from Coach Home's class line (`screens/home/ClassHomeLine.tsx`), not
  from this page.
- Every follow-up to a write lives inside its `useAction` function. Anything
  added after `await x.run()` in a handler is skipped when the toast's Retry
  lands (121401).
- A save passes no start on purpose: the sync deletes the occurrences it no
  longer generates, so a start of next Monday would drop the meetings already
  held. An import's start is next Monday only where `syncStartFor` says the
  sync's window for it is the class's own term (the sync re-derives another term
  when a start leaves a label with under 21 days, `lib/golf/semester.ts`); if
  `parseSemesterDates` changes, `syncStartFor` must follow (121502).
- Delete all classes repeats what Remove does, for a list, so the same rule
  holds: a class whose calendar events are still on the team calendar keeps its
  row. Its answer carries three lists (removed, kept, off the calendar), and the
  page applies exactly those, including on a half-way failure. A Retry replays
  the first attempt's classes: `removeClassFromCalendar` cleans up a class that
  is already gone and a delete of a missing row is not an error, so a Retry
  after a lost answer finishes instead of failing. It is off while any other
  Classes write runs.
- The row id is made by the page (`newClassId`) and travels with the insert;
  `golf_player_classes` has no uniqueness beyond its id, which is why a
  duplicate-key answer on it means "already stored" (121404).
- The calendar flags and each class's stored start are held in the page, not in
  a column: a reload forgets which classes failed to sync (121504), and an edit
  of an imported class syncs the whole term, past meetings included.
