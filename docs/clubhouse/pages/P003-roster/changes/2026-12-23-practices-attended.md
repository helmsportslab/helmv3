# P003 — Changelog

## 2026-12-23 — A player’s profile says how many practices they came to

```text
Design package: rootcause PRAC-C43
PR/commit: agent/practice-polish-2
Contract IDs: none added
Actions: none
Data impact: Reads golf_event_attendance for the season; coaches only. No database change.
Held items: none
```

### Changed

- About has "Practices this season", such as "18 of 20", and "Practices missed"
  with the dates. The desk's side panel says the same in one line.
- It counts practices where the coach marked that player. A practice nobody
  marked is left out, never counted as missed.
- When attendance doesn't load, the row says "Didn’t load".
