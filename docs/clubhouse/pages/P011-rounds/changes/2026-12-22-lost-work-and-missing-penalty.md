# P011 — Changelog

## 2026-12-22 — Rounds: no lost holes, no stuck rounds, and a penalty that counts its shot

```text
Design package: none (root causes rounds-01, 02, 05, 06, 10 and the round part of every-page-01)
PR/commit:      claude/project-thread-kji3df
Contract IDs:   CH-11905 moved from a toast to the Submitting card
Actions:        ACT-P011-SUBMIT-ROUND (what a submit with no signal shows)
Data impact:    migration 20261223030000 (held): a partial save that would take away a scored hole is refused, and one
                that leaves out the course, tee or qualifier keeps the saved ones. No saved round is changed.
Held items:     the migration; the rounds that already lost their tee, or were saved one low, are not repaired here
```

### Changed

- Penalty sheet: a water or unplayable penalty added before its shot asks where
  the player dropped and writes the shot with its penalty. It wrote the penalty
  alone, so the hole scored one low. Undo takes the penalty, then the shot.
- An older phone or tab can no longer replace a round that has more scored holes
  on the server. The save is refused, the phone says why, and its copy is kept.
- A save sent as the phone locks keeps the course, tee and qualifier.
- A round waiting for a signal is tried again for as long as it takes. Ten tries
  with no signal used to mark it failed for good. Ten refusals by the server
  still do. Leaving New round no longer stops the sender.
- A submit with no signal stays on the round: the Submitting card says the round
  is saved on this device, with Try again. It used to open Recover, which can't
  open without a signal. An iPhone's own words for no signal ("Load failed") now
  count as no signal.

### Verification

- `use-penalty-handler`, `round-tracking.test`, `golf_partial_save_keeps_scored_holes` SQL test,
  `sync-engine-no-signal.test`, `offline-sync-after-round.test`,
  `use-new-round-session.scored-holes.test`, `use-new-round-session.unsent.test`,
  `use-continue-round-session.ports.test`.
