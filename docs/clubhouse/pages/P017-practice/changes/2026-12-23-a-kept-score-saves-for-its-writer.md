# P017 — Changelog

## 2026-12-23 — A kept score saves only for the person who entered it

```text
Design package: none (second look at #3160)
PR/commit:      agent/calendar-practice-tournaments
Contract IDs:   PRAC-5, PRAC-C6, CH-17112
Actions:        recordDrillScore
Data impact:    none; no migration
Held items:     none
```

### Changed

- A drill score kept on a phone with no signal is sent with who entered it.
  The server saves it only while that person is signed in. For anyone else, or
  nobody, it saves nothing, and the score and the ones after it wait on the
  phone.
- A kept score the server refuses used to be forgotten when the app closed. It
  now stays on its row with the reason for a week, or until it is entered again.
  It is not sent again by itself.
- A score entered again while its older one was being refused no longer shows
  that refusal.

### Verification

- Unit tests beside each change.
