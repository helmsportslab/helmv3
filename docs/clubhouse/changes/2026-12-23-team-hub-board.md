# Shared pieces — 2026-12-23 — Team Hub's board of score slips

RD-003, PR 2. Team Hub draws a board of six tiles in place of its tab well. Shared
pieces touched, all for that page:

- `lib/motion.ts`: `CH_HUB_SLIPS`, the board's named exception (tiles that rise
  in steps and counts that run) beside `CH_HUB_CASCADE`, with the package's
  numbers. The rest of the motion rules stand.
- `lib/hub-tabs.ts`: the tab names now name workspaces (`rounds` and `week`
  added); `?tab=` is unchanged for the four that existed.
- `styles/team-hub.css`: the board's and the workspace's rules (`ch-sl-*`).

No other page renders any of them.
