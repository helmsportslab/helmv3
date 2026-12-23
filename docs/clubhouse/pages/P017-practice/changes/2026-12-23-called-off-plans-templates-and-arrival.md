# P017 — Changelog

## 2026-12-23 — Called-off plans stay in reach, plans save as templates, and players see when to arrive

```text
Design package: none (Practice major issues)
PR/commit:      agent/practice-majors
Contract IDs:   PRAC-C5, PRAC-C10, PRAC-C13, PRAC-C28, CH-13287
Actions:        ACT-P017-SAVE-TEMPLATE
Data impact:    none; no migration
Held items:     moving a plan to another practice (needs a database change)
```

### Changed

- The time a player has to be there, from the plan's arrival minutes, shows on the
  player's plan, on the printed and shared plan, in Preview as a player and in the
  message sent when the plan is first published.
- A plan whose practice was called off stays on Practice, under Cancelled, for two
  weeks after its day. Its page says "Practice cancelled" and offers Use for another
  practice, which opens New plan with that plan ready to copy. It no longer offers
  Publish, Edit or Share, because players can't open it.
- Save as template is in the builder's menu on a phone, in Plan details on a
  computer, and on the plan's own page. Players, coaches, own work, tee times and
  the rain plan belong to the day, so they are left behind. Groups keep their names,
  and New plan fills them from the team's own.
- A template that can't be saved says why when the name is already used, or when the
  plan runs under 5 minutes or over 6 hours.
- A template's minutes are added up from its blocks when it is saved.
- A saved template that can't be opened is listed with why. It used to be missing
  from the page without a word.
- The card on Plan format that said "It learns as you go" is gone. It said the same
  thing whatever the team had done.

### Left as it is

- A called-off plan can't be moved to another practice, only copied to one. The
  database ties a plan to its practice.

### Verification

- Unit tests beside each change.
- Not run: browser, pictures, database.
