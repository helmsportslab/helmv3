# P011 — Changelog

## 2026-12-23 — Rounds: play on with no signal, and add a forgotten shot

```text
Design package: none (root causes RND-C6, C8, C10, C12, C13 and the review notes on #3159)
PR/commit:      agent/rounds-entry-majors
Contract IDs:   CH-11940 (new, 110735); CH-11505, CH-11901, CH-11003, 111202 (what they say)
Actions:        CTL-P011-201 (Sign in), CTL-P011-202 (Add a shot before this), both new
Data impact:    none; no database change. A round's save now reports how many saves before it were lost
Held items:     RND-C16 (not asking the miss on a lay-up) changes what shot tracking collects, so it is not built
```

### Changed

- A finished hole that can't reach the server no longer holds the player. Once
  this phone holds the hole, play goes on and the hole is sent when signal
  returns. Before, the hole screen waited for the server.
- Undo, edit and delete on a shot already saved work with no signal. The change
  is made on the phone and goes up with the next save.
- A player signed out mid-round sees a notice with Sign in and comes back to the
  same round. Before, saves failed without saying why.
- "Add a shot before this" on a recorded shot adds one that was forgotten. It
  starts where the ball lay and asks the result, the distance and the miss;
  later shots move up by one and the score follows.
- After a shot is added, changed or deleted, every shot whose start moved is
  counted by its new spot: around the green inside 50 yards, an approach from
  farther, a putt on the green. Before, a 30 yard chip could still count as an
  approach in strokes gained, which moved 0.2 to 0.6 strokes from one group to
  the other (the total was right), and a bunker shot by the green could be
  missed in sand saves. The right figures are worked out by hand from the
  strokes gained tables in `shot-chain-relink`. The one recorded value in
  `shot-entry-parity` that held the old count is corrected there, with why.
- A tee shot replayed after a penalty stays a tee shot when it is corrected,
  even once the first shot is deleted and the penalty is the hole's first row.
- Rounds already saved keep the count they were saved with.
- Saves lost to a dropped signal are counted and sent with the next one that
  lands, so they can be seen instead of guessed.
- When a round turns out to be finished already, the copy waiting on the phone
  is dropped, and the sender counts it as sent. It could say the round couldn't
  be saved. A send that gets no answer now waits longer after each try, up to
  ten minutes; signal coming back or opening the app still sends at once.

### Verification

- `waiting-holes`, `missed-saves`, `shot-mutation-recovery`,
  `shot-chain-relink`, `round-tracking-shot-parity`, `round-entry-wiring`,
  `use-new-round-session.*` and `use-continue-round-session.*` tests,
  `sync-engine-no-signal.test`, `sync-engine-v1-round-missing.test`,
  `golf-save-partial-round-flight-recorder.test`.
- Not run: a browser or a phone.
