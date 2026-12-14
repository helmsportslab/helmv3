# P010 — Changelog

## 2026-12-13 — Team Hub "Next up", behind clubhouse_team_hub_next

```text
Design package: docs/clubhouse/team-hub (SPEC, MOTION, OPEN-DECISIONS, prototype.html)
PR/commit: agent/clubhouse-team-hub
Contract IDs: CTL-P010 (new rows in config/clubhouse/controls/P010.json)
Actions: none new (the tabs call today's ChHubWrites)
Data impact: none (reads today's ChTeamHub)
Held items: clubhouse_team_hub_next stays off until Nick says so
```

### Changed

- `screens/hub/next/**`: the five tab bodies redrawn as "Next up". Home leads
  with the next trip on a forest card (countdown, Leaves, Stays, Home, who is
  going); a coach then sees Waiting on (each player and what they owe, opened
  in place) and a player Your queue (accept, acknowledge, tick, in place);
  then the next 7 days and the latest post. Announcements: the lead post with
  who has read it in a margin on a coach's desk, earlier posts as rows.
  Travel: the trip, its itinerary by day and the travelers. Documents: a drop
  zone and the folders. Tasks: a coach's board and figures; a player's To do
  and Done.
- `TeamHub.tsx`: with `nextUp` the strip under the title goes, the tab badges
  are figures (`lib/hub-tab-logic.ts`), and a tab change slides the way the
  tabs were travelled. Sheets are unchanged. Off, the page is today's.
- `styles/team-hub.css` and `--ch-hn-*` in `tokens.css`: the redesign's own
  palette; transitions only, no keyframes.

### Why

- Owner pick, 13 Dec 2026: the hub answers "what's next and who still owes me"
  before anything else.

### Not built yet

- Remind / Remind them (OPEN-DECISIONS 1), class clash rows in Travelers, a
  player's day-by-day trip (OPEN-DECISIONS 9), the Got it pop (no overshoot
  allowed), per-tab scroll memory.

### Verification

- `hub-next.test.tsx`, `hub-tab-logic.test.ts`, the hub suite and the motion
  and type gates pass. WebKit 390 and 1440 pictures, side by side with the
  prototype, in `~/helm-audit-runs/2026-12-13-clubhouse-team-hub/`.
