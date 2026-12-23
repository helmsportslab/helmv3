# P011 — Changelog

## 2026-12-23 — Rounds: one course under two names reads as one course

```text
Design package: none (root cause RND-C23)
PR/commit:      agent/rounds-one-course
Contract IDs:   CTL-P011-203 (Separate), CTL-P011-204 (Same course), CTL-P011-205 (Different course); CH-11021, 11022, 11941, 11942
Actions:        saveCourseName, removeCourseName (new): add or remove one line of the team's list
Data impact:    new table golf_course_same_names, HELD (20261223160000); no round is written
Held items:     the coach's choice shows only once the migration is applied
```

### Changed

- Course page, coach: when the player has rounds under another name that is
  likely this course, the page asks "Is Finley the same course?" with Same
  course and Different course. A joined name is listed ("Includes 2 rounds
  logged as Finley") with Separate. Each answer can be undone.
- Once joined, the two names count as one course for the team: the course page,
  the Rounds library's By course view, a round's history, the history beside a
  course at round setup, and the Stats course filter and toughest holes. The old
  name's address opens the course it counts as.
- A library course is always the one kept. Two library courses are never offered
  as one, and neither are names a number or a word like North tells apart.

### Not changed

- Rounds keep the name and the course they were logged with. A typed name is not
  rewritten to the library course at round start.
- With the migration not applied the list is empty and every page is as before.

### Verification

- same-course, course-names (loader, action and screen) tests; typecheck; lint.
- Not run: the pgTAP file, a browser.
