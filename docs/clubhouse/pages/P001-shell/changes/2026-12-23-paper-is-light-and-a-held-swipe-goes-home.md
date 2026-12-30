# P001 — Changelog

## 2026-12-23 — Paper is light, and an interrupted back swipe goes home

```text
Design package: docs/clubhouse/pages/P001-shell
PR/commit:      agent/every-page-c
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Printing any page from dark mode prints it light. The dark theme comes off
  while the page prints and goes back on afterwards; the stored choice is not
  touched. Until now only Stats did this, and the other pages put dark cards
  and pale text on a white sheet (EAR-C43).
- A back swipe that a second finger or the system interrupts slides home from
  where it was, on the same curve as one let go early. It used to jump there
  (ALL-C19).
- The card a held row opens grows out of that row, wherever the card had to
  move to fit. It used to grow from its own middle (ALL-C17). It still closes
  with the short fade every centred pop up has.

### Verification

- Unit tests: `shell/__tests__/print-light.test.tsx`,
  `shell/__tests__/route-swipe-finish.test.tsx` and `__tests__/peek.test.tsx`.
  No printed sheet or phone
  recording was taken.
