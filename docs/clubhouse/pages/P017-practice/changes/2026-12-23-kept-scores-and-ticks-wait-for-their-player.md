# P017 — Changelog

## 2026-12-23 — Kept scores and marks go only for the player who made them

```text
Design package: none (second looks at #3183)
PR/commit:      agent/calendar-practice-tournaments
Contract IDs:   PRAC-5, PRAC-C6, CH-17112
Actions:        recordDrillScore
Data impact:    none; no migration
Held items:     signing out asking about unsent scores waits for #3160
```

### Changed

- After a kept score is refused, the row no longer calls an older number "Saved".
  The page is read again, so the newer score shows. Run does the same.
- A kept score, an old one sent by hand included, goes only while the person who
  entered it is signed in on the phone. The server still checks too.
- Own work and make-ups marked with no signal go only for the player who marked
  them. If the session runs out, they wait and send when that player is back.

### Not changed

- Signing out still clears the drill scores kept on the phone without asking, as
  it does today, and the marks kept with them.

### Verification

- `src/clubhouse/lib/__tests__/sign-out.test.tsx`
- `src/clubhouse/lib/__tests__/kept-scores.test.ts`
- `src/clubhouse/__tests__/practice-followup.test.tsx`
- `src/clubhouse/screens/practice/__tests__/run-picks.test.tsx`
- Not run: browser, pictures, database.
