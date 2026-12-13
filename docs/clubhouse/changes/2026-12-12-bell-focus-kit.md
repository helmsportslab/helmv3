# Shared pieces — 2026-12-12 — the bell sheet's tokens and stylesheet

```text
Design package: docs/clubhouse/notifications (PR #2980)
PR/commit:      agent/clubhouse-notifications
```

- `styles/tokens.css`: `--ch-bell-*`, light and dark: the sheet's ground, card,
  well, hairline and inks (7:1 or better, SPEC 8), the briefing card, the
  primary and quiet buttons, brass for Keep until tomorrow, the swipe washes,
  five avatar hues and each kind's tile colours.
- `styles/bell-focus.css` (new, shared, loaded by the frame): everything in the
  phone sheet, on the kit's beats only (press, quick, base, release, marks,
  reveal) and the two curves.
