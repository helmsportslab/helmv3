# Team Hub "Next up": screens to capture

> RD-003 (2026-12-23): the pictures to capture are now the board and its
> workspaces (design pictures `r6_c-*`); this list is the pre-board set.

No browser could render this package, so nothing here has a picture yet. Capture
each row twice: from `prototype.html` (the reference) and from the build, in
WebKit or Safari, at **desktop 1440 × 900** and **iPhone 390 × 844**. Light for
every row; dark for the rows marked ◐. File name:
`<tab>-<role>-<state>-<width>[-dark].png`.

**Prototype controls** (toolbar at the top of `prototype.html`): Role (Coach /
Player), Device (Desktop / Phone), Data (Full / Quiet / First run / Loading /
One failed / Several failed), option 1 "Next up" (the pick; ignore 2 and 3),
then the tabs inside the page. Toggle Reduce Motion in the toolbar to check the
fade mode.

## 1. Every tab × role × data state

| Tab | States | Roles | Notes |
| ----- | -------- | ------- | ------- |
| Home | Full ◐, Quiet, First run ◐, Loading ◐, One failed, Several failed | coach, player | Full with a trip, and with no trip (Up next card) |
| Announcements | Full, empty, Loading, One failed | coach, player | Coach desktop shows the read margin; coach phone the faces line |
| Travel | Full ◐, no hotel, trip missing (bad `?trip=`), empty, Loading, Several failed | coach, player | Coach: Travelers card with a class clash row |
| Documents | Full, uploading, empty, Loading | coach, player | Desktop drop zone vs phone "Tap to add files" |
| Tasks | Full, player all done, empty, Loading | coach, player | Coach: one row expanded to "Not done yet" |

About 30 states per role per width: roughly 120 light frames plus about 20 dark.

## 2. Interactions (before / after pair, or a short recording)

| # | Where | Action | After shows |
| --- | ------- | -------- | ------------- |
| 1 | Tab bar | Home → Tasks, then Tasks → Travel | thumb travel; panel slides in from the right, then from the left |
| 2 | Any tab | scroll down, switch away and back | the same scroll position |
| 3 | Any tab | press the current tab | scrolls to top |
| 4 | Your queue (player) | Got it | Acknowledged pop, row leaves, Posts badge drops by 1 |
| 5 | Tasks (player) | tick a task | row slides out, "Task done" toast with Undo; Undo brings it back |
| 6 | Tasks (coach) | expand a row | "Not done yet" names, Remind, Delete task |
| 7 | Announcements (coach) | ⋯ → Delete | confirm sheet "Players can no longer see it. This can't be undone." |
| 8 | Documents (coach) | add a file | Uploading… bar, then the row in its folder |
| 9 | Several failed | Try again | banner and failed cards back to skeleton, then filled |
| 10 | Tasks (coach) | open the tab | board figures count up from 0 |

## 3. Modes

| Mode | Capture |
| ------ | --------- |
| Reduce Motion | Interactions 1, 4, 5 as recordings: fades only, no slide, no counting |
| Keyboard | Tab bar focused, Right, Right, End: focus ring on the chosen tab |
| VoiceOver | Tab names with badge counts ("Tasks, 2"); a count-up reads its final value |
