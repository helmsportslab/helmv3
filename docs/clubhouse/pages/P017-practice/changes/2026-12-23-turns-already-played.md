# P017 — Changelog

## 2026-12-23 — Running late leaves finished turns alone

```text
Design package: rootcause PRAC-C19
PR/commit: #3207
Contract IDs: none added
Actions: savePracticePlan and publishPracticePlan, unchanged
Data impact: a Stations block may carry `turnMins`, each turn's own minutes, in the saved plan. No database change.
Held items: none
```

### Changed

- Running late in a rotation changes only the turn under way and the turns after
  it. Before, every turn got longer, so 45 minutes into three turns of 20,
  asking for 15 more sent the groups back to the second station.
- The rest of practice moves by exactly the minutes picked. Before, a rotation
  of three turns gave 9 for 10, a length the plan's save refuses, so the move
  failed.
- A turn is never cut shorter than what has been played in it. When that leaves
  less than 5 minutes to take, the key says "Nothing to move".
- The run view, each player's stops, the plan sheet, the builder's turn times
  and CoachHelm's reading of the plan all use the turns' real times. Where the
  turns differ, nothing states one length for all of them.
- Setting the turns again in the builder, or using the plan for another
  practice, goes back to one length for every turn.
