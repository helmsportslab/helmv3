# P001 — Changelog

## 2026-12-13 — Top bar part C: glass search (on, no flag)

On for everyone, with no flag (owner, 2026-12-13: "Turn them on. There should
be no flags"; see 2026-12-13-top-bar-no-flags).
It replaces the old palette (Palette.tsx, removed).

```text
Design package: docs/clubhouse/top-bar (SPEC 3 and 5, frames s-open, s-open-dark, s-typing, s-results, s-results-dark, s-none, s-loading)
PR/commit: agent/clubhouse-topbar-c
Contract IDs: CTL-P000-022 (the shared Modal it opens in)
Actions: none new (routes, the quick chat's existing ask)
Data impact: none; no new reads
Held items: none
```

### Changed (desktop only)

- ⌘K, or the top bar's field, opens a 640px glass panel 14px from the top,
  centred on the canvas, over the bar. The app behind it is blurred, lifted a
  touch and dimmed, and a click on it only closes the panel.
- Nothing typed: Jump to tiles (Roster, Calendar, Stats and Messages, with
  their G keys) and Recent. A tile has a line only from a real count
  (Messages unread).
- Typed: today's ranking. A person who ranks first is the top hit card
  (Enter opens the profile, ⌘Enter messages them), with no figures, because no
  read in the browser has them. The typed letters are marked.
- Tab hands the words to CoachHelm, and so does its row. No match says so,
  and asking CoachHelm is the lit row.
- A coach's players still loading show a spinner and two skeleton rows.
- Reduce Motion: a 150ms fade. Reduce Transparency: a solid panel, no blur,
  and a half scrim.
