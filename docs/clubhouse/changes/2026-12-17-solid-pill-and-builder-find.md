# Shared pieces — 2026-12-17 — a solid selected chip, and the search field beside the practice builder's desk bar

- `styles/controls.css` and `ui/Segmented.tsx`: `PillGroup` takes an opt-in
  `solid` prop. A pressed chip in a solid group is filled with
  `--ch-selected-strong` and its ink is `--ch-on-fill-50` (the call sheet's
  Length, Where and arrive chips, RD-001 option A). Every other `PillGroup`
  is unchanged: without the prop it renders the same class as before.
- `styles/top-bar.css`: while the practice builder is open on a desk
  (`.ch-root:has(.ch-prb-page.is-desk)`), the search field sits in the row
  after the crumbs and gives up width first, drops its key hint under 1400 px,
  and is centred again from 1400 px. Every other page keeps the centred field.
  These rules moved here from `practice-builder-frame.css` because
  `.ch-topbar__find` is the top bar's class.
