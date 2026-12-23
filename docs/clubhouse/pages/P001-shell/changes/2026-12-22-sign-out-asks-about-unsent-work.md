# P001 — Changelog

## 2026-12-22 — The shell asks before a sign out would lose something

```text
Design package: docs/clubhouse/pages/P001-shell
PR/commit:      claude/project-thread-m62o5x
Contract IDs:   CH-7036, CH-7037
Actions:        CTL-P001-090 (Stay signed in), CTL-P001-091 (Sign out and lose them)
Data impact:    none on the server
Held items:     none
```

### Changed

- `UnsentWork` is mounted in the frame. It sends waiting messages from any page,
  and holds the one question a sign out can ask (CH-7036).
- A sign out that finds nothing waiting looks as it did. While it sends what
  waits, a toast says so.
- Stay signed in leaves the account sheet open and usable again.

### Verification

- `src/clubhouse/__tests__/unsent-work.test.tsx`
- `src/clubhouse/lib/__tests__/sign-out.test.tsx`
