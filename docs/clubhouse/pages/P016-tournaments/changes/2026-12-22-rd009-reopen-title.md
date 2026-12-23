# Changelog

## 2026-12-22 — The tournament head's pop-ups read on a phone

```text
Design package: RD-009 audit, issue I-78
PR/commit: #3136
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- On a phone, the tournament head makes its own buttons full width. The rule
  also reached the Close key of any pop-up opened from the head, which stretched
  to the sheet's width and left the title one letter per line. It now stops at
  the pop-up, so "Reopen the results" and "Cancel tournament" show their title
  and explanation
  (`src/clubhouse/__tests__/tournaments-head-modal-css.test.tsx`).
