# Shared pieces — 2026-12-14 — the Strokes ledger's motion exception

- `lib/motion.ts`: `CH_STATS_LEDGER`, the ledger's first-view timings (owner's
  choice 2026-12-13, signed off 2026-12-14).
- `scripts/clubhouse/check.mjs`: `COUNT_UP_EXCEPTIONS` adds
  `screens/stats/ledger/LedgerHero.tsx` and `PillarWidget.tsx`, and nothing
  else.
- `docs/clubhouse/DESIGN_RULES.md`: the seventh named motion exception.
- `motion-gate` and `motion-durations-pinned` pin it: the timings, the rules
  entry, the four count files, no keyframes in `stats-ledger.css` and
  compositor properties only in `ledger-motion.ts`.
