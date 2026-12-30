# P011 — Changelog

## 2026-12-23 — Start uses the live setting on screen, right after a refusal

```text
Design package: none
PR/commit:      agent/batch-login-coach-store (#3246)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- New round, "Show this round live to": when a change is refused, the choice
  goes back to the last one saved. Start pressed in that same moment could
  still send the refused choice. It now always uses the choice on screen.

### Verification

- `src/clubhouse/screens/rounds/setup/__tests__/LiveShareField.test.tsx`
  presses Start the moment the old choice is back. It failed every time before
  the change and passes now.
