# P010 — Changelog

## 2026-12-13 — "Next up" is the Team Hub

```text
Design package: docs/clubhouse/team-hub (prototype.html)
PR/commit: agent/clubhouse-redesign-train
Contract IDs: CTL-P010 (unchanged rows)
Actions: none new
Data impact: none
Held items: none
```

### Changed

- Owner, 13 Dec 2026: "No flags, just build it and replace what's in there."
  `clubhouse_team_hub_next` is gone; the "Next up" tab bodies are the page.
  The old tab bodies, the strip under the title and Home's tiles
  (`hub/band.tsx`, `hub/widgets.tsx`) are removed.
- On a phone the page opens on its tabs: the bar names it (the head's large
  title and team line stand down there, `data-ch-phone-head="bar"`), and the
  coach's create action is the bar's plus, beside CoachHelm and the bell.

### Verification

- `hub-next.test.tsx`, the hub suite, WebKit 390 and 1440 pictures in
  `~/helm-audit-runs/2026-12-13-clubhouse-team-hub/`.
