# P010 — Changelog

## 2026-12-22 — A trip's details stay with its players, and a failed upload says so

```text
Design package: none (root causes HUB-C01, HUB-C06)
PR/commit:      agent/team-hub-1a
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- A player left off a trip sees its name, place and dates, and "Team away.
  You're not on this trip." Its rooms, flight, hotel, times and notes no longer
  reach their page.
- An upload whose version didn't save is taken back and says "That file didn't
  save. Try again."

### Verification

- `wiring-p010-hub.test.tsx`, `screens/hub/__tests__/hub-next.test.tsx`,
  `document-direct-upload.test.ts`.
