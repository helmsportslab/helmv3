# P001 — Changelog

## 2026-12-23 — Slow pages say so, the offline line has room, and the bell can undo

```text
Design package: docs/clubhouse/pages/P001-shell
PR/commit:      agent/every-page-b (#3177)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- A page that is slow to load says so at 4 seconds and offers Try again at 10
  (CH-1916, CTL-P001-097).
- With no signal, the offline line has its own room in the top bar and no longer
  covers the page's title (CTL-P001-098).
- Back, or the iPhone's swipe back, closes the pop up on top and keeps the page.
- The bell's Mark all read can be undone, and it no longer clears something that
  arrived after it was drawn. A failed load says Try again once.
- Old links open their final page in one step. Pages fetched ahead no longer
  crowd
  out the page being opened.
- Search, the bell's cards and quick chat load when they are first needed.
- The full list is in
  `docs/clubhouse/changes/2026-12-22-shared-pieces-second-pass.md`.

### Verification

- Unit tests in `shell/__tests__`, `tsc` and `clubhouse:check`. The full suite
  ran once on both drafts together.
