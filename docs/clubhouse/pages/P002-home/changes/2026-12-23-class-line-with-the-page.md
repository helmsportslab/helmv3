# P002 — Changelog

## 2026-12-23 — The class line comes with the page

```text
Design package: none (root cause HOME-C16)
PR/commit:      see the PR that carries it
Contract IDs:   CH-2670, CH-2870 (unchanged)
Actions:        none
Data impact:    none (the same two reads, now on the server with Home's own)
Held items:     none
```

### Changed

- Coach Home read the class line in the browser after the page was up, and its
  arrival pushed the board and everything under it down. Home now reads it on
  the server with the rest of the page (`src/clubhouse/data/home-class-line.ts`),
  so the row is there from the first paint.
- The page never waits long for it: once Home's own reads are in, the class
  line has 150 ms more. A late or failed one leaves the row out for that visit
  (a failed read is logged), and nothing appears later to move the page.
- After that the row follows its live read as before. It keeps the page's own
  answer until the first live one, and through a failed one for 15 minutes.

### Verified

- `src/clubhouse/__tests__/class-awareness.test.tsx`,
  `src/clubhouse/data/__tests__/home-class-line.test.ts`,
  `src/clubhouse/__tests__/home-reads.test.ts` (no deeper round trips).
