# 2026-12-17 — RD-002: three Home tokens, and `scoreKind` is exported

## 2026-12-17 — `--ch-h-tile-edge`, `--ch-h-count-sep`, `--ch-h-dot-muted`; `scoreKind` from `ui/ScoreMark.tsx`

```text
Design package: RD-002 Build: Home (option A, Tile board)
PR/commit:      claude/rd-002-home
Contract IDs:   none new
Actions:        none new
Data impact:    none
Held items:     none
```

Three tokens, scoped to Home, in their own block at the end of `tokens.css` (the card's real edge, the countdown's colon on the
green card, the queue tile's muted dots; the dots follow the ink in dark). `ScoreMark`'s `kindOf` is now the exported
`scoreKind`, so the sheet's marks and Home's scorecard strip class a hole in one place (call C-12). No behaviour change.
