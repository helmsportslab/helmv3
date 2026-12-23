# Changelog

## 2026-12-22 — The reason sheet asks before it drops a written reason

```text
Design package: RD-009 audit, issue I-79
PR/commit:      #3136
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Closing the sheet that asks for a reason (reopening results, and the round
  actions that need one) with a reason written asks "Discard your changes?"
  first (CH-8509). An empty one closes at once, and nothing closes it while it
  sends. `tournaments-round-actions.test.tsx` holds it.
