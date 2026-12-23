# P017 — Changelog

## 2026-12-23 — Signing out asks about every score still on the phone

```text
Design package: none (second looks at #3183, joined with #3160)
PR/commit:      agent/calendar-practice-tournaments
Contract IDs:   PRAC-5, PRAC-C6, CH-7036, CH-17112
Actions:        recordDrillScore
Data impact:    none; no migration
Held items:     none
```

### Changed

- Signing out asks first when a drill score is still on the phone, however old it
  is. A score kept for more than a week was deleted without a word.
- A server failure that passes no longer turns a waiting score into a refused one
  while signing out. Stay signed in, and it sends later.
- After a kept score is refused, the row no longer calls an older number "Saved".
  The page is read again, so the newer score shows. Run does the same.
- A kept score, an old one sent by hand included, goes only while the person who
  entered it is signed in on the phone. The server still checks too.
- Own work and make-ups marked with no signal stay on the phone when their player
  signs out, and send when that player is back.

### Verification

- `src/clubhouse/lib/__tests__/sign-out.test.tsx`
- `src/clubhouse/__tests__/unsent-work.test.tsx`
- `src/clubhouse/__tests__/practice-followup.test.tsx`
- `src/clubhouse/screens/practice/__tests__/run-picks.test.tsx`
- Not run: browser, pictures, database.
