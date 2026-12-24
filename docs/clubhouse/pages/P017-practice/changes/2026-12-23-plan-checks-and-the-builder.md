# P017 — Changelog

## 2026-12-23 — The builder says what is wrong and keeps a new time

```text
Design package: rootcause PRAC-C36, C41, C42
PR/commit: agent/practice-polish-2
Contract IDs: none added
Actions: savePracticePlan and publishPracticePlan, unchanged
Data impact: none
Held items: none
```

### Changed

- A player in two groups is named before publishing (CH-17120), and a rotation
  too short to reach every station says so (CH-17121). Before, the first was
  refused by the database with a general message.
- A press outside the time box with an unsaved time keeps the box open and says
  to press Save or Cancel. Before, the new time was lost with no word. It does
  not save by itself, since saving a calendar time tells the team.
- A new arrival time goes in the plan with "Arrival time saved" and Undo.
- A block's minutes can be typed, from 5 to 180.
- The old block sheet's unused parts and their four controls are gone.
