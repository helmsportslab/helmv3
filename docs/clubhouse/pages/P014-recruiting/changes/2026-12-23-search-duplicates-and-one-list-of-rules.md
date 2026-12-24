# P014 — Changelog

## 2026-12-23 — Search that finds the row, one question before a double, one set of rules

```text
Design package: docs/clubhouse/pages/P014-recruiting/DESIGN.md
PR/commit:      agent/people-polish
Actions:        none new
Data impact:    none; prospects already saved are not touched
Held items:     the convention dead periods (the women's dates need the WGCA first)
```

### Changed

- Search looks at everything on a row: class, phone, stage and next step too.
  Words can come in any order ("2028 nc"), and a phone number is found however
  it is typed.
- Name puts last names in order, and a class is in the same order inside.
- The count at the top says visits still to come and steps that are late, apart.
  A committed prospect is never late.
- Adding someone who is on the list already asks once: Open, or Add anyway.
- A state that doesn't exist, half an email address and a phone number that is
  too short are refused in the form and by the save. A class that has finished
  school is asked about once and still saves, for a transfer. Values saved
  before this don't block an edit.
- Film over 50 MB is refused before it is sent. The page said 100 MB, and the
  file store turned those away at the end.
- The search and the stage come back when the coach returns, and one team's
  stage is no longer applied to another team's list.
- A link with `?prospect=` opens that prospect.
- CoachHelm uses the page's stage names, starts a new prospect at Watched as the
  page does, and can read 100 prospects at once.
- After July 31, 2027 the calendar line says the new dates aren't out yet. A test
  fails 60 days before that day.
