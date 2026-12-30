# P009 — Changelog

## 2026-12-23 — A confirmed squad can't change until it is reopened

```text
PR/commit:      branch agent/qualifiers-squad-lock
Contract IDs:   QUAL-C39
Actions:        setQualifierEntrants, setQualifierRoundCourses, updateRoundType and
                updateGolfQualifierDetails (its course) refuse a change to a confirmed squad; a save that leaves it alone
                goes through
Data impact:    20261223200000_golf_confirmed_squad_lock.sql (held, not applied) makes
                the database refuse the same changes. It adds only; no row changes
Held items:     the database file above
```

- Before: once a squad was confirmed its size and picks were fixed, but the
  players entered, the number of rounds and the courses, the qualifier's own
  included, could still change under it from the edit form, a round's type or
  CoachHelm.
- After: those are fixed too. The form shows them and says "The squad is
  confirmed, so the players, rounds and courses are fixed. Reopen the squad to
  change them." The name and dates still change, and scores still count.
- Not covered in the database: places on score, which the confirm writes itself.
