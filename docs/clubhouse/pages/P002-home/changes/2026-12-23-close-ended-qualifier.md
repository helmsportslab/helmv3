# P002 — Changelog

## 2026-12-23 — Home asks the coach to close a qualifier that has ended

```text
Design package: none (root cause QUAL-C13, Home's part)
PR/commit:      see the PR that carries it
Contract IDs:   20104
Actions:        ACT-P002-QUEUE-CLOSE
Data impact:    one more read on the coach's Home, golf_qualifiers for the
                team; no write
Held items:     none
```

### Changed

- A qualifier stays open past its last day until the coach closes it, and
  nothing on Home said so. "Waiting on you" now has one item for each, "Close
  Fall Qualifier", which opens that qualifier.
- Whether it has ended is Qualifiers' own rule (`endedLive`), on the team's day.
  One inside its dates, or completed, is no item, and a player's Home has none.
- If that read fails, the tile says some items didn't load, as for its others.

### Verified

- `home-data-completeness.test.ts` and `board-model.test.ts`, which failed first.
