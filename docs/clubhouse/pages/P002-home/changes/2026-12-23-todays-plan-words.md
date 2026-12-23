# P002 — Changelog

## 2026-12-23 — Today's plan says what the Practice page says

```text
Design package: none (follows the Practice fixes in P017, 2026-12-22)
PR/commit:      #3183, carried by #3171
Contract IDs:   none new on this card
Actions:        none
Data impact:    none (the same Practice read)
Held items:     none
```

### Changed

- A practice today with no posted plan shows the player its name and place, and
  says "No plan yet. You'll get an alert when your coach posts it." Once the
  practice has run it says "Practice is over. No plan was posted for it."
- Of two practices today, the card takes the one still to come.
- A coach's posted plan with unpublished changes is marked "Edits not
  published". It said "Updated", which read as if players had the changes.
