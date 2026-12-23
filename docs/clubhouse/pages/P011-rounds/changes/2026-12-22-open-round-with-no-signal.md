# P011 — Changelog

## 2026-12-22 — The app says your round is saved when it opens with no signal

```text
Design package: none
PR/commit:      agent/app-store-open-round
Contract IDs:   none
Actions:        none
Data impact:    none on the server; the iPhone keeps a round id, course name and
                hole number for up to 24 hours
Held items:     scoring with no signal after a cold open (APP-C04, second step)
```

### Changed

- iPhone app, opened with no signal during a round: the offline page says the
  round is saved, with the course and hole, and goes back to that round when
  signal returns. Before, it only offered Home.
- Posting the round, leaving its screen or signing out clears that note.
- Nothing changes in a browser, in an older app, or with no open round.

### Verification

- `src/lib/__tests__/offline-open-round.test.ts`,
  `src/lib/native/__tests__/open-round.test.ts` and
  `src/clubhouse/screens/rounds/entry/__tests__/use-open-round.test.tsx`.
- Not seen on a real iPhone: it needs a new app build.
