# P011 — Changelog

## 2026-12-23 — New round: every open qualifier is offered

```text
Design package: none (root cause QUAL-C15, qualifiers-40)
PR/commit:      the Rounds, Stats and Qualifiers batch
Contract IDs:   none new
Actions:        CTL-P011-115 (Play an open qualifier), now one for each open qualifier
Data impact:    none. The list already read each qualifier's days; setup now uses them
Held items:     none
```

### Changed

- A player with more than one open qualifier sees each of them at the top of New
  round and can play any. It used to offer the first one only.
- The likeliest is on top: the one set for the course and tees picked, then the
  one set for that course, then the one whose days hold the round's date.
- With one open qualifier the page looks as it did.

### Verification

- `round-setup-qualifier-rounds`, `qualifier-preselect`, `round-entry-wiring`.
  Not yet seen on an iPhone.
