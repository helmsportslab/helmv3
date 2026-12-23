# Clubhouse changes

## 2026-12-22 — The ledger ring's motion is gone

`lib/motion.ts` loses `ringStartMs` and `ringMs` from the ledger's timings: the
"gap closed" ring they drew was removed from Team Stats
(`pages/P004-stats-team/changes/2026-12-22-wrong-live-figures.md`). No other
screen used them.
