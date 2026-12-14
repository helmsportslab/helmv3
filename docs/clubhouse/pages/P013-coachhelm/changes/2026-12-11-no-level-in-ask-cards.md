# P013 — Changelog

## 2026-12-11 — Ask's benchmark card shows no division or level figure

```text
Design package: Nick, 11 Dec 2026, owner rule: no division comparison, ever
PR/commit:      agent/ask-data
Contract IDs:   none
Actions:        none
Data impact:    none (render only; stored reads are not changed)
Held items:     none
```

### Changed

- `data/coachhelm-chat-thread.ts`: `comparisonWords` and `benchmarkBlock` drop a
  `kind: 'level'` reference, so a read stored before 11 Dec 2026 never shows a
  Division or level figure, its place among college players, or "The team's
  level is not set". The card is now titled "against the team and the Tour", its
  table has Team and Tour columns only, and the value is toned against the team
  over the same window (behind the Tour is normal for a college player, so the
  Tour sets no tone).
- `drawnBenchmark` (same file, used by `studio/from.ts`): a stored benchmark
  whose source names a division, college, high-school or level average is not
  drawn, so the headline gives no "Behind Division III average" verdict and no
  tone from it.

### Why

- Owner rule, 11 Dec 2026: Ask never compares a player or a team with a division
  or level average. New reads no longer return one; this hides the ones already
  stored in threads.

### Verification

- `ask-read-previews.test.tsx` updated to the new rule (no level tick, column,
  sentence or words) and `coachhelm-composition.test.tsx` (no level line, no
  division verdict); `npm run check:changed` and `npm run clubhouse:check`.
  Playwright WebKit at iPhone 17 Pro width (402 px) on the preview fixture
  `/clubhouse-preview/coachhelm-ask?state=storedlevel` (a stored level reference
  and a Division III benchmark; dummy Supabase env, no database): no level or
  division wording, Team and Tour only, no page overflow, no page errors.
  Evidence in `~/helm-audit-runs/2026-12-11-ask-data/`.
