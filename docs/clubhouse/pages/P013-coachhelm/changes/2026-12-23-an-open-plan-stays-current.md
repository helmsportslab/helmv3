# P013 — Changelog

## 2026-12-23 — A player's open plan notices a change

```text
Design package: none
PR/commit:      the pull request that joins #3236 and #3265
Contract IDs:   none added
Actions:        livePlanVersion (read only)
Data impact:    none
Held items:     none
```

### Changed

- A player's open practice plan asks for the current version, and shows the
  coach's change within a minute with "Your coach changed the plan".

### Verification

- `plan-change-watch.test.tsx`. Not checked on an iPhone.
