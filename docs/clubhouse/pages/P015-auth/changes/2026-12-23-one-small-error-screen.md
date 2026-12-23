# P015 — Changelog

## 2026-12-23 — The error screen no longer brings the whole sign-in room

```text
Design package: none (the same screen, loaded in two parts)
PR/commit:      agent/every-page-b
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Every page carried the sign-in room's code in case it failed. The error
  screen is now small and plain, and the room (`GateErrorRoom.tsx`) loads only
  when a gate screen itself fails.

### Verification

- `src/clubhouse/screens/auth/__tests__/gate-error-small.test.tsx`.
- `src/components/errors/__tests__/error-files-stay-small.test.ts`.
