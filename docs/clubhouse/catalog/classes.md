# Classes catalog (12xxx)

<!-- clubhouse:release-audit:start -->
## Catalog audit — 2026-10-06

Classes list, class editor, import review and schedule synchronization. Check
narrow day/time controls, long class names, import warnings, partial imports
and calendar-sync refusal.

See [current all-page evidence](../ALL_PAGE_AUDIT.md#p012-classes). Existing
checklist ticks and catalog identifiers retain their recorded scope. Automated
browser checks do not replace physical keyboard, gesture or
assistive-technology acceptance.
<!-- clubhouse:release-audit:end -->

Route: `/golf/dashboard/classes` (players). Coaches keep the Fairway page there;
the page gives a Clubhouse player the new screen and everyone else the current
one. Spec: `docs/clubhouse/phone/classes.md`. Boards: `design/handoff/Player -
Classes.html` and `Player - Classes - Mobile.html`.

The player's class schedule by term: where to be next, the term at a glance, the
week as a timetable, overlaps with the team's events, the trips that meet a
class, exams, open time, every class as a row, and the sheets to add, edit,
import and remove, and Delete all classes. A class is a row of
`golf_player_classes`, put on the team calendar by `syncClassToCalendar` and
taken off it by `removeClassFromCalendar` (the same tables and actions the
current page uses).

Where things live:

- Code: `src/clubhouse/screens/classes/` (`Classes` live wrapper, `ClassesView`,
  `ClassesCrh`, `ClassesWeek`, `parts`, `ClassForm`, `ClassDetail`,
  `ImportSchedule`, `import-read`,
  `writes`, `ClassesSkeleton`, `ClassesNoTeam`)
- Loader: `src/clubhouse/data/classes.ts` (`loadClasses`), with its pure steps
  in `classes-shape.ts` and `classes-week.ts`
- Route: `src/clubhouse/routes/classes.tsx`; page:
  `src/app/golf/(dashboard)/dashboard/classes/page.tsx` (`LegacyClassesPage.tsx`
  is the current page, kept for everyone else)
- Tests: `src/clubhouse/__tests__/classes.test.tsx`, `classes-kept.test.tsx`,
  `classes-dates.test.tsx` and `classes-faults.test.tsx`
- Preview: `/clubhouse-preview/classes`
(`?state=clear|empty|failed|partial|mixed|noteam|loading|failwrites|failsync|failpartial|read-notschedule|read-fault|read-none|read-warn`;
  the default is the board's Fall 2026 with the Pinehurst trip). Pasted text is
  really read by the current parser; a file is read as the state says

Saving a class and putting it on the calendar are two actions on purpose. A
failed sync's Retry only syncs; it never inserts the class a second time (audit
DATA-02: a sync failure once made a re-submit insert the class again; the
current page fixed it with `syncClassSafely`, and this page avoids it by
construction). A new class's row id is made in the browser when the sheet opens
and travels with the save, so a save that is retried (the toast's Retry, or Add
tapped again) after its answer was lost reaches the row it stored: a
duplicate-key answer (23505) on that id updates that row rather than adding a
second copy.

The calendar start is decided per class (`syncStartFor`). An import puts each
class on the calendar from next Monday, so a schedule read mid-term doesn't fill
it with meetings already held, but only where that day is inside the class's own
term and leaves it standing; a class in next term, one imported before its term
begins, or one in the last weeks of a term is put on the term's whole window
(the sync refuses, or re-derives another term for, a start outside it). A Retry
starts each class from where its failed attempt did; a save syncs the whole
term. A class with no start or no end time is not synced: it is taken off the
calendar (`removeClassFromCalendar`), and its card, sheet and the import result
say "no time set".

Delete all classes is `writes.removeAll`: the calendar first, one class at a
time (`removeClassFromCalendar`, which is safe to repeat and cleans up a class
that is already gone), then one delete of the rows that came off it, scoped to
the player. The current page's rule is kept: a class whose events are still on
the team calendar keeps its row, because once the row is gone nothing can target
its `[class:<id>]` tag. A class is reported deleted only when the delete
returned its row, or a read-back shows it is gone (a Retry after an answer was
lost); a failed delete, a row a policy hid and a read-back that fails are all
"off the calendar but still on your schedule". The page then drops exactly what
is gone, flags the rest, and Retry repeats the same classes.

Every write goes through `useAction`, so these belong to the shell as well:
offline refusal (CH-1903), slow saves (CH-1902) and the success and error
haptics (D-70). The sync is its own action: the save and the import do not wait
for it, so their sheets are free and their own slow-save notice is not held open
while the calendar is told.

## 120xx Error toasts

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-12001 | Adding or updating a class fails | "Couldn’t add GEOG 110" (or "Couldn’t update …") + the server's reason if it is a sentence, else "Nothing was changed. Try again." + Retry. The sheet stays open with what was typed; nothing is sent to the calendar. Done: "Class added" or "Class updated" | `useAction('classes.save')` → `writes.save` | classes.test › CH-12001 |
| CH-12002 | A class saved but did not reach the calendar (the sync failed, threw, wrote no meetings for a class that has them, was refused offline, or was skipped because another sync was still running, as when a class is saved while an import is being put on the calendar) | When the sync ran and failed, threw, or wrote no meetings for a class that has them: an error toast, "GEOG 110 is saved, but not on your calendar" + "GEOG 110: <reason>. Try again." (for an import: "1 of 4 classes are saved, but not on your calendar" and the names) + Retry, which syncs again from the same start and does not save again. Offline, the shell's CH-1903 toast says the same with "you’re offline" and its Retry syncs. While another sync is still running (a class saved while an import is being put on the calendar) there is no toast, because nothing has failed yet: the class is flagged and the header's Retry sync puts it there. In every case the class stays in the list with "Not on your calendar", the header says "1 class is not on your calendar" with Retry sync, and the class's sheet has the same notice and button, so a saved class is never off the calendar without the flag. The class is saved first ("Class added" shows at once) and the calendar is told in the background: the sheet is free meanwhile (CH-12403) | `useAction('classes.sync')` → `writes.sync` (`syncClassToCalendar`), started by the save and the import without waiting on them; the failed ids and the start each class was synced from are held for the visit (no column records them), so a Retry repeats what failed | classes.test › CH-12002 |
| CH-12003 | Removing a class fails (the calendar removal or the delete) | "Couldn’t remove STAT 201" + "Couldn’t take this class off your calendar: <reason>. The class was kept so you can try again." + Retry; the question stays open and the class stays. When the calendar part landed and only the delete failed: "It is off your calendar but still on your schedule. Try again to finish removing it." and the class is flagged "Not on your calendar". Done: "STAT 201 removed" | `useAction('classes.remove')` → `writes.remove`: the calendar first, then the row, so a retry finds it | classes.test › CH-12003 |
| CH-12004 | Importing the reviewed rows fails to save | "Couldn’t import your schedule" + "Nothing was saved. Try again." + Retry; the review stays as it was. Done: the "Schedule imported" view (no toast): how many classes are on the calendar and until when (each class's own term end), and which are not and why ("no meeting days", "no time set"). It does not wait for the calendar | `useAction('classes.import')` → `writes.importRows` | classes.test › CH-12004 |
| CH-12005 | Delete all classes changed nothing: no class could be taken off the calendar (every removal failed or threw), the connection dropped, or the write threw | "Couldn’t delete your classes" + "None of them could be taken off your calendar, so all 5 were kept: <reason>. Try again." (one class: "It couldn’t be taken off your calendar, so the class was kept: <reason>.") or, with no answer, "Nothing was deleted. Try again." + Retry. Every class stays, the question stays open, and no row was deleted (the calendar is done first, and a row is deleted only for a class that came off it). Retry repeats the same classes. Offline, the shell's CH-1903 toast says the same with "you’re offline". Done: "All 5 classes deleted" (one class: "Class deleted"), the page returns to CH-12301 | `useAction('classes.removeAll')` → `writes.removeAll` | classes.test › CH-12005 |
| CH-12006 | Delete all classes stopped half-way: some classes are gone and some are not | "3 of 5 classes deleted" + "ENGL 105 couldn’t be taken off your calendar, so it was kept. EXSS 188 is off your calendar but still on your schedule. Try again to finish." (names up to three, then "and more"); when every calendar part landed and no row could be deleted: "Couldn’t finish deleting your classes". What the answer says is gone leaves the list at once; a class that is off the calendar but still saved is flagged "Not on your calendar" (the header's Retry sync puts it back); the question stays open and counts what is left. Retry repeats the first attempt's classes: one already gone counts as removed, so it finishes the job and never deletes twice. A row is reported deleted only when it is shown to be gone: a delete that failed, a row a policy hid and a check that can't be read are not | `useAction('classes.removeAll')` → `writes.removeAll` (the delete returns its rows; a read-back says which are left) | classes.test › CH-12006 |
| CH-12070 | The sharing switch's write is refused (class status, P-10) | A toast "Couldn’t share your class status" (or "Couldn’t stop sharing your class status") + "Nothing was changed. Try again."; the switch goes back to where it was | `ClassStatusPanel` via `useAction` | class-awareness-player.test › CH-12070 |
| CH-12071 | "No class today" is refused | A toast "Couldn’t mark no class" + "Nothing was changed. Try again."; the sheet stays open | `ClassStatusPanel` | class-awareness-player.test › CH-12071 |
| CH-12072 | Undo on "No class today" is refused | A toast "Couldn’t undo" + "You are still marked as having no class. Try again." | `ClassStatusPanel` | class-awareness-player.test › CH-12072 |
| CH-12073 | Tagging untagged classes with the term is refused | A toast "Couldn’t tag your classes" + "Nothing was changed. Try again." | `ClassStatusPanel` | class-awareness-player.test › CH-12073 |
| CH-12074 | A class's "Use for class status" switch is refused | A toast "Couldn’t change class status for this class" + "Nothing was changed. Try again."; the switch goes back | `ClassDetail` | class-awareness-player.test › CH-12074 |
| CH-12075 | Adding an exam is refused | A toast "Couldn’t add the exam" + "Nothing was changed. Try again."; the sheet stays open with what was typed | `ClassDetail`, `ExamSheet` | class-awareness-player.test › CH-12075 |
| CH-12076 | Removing an exam is refused | A toast "Couldn’t remove the exam" + "It is still on your list. Try again." | `ClassDetail` | class-awareness-player.test › CH-12076 |
| CH-12077 | Deliver now is refused (the panel's Pushes during class row) | A toast "Couldn’t deliver them" + "They will arrive when class ends. Try again."; the button stays | `ClassStatusPanel` | class-awareness-player.test › CH-12077 |

## 121xx Validation

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-12101 | Save with no course code | "Add the course code, for example STAT 201." beside the box (`role="alert"`, `aria-invalid`); focus goes to the first field that needs it | `checkDraft` | classes.test › CH-12101 |
| CH-12102 | Save with no course name | "Add the course name." | `checkDraft` | classes.test › CH-12101 CH-12102 CH-12103 |
| CH-12103 | Save with no term | "Choose the term this class is in." | `checkDraft` | classes.test › CH-12101 CH-12102 CH-12103 |
| CH-12104 | The end is not after the start | "Ends must be after it starts." | `checkDraft` | classes.test › CH-12104 CH-12105 |
| CH-12105 | A start with no end, or an end with no start | "Add both a start and an end time, or leave both empty." | `checkDraft` | classes.test › CH-12104 CH-12105 |
| CH-12106 | Credits that are not a whole number from 0 to 12 | "Credits is a whole number from 0 to 12." | `checkDraft`, `parseCredits` | classes.test › CH-12106 |
| CH-12107 | A class at exactly another class's days and times | "STAT 201 already meets at exactly this time. Change the days or times, or edit that class." under Days; nothing is sent. Editing a class never counts against itself, and only a class in the term the form is set to counts (a class with no term is in the current term) | `checkDraft`, `overlapsAmong` | classes.test › CH-12107 |
| CH-12108 | A class that overlaps another class without being the same | A note in the sheet, "Overlaps another class: STAT 201 on Tue, Thu." It doesn't block the save (amber, never red). Only classes in the term the form is set to count | `ClassForm`, `overlapsAmong` | classes.test › CH-12107 CH-12108 |
| CH-12109 | A class overlaps a team event this week (in the form, or among the imported classes) | "Overlaps the team: Practice on Mon, …. Only this week was checked. Your coach can see your classes." Imported: "3 overlaps with the team this week." and the first two. It doesn't block. The events are this week's, so only a class in this term can overlap them: a form set to another term, or an imported class in next term, shows none | `conflictsOf` over the team's events for Monday to Sunday | classes.test › CH-12001, CH-12109 |
| CH-12110 | Read schedule with nothing pasted | "Paste your schedule text first." under the box | `ImportSchedule` | classes.test › CH-12110 |
| CH-12111 | A file over 12 MB | "That file is too large" + "Use a file under 12 MB. A screenshot of the schedule page is usually under 2 MB." + Choose another file / Paste text instead. Refused before anything is sent | `screenFile` | classes.test › CH-12111 CH-12112 |
| CH-12112 | A file that is not an image, PDF or TXT | "We can’t read that file type" + "Use a PNG, JPG or WebP screenshot, a PDF or a TXT file, or paste the text." | `screenFile` | classes.test › CH-12111 CH-12112 |
| CH-12113 | The reader says the image is not a class schedule | "This doesn’t look like a class schedule" + the reader's sentence + Choose another file | `classifyReadError` | classes.test › CH-12113 CH-12114 |
| CH-12114 | The reader finds no classes | "No classes found" + "We read it but couldn’t find course codes or times. Try pasting your schedule text." + Paste text | `ImportSchedule` | classes.test › CH-12113 CH-12114 |
| CH-12115 | A class in the import review can't be saved as it is: no days, no time, or an end before its start | "Read 5 classes · Fix 1 before you import" under the term; Import waits and points to the line. Each row opens the class form, and "Online or arranged" is an answer | `ImportSchedule` | classes.test › CAL-C33 CH-12115 |
| CH-12116 | The import's term has already ended | "Spring 2026 is over. Is this the right term?" in place of its dates. The import is not held | `ImportSchedule` | classes.test › CAL-C34 CH-12116 |
| CH-12170 | An exam ends at or before it starts | "The exam must end after it starts." under the form | `validateExam` (`exam-form.ts`) | class-awareness-player.test › CH-12170 |
| CH-12171 | An exam is longer than 4 hours | "Exams can be up to 4 hours." | `validateExam` | class-awareness-player.test › CH-12171 |
| CH-12172 | An exam's date is outside the confirmed term (classes start to exams end) | "Pick a date in Fall 2026." | `validateExam` | class-awareness-player.test › CH-12172 |
| CH-12173 | An exam's date is in the past | "Pick today or a later day." | `validateExam` | classes-faults.test › CH-12173 |

## 122xx Didn't load

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-12201 | The player's classes don't load | A page card: "Classes didn’t load" + "Nothing you saved is lost. Try again." + Try again (asks the server again, and says so while it runs). It never reads as "no classes"; the head keeps Import schedule and Add class (owner decision 2026-10-08), and Delete all classes is not offered beside a schedule the page can't show | `EmptyState tone="danger"`; `loadClasses` logs `chLogServer('classes', 'classes', …)` | classes.test › CH-12201 |
| CH-12202 | The team's events don't load | On the Overlaps card: "The team’s events didn’t load" + "Overlaps with practice and travel can’t be checked right now. Nothing has changed. Try again." + Try again. The classes still show; the overview draws no overlap count, no card is flagged, and the sheets claim no overlap | `OverlapsCard`; `chLogServer('classes', 'events', …)` | classes.test › CH-12202 |
| CH-12203 | A section crashes while drawing | "The term overview couldn’t be shown." (or "Your classes", "This week’s overlaps") + "The rest of the page is fine. Try again." + Try again | `SectionBoundary classes.term`, `classes.deck`, `classes.side` | classes.test › CH-12203 |
| CH-12204 | The reader fails or throws | "Reading the schedule didn’t finish" + "Your schedule can still be added with Paste text." + Paste text instead | `ImportSchedule` | classes.test › CH-12204 |
| CH-12207 | The team's events don't load and the day card is on the page | On This week: "Practice and travel didn’t load" + "Your classes are right. The team’s events for these days are missing. Try again." + Try again Golf during class and Open time say what they can’t show the same way | `RefreshNotice` in `ClassesCrh` and `ClassesWeek` | classes-dates.test › CH-12207, classes-week-view.test |
| CH-12208 | The team's saved term dates and breaks don't load | "Your team’s term dates didn’t load" + "The days here use the usual dates, so a break or the last day of classes may be missing. Try again." + Try again | `RefreshNotice` in `ClassesView`; `data.datesError` | classes-faults.test › CH-12208 |
| CH-12209 | The team's events and the term dates both fail | One notice under the head names both, with one Try again; each card marks its gap without a button | `PageRefreshNotice` | classes-faults.test › CH-12209 |
| CH-12210 | A class's exams don't load | In the class's sheet: "Your exams didn’t load" + "Nothing you saved is lost. Try again." + Try again, which reads the exams alone. The page’s Exams card says the same. It never reads as "no exams" | `InlineNotice` in `ClassStatusDetail`, `ClassesWeek`, `exams.tsx` | classes-faults.test › CH-12210, classes-week-view.test |
| CH-12211 | The days already marked don't load in the coach's No classes sheet | "The days already marked didn’t load" + "Nothing you saved is lost. Try again." + Try again. The form still works | `InlineNotice` in `TeamBreakSheet` | class-awareness.test › CH-12211 |
| CH-12205 | A screenshot is chosen by someone who hasn't allowed CoachHelm to share with Anthropic, and they choose Not now in the consent sheet (or the reader refuses for want of a grant) | "Not read" + "Not read. CoachHelm needs your permission before it shares a file with Anthropic." + Try again (asks again) / Paste text instead. Nothing is sent; a PDF, a TXT file and pasted text never ask | `ImportSchedule`, `useCoachHelmConsent` | classes.test › CH-12205 |
| CH-12270 | The player's class day didn't load | In the Class status panel: "Class status didn’t load." + Try again. The rest of Classes is untouched | `ClassStatusPanel` | class-awareness-player.test › CH-12270 |
| CH-12271 | The player's Pushes during class row | "Pushes during class" with "Held · Change" (or "Not held", "Off while sharing is off"); Change opens Settings > Notifications. With pushes waiting it counts them ("3 updates waiting") and offers Deliver now (44 px, the dark-safe green), which sends them, ticks, and reads "Delivered" for 2 seconds | `ClassStatusPanel` | class-awareness-player.test › CH-12271 |

## 123xx Empty

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-12301 | No classes yet | "No classes yet" + "Add your schedule so practice and travel are planned around it. Your coach sees when you’re in class. Your teammates don’t." + Import schedule. The head has Add class alone (the phone's plus has both), and the term card and Delete all classes are not drawn | `EmptyState size="page"` | classes.test › CH-12301 |
| CH-12302 | (retired 2026-11-07, the overlaps card has no empty line in the redesign) No class meets a team event this week | Retired: the overlaps card has no empty line in the redesign | (none) | (none) |
| CH-12303 | A class with no fixed meeting (online or arranged) | On its card: "Online or arranged. No fixed meeting." The week strip isn't drawn. A class with days but no start and end time is not this one: its card says "Add the time this class meets." and flags "No meeting time, not on your calendar", its sheet says "No time set" and "Not on your calendar: no time set", and it is taken off the calendar rather than synced (the server would put it there from 08:00 to 09:00) | `ClassCard`, `ClassDetail`, `writes.sync` | classes.test › CH-12303 CH-12304 |
| CH-12304 | A class with times but no days | "Add the days this class meets." and a flag "No meeting days, not on your calendar" (a class with no days has no meetings to put on the calendar) | `ClassCard` | classes.test › CH-12303 CH-12304 |
| CH-12305 | A player on no team | "You aren’t on a team yet" + "Your classes go on your team’s calendar so your coach can plan around them. Join a team, then add your classes." + Open team settings | `ClassesNoTeam` (server component) | classes.test › CH-12305 |
| CH-12307 | An import where every class is already on the schedule | "Nothing new to import" · "Already on your schedule" + "That class is already on your schedule, so nothing was imported. Remove the existing entry first to import again." Nothing is synced. A skipped class the page has never seen (an earlier attempt saved it and its answer was lost) is not a repeat: it joins the page and is synced like a new one. A class skipped for its name alone, with nothing saved at its times (a lab beside its lecture), is never called already there: "CHEM 101, Tue wasn’t added, because a class with the same name is already saved. Use Add class for it." | `ImportedView` | classes.test › CH-12307, classes-full-check.test |
| CH-12308 | Phone: no class meets today | Above the deck: "No classes today · next Tuesday, Oct 6" and that day's classes (time, name, room · code), each opening its class; with none in the next week, "No classes this week" | `TodayClasses` | classes.test › CH-12308 |
| CH-12309 | The term on screen has no classes, and an earlier one does | "No classes for Fall 2026 yet." with "Past terms, 4 classes" under it. Delete all classes isn’t drawn | `ClassesView` | classes.test › CH-12309 |

## 124xx Loading

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-12401 | The page is on its way | The head, the term card, the day's classes and the class list as cards the shape of the loaded ones, on the phone and on desktop. Overlaps isn't drawn, because a week often has none | `ClassesSkeleton` on `PageLoading` and `TileLoading`, via `classes/loading.tsx` | classes.test › CH-12401 |
| CH-12402 | A schedule is being read | "Reading your schedule…" + "Finding course codes, days, times and rooms" over a page with a scan line. It says what it is doing; the board's timed "Image received, Finding classes, Matching times" steps aren't drawn because they aren't progress | `ImportSchedule` (reading) | classes.test › CH-12110 CH-12402 CH-12705 |
| CH-12403 | Classes are being put on the calendar | In the header: "Adding to your calendar…" (`role="status"`) until they land | `SyncStatus` | classes.test › CH-12403 |

## 125xx Confirm

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-12501 | Remove class | "Remove this class?" + "STAT 201 comes off your schedule and your calendar. This can’t be undone." Keep it · Remove class (danger; "Removing…" while it runs) | `Modal` | classes.test › CH-12501 CH-12702 |
| CH-12503 | Delete all classes, this term’s only (the destructive row, with a bin icon, in the More menu on the Your classes heading, on the phone and on desktop). Not drawn with no classes (CH-12301) or when they didn't load (CH-12201); the More key is off while a save, an import, a remove, a calendar sync or a delete-all is running, because a write beside it would put back what was just taken off | "Delete all classes?" + "All 5 classes come off your schedule and your calendar. This can’t be undone." With classes in other terms too it names the term it covers ("All 4 Fall 2026 classes…") and leaves the others under "Past terms" (one class: "STAT 201 comes off your schedule and your calendar. This can’t be undone."). Keep them · Delete all classes (danger; "Deleting…" while it runs, when it can't be pressed again, and Esc and Close leave it open so a delete that is still going isn't hidden). The count is what is on the page now, so after a half-way delete (CH-12006) it says what is left. It closes when everything is gone | `Modal` in `ClassesView`; `writes.removeAll` | classes.test › CH-12503 |
| CH-12502 | Cancel or close a form that has changes | "Discard your changes?" + "What you typed here isn’t saved." Keep editing · Discard. The form comes back with what was typed if the answer is to keep editing. An untouched form closes without asking | `ClassForm` | classes.test › CH-12502 |
| CH-12504 | Start over in the import review, once it holds three or more classes or one came off (an emptied review, or one or two classes as read, starts over at once) | "Start over?" + "The 4 classes you reviewed are let go, and nothing is imported." Keep reviewing · Start over (danger). The review steps aside while it is asked and comes back as it was | `Modal` in `ImportSchedule`; Start over warns first | classes.test › CH-12504 |
| CH-12570 | The player removes an exam | "Remove this exam?" + "Remove STAT 201 exam on Dec 14?" Cancel / Remove | `ClassDetail` | class-awareness-player.test › CH-12570 |

## 126xx Motion

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-12601 | Hovering a class | On desktop the class takes the Ledger row tint (quick) and a deeper one on press (press), with no lift and no scale | `.ch-cl-card`, `--ch-ledger-row-press` | preview |
| CH-12602 | A schedule is being read | The page is drawn still while it is read; the sweep is gone (MOTION-AND-VISUAL 3.12) | `.ch-cl-read__doc` | preview |

## 127xx Haptics

| # | When | They feel | How | Test |
| --- | --- | --- | --- | --- |
| CH-12701 | A class is opened | Selection | `ClassCard` | classes.test › CH-12701 |
| CH-12702 | Remove class is tapped in a class's sheet | Warning, before the question | `ClassDetail` | classes.test › CH-12501 CH-12702 |
| CH-12703 | A day is chosen or cleared in the form | Selection | `ClassForm` | classes.test › CH-12703 |
| CH-12704 | Delete all classes is tapped | Warning, before the question; the question's own confirm is silent, and the success haptic follows the delete (the error haptic when it fails) | the `Menu` item (`feel: 'warning'`) in `ClassesView` | classes.test › CH-12503 CH-12704 |
| CH-12705 | The import switches between a file and pasted text | Selection | `Segmented` in `ImportSchedule` | classes.test › CH-12110 CH-12402 CH-12705 |

## 128xx Accessibility

| # | When | They get | How | Test |
| --- | --- | --- | --- | --- |
| CH-12801 | A screen reader moves through the deck | The page is labelled "Classes"; each class is one button named "STAT 201, Probability and Statistics, Tue, Thu 9:00–10:15 AM" (or "…, no fixed meeting") | `ClassCard`, `main aria-labelledby` | classes.test › CH-12801 |
| CH-12802 | The card's week strip | Hidden from screen readers; the button's name says the same in words | `ClassCard` (`aria-hidden`) | classes.test › CH-12802 |
| CH-12803 | The term overview | One labelled region: "Fall 2026, week 8 of 17, 13 credits · 5 classes, ends Dec 15"; the bars and the line are drawing and hidden | `TermBar` | classes.test › CH-12803 |
| CH-12804 | A save is refused | Each message is next to its field with `role="alert"` and the field is `aria-invalid` and described by it; focus moves to the first one | `ClassForm` | classes.test › CH-12804 |
| CH-12805 | The import's drop zone | A real button, so the keyboard opens the file picker too; a file dropped on it is read | `ImportSchedule` | classes.test › CH-12805 |
| CH-12870 | The Class status panel | A region named by its heading; "Coaches see" is one group read as "Coaches see Jonah Okafor: In class until 11:25 AM"; the sharing switch is a switch named "Share class status with coaches"; the book glyph is decoration | `ClassStatusPanel`, `ClassStatusRow` | class-awareness-player.test › CH-12870 |
| CH-12873 | Class status before the coach has set the term | One quiet line and the sharing switch, so a player can turn sharing off before anything is shared. The panel is drawn once a term is set | `ClassStatusPanel` | class-awareness-player.test › CH-12873 |

## 129xx Network and UX

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-12901 | A screenshot is chosen while offline | "You’re offline" + "Reading a screenshot needs a connection. Reconnect and try again, or paste the text, which works offline." + Try again (reads it once back) / Paste text instead. Pasted text and a TXT file are read on the device and don't need a connection | `ImportSchedule`, `isOffline` | classes.test › CH-12901 |
| CH-12902 | A read is slow | After 5 seconds, once: "This is taking longer than usual. Keep this open." Closing the sheet while it runs drops the answer | `ImportSchedule`, `CH_SLOW_SAVE_AFTER` | classes.test › CH-12902 |
