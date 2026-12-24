# P001 — Changelog

## 2026-12-23 — Menu: an older scoring average says which rounds it is from

```text
Design package: none (from #3188, whose P011 note covers the figure)
PR/commit:      agent/batch-rounds-stats-qualifiers
Contract IDs:   none
Actions:        none
Data impact:    none; no database change
Held items:     none
```

### Changed

- When nobody posted a round in the last 30 days, the Stats tile shows the
  average of the newest rounds. It now says "Last 5 rounds, to Oct 12" instead
  of "Last round Oct 12", so the average no longer reads as one round's score.
  With a single round it still says "Last round".
