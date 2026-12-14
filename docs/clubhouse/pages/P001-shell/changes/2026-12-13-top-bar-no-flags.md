# P001 — Changelog

## 2026-12-13 — Top bar package on, with no flags

The owner turned the whole top bar package on with no flags (2026-12-13:
"Turn them on. There should be no flags"). Parts A to D are now the only
shell, desktop and phone.

```text
Design package: docs/clubhouse/top-bar
PR/commit: agent/clubhouse-topbar-d
Contract IDs: CH-1303 retired (the bell's filter); CH-1305 now sits on the one-team sidebar head
Actions: ACT-P001-FILTER-BELL removed
Data impact: none; no migration (the held bell migration stays held)
Held items: 20261212150000_golf_bell_card_data_and_keep (unchanged, still held)
```

### Removed

- The four flags (`clubhouse_topbar_team_switcher`,
  `clubhouse_topbar_phone_groups`, `clubhouse_glass_search`,
  `clubhouse_glass_bell`), `shell/top-bar-flags.ts` and the preview's
  `?topbar=` switch.
- The old pieces they replaced: the sidebar's brand line beside a team, the
  Team group's switch, the circle on the seam, the phone bar's team mark, the
  palette (`Palette.tsx`) and the desktop list popover with its filter. Their
  CSS went with them.

### Changed

- The glass search says when a coach's players didn't load, as the palette
  did, under the results or in the no-match line.
- The Team group's heading is plain Team: the team heads the sidebar.
- The Team switcher lights at once under a fine pointer and lets go over about
  150ms, as the switch it replaced did.
