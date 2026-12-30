# 2026-12-23 — classes

## 2026-12-23 — One term at a time, and an edit saves only what changed

```text
Design package: none (fixes from the December audits)
PR/commit:      #3156
Contract IDs:   CH-12309, CH-12873 (new); CH-12503 (changed)
Actions:        no new action
Data impact:    an edit sends only the fields that changed; a new time can start today and keep the weeks before it; Delete all covers this term only; no migration
Held items:     none
```

### Changed

- **The deck** lists this term. Earlier terms are under "Past terms", and Delete
  all classes covers this term only.
- **The week** shows all seven days, weekend last.
- **Clashes** are one count, with the event type's icon and a range that reaches
  the last class.
- **Import** reads the class name and the room from their own places on the
  line, and the review shows the line it read.
- **New times on a class under way** ask whether they start today or cover the
  whole term.
- **An edit** saves only what changed, so two edits at once don't undo each
  other.
- **Term dates** offered as typical say so, and ask to be checked against the
  college's calendar.
- **Class status** is one quiet line until the coach sets the term.
- **Putting a term or a break right** brings back a class that the wrong dates
  had taken off the calendar completely. If the team's time zone can't be read,
  no meeting moves.

### Verification

Tests written first for each fix. No picture or phone check on the build
machine.
