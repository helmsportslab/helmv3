# P001 — Changelog

## 2026-12-13 — Top bar part A: desktop Team switcher (on, no flag)

On for everyone, with no flag (owner, 2026-12-13: "Turn them on. There should
be no flags"; see 2026-12-13-top-bar-no-flags).
It replaces the brand line, the Team group's switch and the circle on the seam.

```text
Design package: docs/clubhouse/top-bar (SPEC 1, prototype, frames d-rest, d-rest-dark, d-home-1280)
PR/commit: agent/clubhouse-topbar-a
Contract IDs: CTL-P001-031 (sidebar toggle, now also in the bar), CTL-P001-037 (team switch, now in the brand slot), CTL-P001-042 (search field)
Actions: none new (the switch is today's setActiveTeam)
Data impact: none (no new reads; the school line shows only when a read supplies it, and none does yet)
Held items: none
```

### Changed

- The sidebar's brand slot is the Team switcher: the brass Glyph, the team, the
  school under it when known, and the up-down chevron. It opens today's team
  listbox. One team: the Glyph and team with no chevron, not a button.
- The Team group's heading reads "Team"; the switch lives in the brand slot
  only.
- The folded rail shows the Glyph alone; its name is in the rail tip.
- The top bar leads with the sidebar toggle (a sidebar icon) and a hairline,
  then the crumbs. The Team section's crumb reads the team's name, and the
  whole trail stays at rest.
- A search field, centred on the canvas, reads "Search or ask CoachHelm" (just
  "Search" where CoachHelm is off). It opens the search (the glass search
  since part C), which gains an Ask CoachHelm row for the typed words; the row
  opens the quick chat with the words in its field, not sent.
