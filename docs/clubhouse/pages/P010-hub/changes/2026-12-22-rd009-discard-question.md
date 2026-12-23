# Changelog

## 2026-12-22 — Edit announcement and Edit trip ask before they drop changes

```text
Design package: RD-009 audit, issue I-79
PR/commit:      #3136
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Closing either form with changes, by Cancel, the X, Esc, a swipe down or a
  press outside, asks "Discard your changes?" first (CH-8509). Before, both
  dropped the changes without a word. With nothing changed they close at once,
  and nothing closes them while they save.
- New announcement still keeps its draft for the next opening and never asks.
- `hub.test.tsx` and `hub-trip-manage.test.tsx` hold it.
