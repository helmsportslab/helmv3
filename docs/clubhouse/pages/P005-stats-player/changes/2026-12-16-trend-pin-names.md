# P005 — Changelog

## 2026-12-16 — The trend's tournament names no longer print over each other (ledger, flag on only)

Found on the App Review team at phone width: two tournaments a week apart drew their names on top of each other under
the strokes-gained trend, and the first name was cut off at the chart's left edge.

```text
Design package: docs/clubhouse/team-stats-ledger
PR/commit: agent/appstore-readiness (#3019)
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `ledger-model.ts` `placePinLabels`: left to right, a name is kept only when it clears the one before it by 8
  units; a dropped name keeps its pin (the desk's tip still names it). A name near an edge is anchored to that edge.
- `LedgerTrend.tsx` draws the names in their own layer (`.ch-stl-trend__pinname`, the caption type as before).
- Test: `screens/stats/ledger/__tests__/pin-labels.test.ts`. Checked in Playwright WebKit at 390 px as the review coach.
