# P014 — Changelog

## 2026-12-23 — Dated notes, steps that always show, a table that fits

```text
Design package: docs/clubhouse/pages/P014-recruiting/DESIGN.md
PR/commit:      agent/people-majors (#3187)
Actions:        CTL-P014-040 to CTL-P014-043 (Log this call, Cancel, Save note, Add note)
Data impact:    a note is added to the prospect's notes through the changed-fields save; no schema
Held items:     a visit day on Calendar and Home (handed to those lanes)
```

### Changed

- Add note writes on the prospect's page. Each note goes on top with its day and
  the coach's name, and what was there stays as it was. If another coach saved a
  note in between, both are kept.
- Only the new words are checked for bad language, so one old note no longer
  stops every new one.
- After Call or Email is used, the page offers to log it.
- The box says every coach on staff can read it and players can't.
- On the phone a next step shows under every sort: quiet when it has no day or is
  far off. The count says how many are due.
- The desktop table stays inside its sheet, so no words are cut at its edges. In
  a narrow list hometown folds first.

### Limit

Notes still hold 5,000 characters in all. When they are full the page says so
and keeps what was typed.
