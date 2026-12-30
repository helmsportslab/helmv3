# P016 — Changelog

## 2026-12-22 — Events, Compare and History fade like Practice's tabs

```text
Design package: none (root cause TRN-C60)
PR/commit:      agent/practice-scores-and-plans
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Switching between the three views keeps the page up until the next one is
  drawn, and the two fade. The header and the switch stand still.

### Verification

- `view-switch.test.tsx`.
