# P015 — Changelog

## 2026-12-23 — The last sign-up step takes a team code in the app

Replaces the app part of `2026-12-16-no-team-code-in-app.md`.

```text
Design package: none
PR/commit:      agent/accounts-lane
Contract IDs:   CH-15122, CH-15123 (new)
Actions:        askToJoin: the same request Settings sends
Data impact:    one join request row
Held items:     none
```

### Changed

- In the app, a player with no team, or whose code failed, can type a team code
  on the last step. It asks the coach to add them, the same as Settings, Golf.
  Before, the app sent them to the website.
- It never adds the player at once, and `/golf/join` stays web only.
- The website is unchanged.

### Verification

- `src/clubhouse/__tests__/onboard-resume.test.tsx`,
  `src/clubhouse/screens/onboard/__tests__/resume.test.ts`.
