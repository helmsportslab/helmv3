# P011 — Changelog

## 2026-12-24 — Rounds: a correction can't undo a newer one

```text
Design package: none (root cause RND-C18, two review findings on #3213)
PR/commit:      agent/rounds-correct-stale
Contract IDs:   CH-11949, new
Actions:        CTL-P011-225, new
Data impact:    request_golf_round_correction takes two more arguments. The
                file that creates it (20261223170000) is still held and has
                never run, so it is changed in place. No existing row changes
Held items:     20261223170000_golf_round_corrections.sql, as before
```

### Changed

- A hole corrected on one device can't be put back by a second device that
  still shows the older shots. The save is refused, and the sheet says the hole
  was changed somewhere else and offers Open the newest. The same goes for a
  correction that waits for the coach: an older sheet can't replace it.
- Open the newest loads the hole again in the same sheet. The changes made on
  the older shots are not kept, and the sheet says to make them again.
- A putt that was saved with how far it breaks keeps that when its hole is
  corrected. Before, it was saved again without it. A putt that is changed to
  start somewhere else or break another way is saved without the old figure.
  Tracking a round still never asks for it.

### Verification

- `round-correct-hole`, `round-correction`, `saved-breaks`.
- `supabase/tests/rls/golf_round_corrections.sql`: 87 checks on a throwaway
  local copy, not on staging or live.
