# Shared — Changelog

## 2026-12-16 — Haptics grammar: bounded scrub, commit for confirmed deletes, prepares

```text
Design package: none (haptics review, Dec 2026; UI Constitution Article XX)
PR/commit: agent/haptics-grammar
Contract IDs: none
Actions: none
Data impact: none
Held items: needs the owner's sign-off on the destructive change (below)
```

### Changed

- `lib/haptics.ts`: a scrub holds a one-shot `select` silent for 600 ms
  (`CH_SCRUB_HOLD_MS`) after its start or last step, or until `end`. A
  slider, chart or hole map that unmounts mid-drag no longer silences every
  selection tick in the app.
- A confirmed destructive action (delete, discard, remove, undo, cancel,
  finish, lock) plays `commit`, on its confirm key or as its write lands;
  `warning` is only a write refused (offline, or turned down). Twenty danger
  confirm keys and three menu picks moved from `feel="warning"` to
  `feel="commit"`; useAction's `destructive` lands with `commit`; the
  confirm handlers that played `warning` play `commit`. Dismiss read's and
  Delete all classes' menu picks are silent (the first doubled the landing's
  haptic, the second only opens its question); the round editor no longer
  warns as its discard question opens.
- Silent now: Mark as read landing, the busy-time form's refusal, and the tap
  on Start round (its `success` as the start lands is the one haptic).
- Prepares: `snap` at a time-line chart's scrub start, `lift` as a finger
  lands on a month chip, ribbon or bar the coach can move, `posted` on
  pointer down of Post round.
- HoleReview: Try again while offline also says "Still offline." in a polite
  live region.
- `.claude/rules/native-feel.md`: the haptics table now matches `CH_HAPTICS`.

### Not changed

- `lib/sheet-drag.ts` keeps `settle` on a drag-dismiss and `snap` on a detent
  change: D-70 (owner, 2026-09-29, PROGRESS.md) records "medium only for a
  sheet settling at a stop", and catalog CH-1611 and CH-1704 hold it.

### Owner sign-off needed

- D-70 also records "warning for Remove, Delete, Discard, Exit round and
  Dismiss", and UI Constitution Article XX lists "a confirmed destructive
  action (warning, on confirm)". This change overrides both; it is one commit
  in the PR and can be dropped on its own. The Constitution text is left as is
  for that decision.

### Verification

- Unit tests: motion-haptics, haptic-grammar (CONS-25 now allows `commit`
  for a listed set of confirmed destructive files), a Slider unmount-mid-scrub
  test, and every Clubhouse test that named a destructive `warning`, changed
  on purpose to `commit`. Not felt on an iPhone.
