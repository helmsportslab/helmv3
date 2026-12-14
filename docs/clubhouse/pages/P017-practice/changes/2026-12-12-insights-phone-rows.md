# P017 — Changelog

## 2026-12-12 — Practice insights and Planned hours: rows on the phone, not tables

```text
Design package: none (issue #2929)
PR/commit: agent/ch-golf-entry
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `InsightsPage.tsx`: on a phone (`useChPhone`) Minutes by area is a grouped
  list: the area and its strokes-gained term on the left, the time on the
  right with "21% · SG +0.4" under it; the total is the card's head figure
  with the team's SG change under it. The four-line note is one short line
  pair ("SG: a round, against the 4 weeks before; tournament and qualifying
  rounds. Breaks left out (40 min).").
- Planned hours on a phone: one row a practice, "Tue 24" and the plan name on
  the left, the minutes on the right with the times and own work under them;
  the week's minutes and own work under the rows.
- The desk keeps both tables and its full note.

### Why

- DESIGN_LANGUAGE law 6 and §10 ("tables on phone", "captions over two
  lines"): four- and five-column tables were squeezed into a 338 pt card.

### Verification

- `insights-phone.test.tsx` (new) and `insights-limits.test.tsx`; before and
  after pictures of `/clubhouse-preview/coachhelm-practice-insights` and
  `?state=hours` at phone 402 × 874 WebKit (light and dark) and desk
  1440 × 900 Chromium.
