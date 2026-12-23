# P001 — Changelog

## 2026-12-23 — The iOS app reopens where you left it

```text
Design package: none (audit idea home-47, picked by Nick)
PR/commit:      agent/home-ideas
Contract IDs:   none
Actions:        none
Data impact:    none on the server; this device keeps one page address for the signed-in person
Held items:     none
```

### Changed

- A cold start of the iOS app with a round in progress goes on to that round,
  at the hole and shot it was left at. Otherwise it goes to the page left under
  30 minutes ago. Back leads to Home.
- A link or notification that opened the app, or a touch before it moves, wins.
  It happens once a launch, and never on the web or with no signal.
- The kept address holds no words from the page. It leaves out forms to open and
  one-time keys, belongs to one person on one team, and goes at sign-out.

### Verification

- `reopen-where-left.test.tsx` (new). Not yet opened on a real iPhone: the
  start link and storage come from the iOS shell.
