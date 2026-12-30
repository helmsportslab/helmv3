# P015 — Changelog

## 2026-12-22 — A school whose coaches have gone has a way back in

```text
Design package: none
PR/commit:      agent/login-settings-code
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- A coach who signs up for a school that is already on Helm but has no golf
  coach left is told who to write to. We get a line in our error log as well.
  Before, they were told to ask the head coach, who was gone.

### Verification

- `src/app/golf/actions/__tests__/program-onboarding.test.ts`.
