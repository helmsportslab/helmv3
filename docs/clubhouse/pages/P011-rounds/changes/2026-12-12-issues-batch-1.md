# P011 — Changelog

## 2026-12-12 — Add a course: no example numbers in empty fields

```text
Design package: none (GitHub issues, batch 1)
PR/commit: agent/clubhouse-issues-1 (#2964)
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `AddCourseSheet.tsx`: rating and slope have no placeholder; the usual ranges
  sit in the note; the tee field says "Colour or name" (#2866).

### Why

- "72.8" in an empty field reads as already filled in.

### Verification

- `no-example-number-placeholders` guard test (catches the old placeholders).
