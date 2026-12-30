# Shared pieces — 2026-12-23 — Team Hub's tiles on the first frame

`lib/motion.ts`: `CH_HUB_SLIPS` loses `tileRisePx`, `greensStartMs`,
`greensStepMs` and `growStartMs`, which only the removed first-view tile
animations used. Only Team Hub reads it.
