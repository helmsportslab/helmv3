# P002 — Changelog

## 2026-12-23 — The phone's two keys, and a Nudge on Waiting on you

```text
Design package: none (audit ideas home-42 and home-50, both picked by Nick)
PR/commit:      agent/home-ideas
Contract IDs:   CTL-P002-019, CTL-P002-020 (now drawn), CTL-P002-111, CTL-P002-112 (new)
Actions:        none (Nudge opens Messages prefilled and never sends)
Data impact:    none: the queue sends the names and times it already read
Held items:     how the row and the sheet look: with the Home redesign
```

### Changed

- **Message team and New event** sit side by side right under Up next on a
  coach's phone, every day. The empty Up next and This week cards no longer
  carry a New event of their own.
- **Waiting on you** lists each event not everyone has accepted, with its day
  and time, who hasn't accepted, and a Nudge. The words open the event. The
  Nudge opens Messages with those players and a draft; the coach presses Send.

### Verification

- `queue-replies.test.tsx` (new), `board-states.test.tsx`, `home.test.tsx`,
  `new-event-link.test.tsx`, `home-data-completeness.test.ts`.
