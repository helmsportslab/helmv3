# Tokens for the practice sheet drawn small

## 2026-12-12 — Tokens for the practice sheet drawn small

```text
Design package: Clubhouse fixes, lane ch-stats-pages (#2897)
PR/commit: agent/ch-stats-pages
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Added

- `tokens.css`: `--ch-sample-paper` (the raised step, `--ch-bg-elevated`, light
  and dark), `--ch-sample-ink`, `--ch-sample-rule`, `--ch-sample-fill` (a step
  up at night), `--ch-sample-edge` (one separator hairline) and
  `--ch-radius-sample` (2px, a shape outside the radius steps), for Plan
  format's practice-sheet drawing. `--ch-sample-paper` was read with a `#fff`
  fallback and defined
  nowhere, so it leaves the token-refs baseline.
