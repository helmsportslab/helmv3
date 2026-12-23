# P011 — Changelog

## 2026-12-22 — Rounds: no stuck rounds, and a penalty that counts its shot

```text
Design package: none (root causes rounds-01, 05, 06 and the round part of every-page-01)
PR/commit:      agent/rounds-batch-1a
Contract IDs:   CH-11905 moved from a toast to the Submitting card
Actions:        ACT-P011-SUBMIT-ROUND (what a submit with no signal shows)
Data impact:    none; no database change
Held items:     rounds-02 and rounds-10 need a database change and are in #3151; rounds saved one low before this
                are not repaired here
```

### Changed

- Penalty sheet: a water or unplayable penalty added before its shot asks where
  the player dropped and writes the shot with its penalty. It wrote the penalty
  alone, so the hole scored one low. Undo takes the penalty, then the shot.
- A round waiting for a signal is tried again for as long as it takes. Ten tries
  with no signal used to mark it failed for good. Ten refusals by the server
  still do. Leaving New round no longer stops the sender.
- A submit with no signal stays on the round: the Submitting card says the round
  is saved on this device, with Try again. It used to open Recover, which can't
  open without a signal. An iPhone's own words for no signal ("Load failed") now
  count as no signal.

### Verification

- `use-penalty-handler`, `round-tracking.test`,
  `sync-engine-no-signal.test`, `offline-sync-after-round.test`,
  `use-new-round-session.unsent.test`,
  `use-continue-round-session.ports.test`.
