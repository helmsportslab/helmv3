# P013 — Changelog

## 2026-12-22 — Small words said plainly

```text
Design package: none (root causes EAR-C47, STAT-C5, ALL-C34)
PR/commit:      agent/coachhelm-words
Contract IDs:   none
Actions:        coachhelm-practice-plans, coachhelm-plan-format (words only)
Data impact:    none
Held items:     none
```

### Changed

- The Team view's main card is titled "Where the team gives back strokes". It
  used to carry the team's full name, which wrapped it; the head above already
  names the team.
- A practice plan block with no read behind it says "Not based on a stat." It
  used to say "Routine. No claim."
- A plan that can't be saved says so. It used to say "Comes with the Practice
  tab".
- Reads by distance or by lie say "Greens hit from …", not "GIR from …": they
  count where the approach finished. The overall, par 3 and par 5 figures are
  still GIR.
- Ask is shown how to count greens hit from the rough as one approach a hole,
  as Stats does.
- Open on a saved Ask draft goes straight to the Team Hub's Docs tab, without
  loading the app again (ALL-C34).

### Verification

- `src/clubhouse/screens/coachhelm/__tests__/plain-words.test.tsx`,
  `src/clubhouse/screens/coachhelm/__tests__/saved-draft-link.test.tsx`,
  `src/lib/coachhelm/core/mining/__tests__/greens-hit-words.test.ts`,
  `src/lib/coachhelm/v3/chat/work-out/__tests__/tool.test.ts`.
