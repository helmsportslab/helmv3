# Clubhouse cross-page changes

## 2026-12-23 — The team's name is read whole in the top bar and the sidebar

```text
Design package: none (owner report: the team name was cut off on a desktop)
PR/commit:      agent/hub-header-team-name
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `styles/top-bar.css`: a breadcrumb trail that names the team keeps its full
  width and the search field gives way first, on one line. Past `min(44ch, 30vw)`
  the team's name still ends in an ellipsis.
  Below 1200 px wide, a name the bar cannot hold shortens after the field has
  folded, so no key is pushed off the bar (the page's name stays whole).
- `styles/top-bar.css`: the sidebar's team and school wrap, and the block grows
  with them. A name that fits one line looks as before.

### Verification

- `shell/__tests__/top-bar-team-switcher.test.tsx`.
- `/clubhouse-preview` in WebKit at widths from 821 to 1440, sidebar open and
  folded.
