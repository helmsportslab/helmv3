# P013 — Changelog

## 2026-12-23 — The practice plan page and its print say who does what

```text
Design package: none (fixes from the December audits)
PR/commit:      #3156
Contract IDs:   CH-13287 (new; on Practice's New plan sheet)
Actions:        none
Data impact:    none
Held items:     none
```

The plan screens under `screens/coachhelm/plan` are Practice's. What changed on
them is told in full in `docs/clubhouse/pages/P017-practice/changes/`.

### Changed

- A player's plan on a computer has its stops on the left and the chosen drill,
  its results and its score on the right (PRAC-C31). A score that the server
  refused reads "Score not saved" on its stop.
- The printed plan names each station's drill and coach, and gives every player
  their own line.
- A rotation whose turns differ in length says how many turns it has, not one
  length for all of them.
- Back from a plan opened from CoachHelm returns to Ask for a coach and to
  CoachHelm's own page for a player.
