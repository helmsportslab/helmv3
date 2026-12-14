# P001 — Changelog

## 2026-12-13 — Top bar part B: iPhone Two groups (on, no flag)

On for everyone, with no flag (owner, 2026-12-13: "Turn them on. There should
be no flags"; see 2026-12-13-top-bar-no-flags).
It replaces the phone bar's team mark and its loose buttons.

```text
Design package: docs/clubhouse/top-bar (SPEC 2, frames i-home, i-home-dark, i-roster, i-menu, i-before)
PR/commit: agent/clubhouse-topbar-b
Contract IDs: CTL-P001-063 (menu button, now carrying the Glyph)
Actions: none new
Data impact: none
Held items: none
```

### Changed (phone tab roots only)

- The menu button carries the brass Glyph: one capsule, one button, one name
  ("Menu"), so a tap on the Glyph opens the section menu too. The GolfHelm disc
  is not drawn.
- CoachHelm and the bell share one capsule on the right, the bell's badge on
  the bell. A page's own action (Roster's invite) stays outside both.
- Each slice is 44 x 44; a held press fills, with no scale. Flat: a fill and a
  hairline, no gloss.
- The section menu, its motion and the tabs are unchanged. A pushed page keeps
  its back button.
