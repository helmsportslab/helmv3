# P008 Settings — Changelog

## 2026-12-23 — Team defaults, and one rule for the handicap

```text
Design package: none
PR/commit:      agent/accounts-lane
Contract IDs:   80614, 80631 (words)
Actions:        saveScoring: writes the tees and the timezone only
Data impact:    none; the saved scoring format and handicap system stay
Held items:     starting a round or an event on the default tees
```

### Changed

- Scoring format and Handicap system are off the Team page, on desktop and
  phone: nothing in the app used either. The card is now Team defaults, with
  Default tees and the timezone (on the phone, the timezone is in Team details).
- A stored handicap of 0 with no index reads as not set, as on the roster. An
  index of 0 is still a scratch player.

### Verification

- `src/clubhouse/__tests__/settings.test.tsx` (SET-C29, SET-C36),
  `src/clubhouse/__tests__/settings-server.test.tsx` (SET-C29).
