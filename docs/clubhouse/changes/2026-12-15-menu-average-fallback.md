# Shared pieces — 2026-12-15 — the menu's average never says "No rounds yet" over real rounds

- `data/section-menu-reads.ts`: with no round in the last 30 days the average
  reads the team's (or player's) newest ten rounds of any date, one more read;
  null, "No rounds yet", only when there are no rounds at all. Owner, on a team
  with 338 rounds: the old tile said "No rounds yet".
- `shell/menu-data.ts`: that older average's line is "Last round 5 Oct", so an
  old figure never reads as this month's. `dayMonth` formats the day.
