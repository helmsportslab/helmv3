# P017 — Changelog

## 2026-12-22 — Practice tells players and coaches what is really so

```text
Design package: none (root causes PRAC-C3, C6, C7, C8, C16, C17)
PR/commit:      agent/practice-scores-and-plans
Contract IDs:   none
Actions:        practice publish
Data impact:    one migration, held
Held items:     20261223070200
```

### Changed

- A practice with no plan yet is on a player's Practice and Home with its time
  and place, and "No plan yet".
- A published plan with edits is drawn as players have it. The card says how
  long their plan is and how long the coach's edits are. The chip is
  "Edits not published" everywhere, in the warning color.
- Leaving the builder in the 5 seconds after Publish still publishes.
- Scores and ticks kept with no signal are sent from any Practice page.
- Scoring opens when practice starts and uses the scoring of the plan players
  were given.

### Verification

- Unit tests beside each change; pgTAP for the migration on a local Postgres.
