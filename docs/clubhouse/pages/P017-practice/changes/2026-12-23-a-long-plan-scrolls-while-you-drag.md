# P017 — Changelog

## 2026-12-23 — A long plan scrolls while a block is dragged

```text
Design package: none (Practice major issues)
PR/commit:      agent/practice-majors
Contract IDs:   PRAC-C27
Actions:        none
Data impact:    none; no migration
Held items:     none
```

### Changed

- Holding a dragged block near the top or bottom of the screen scrolls the plan
  under it, as the calendar does, until the block is in the first or last place.
  Stations in the block editor do the same.
- A block picked up near the edge waits for the finger to move before it scrolls.
- A block can be dropped in the last place. It stopped one short when the last
  block was the same height or shorter.
- Blocks make room once the held one is halfway over them. It used to take a whole
  block's height.

### Verification

- `src/clubhouse/screens/practice/builder/__tests__/row-reorder-scroll.test.tsx`
- Not run: browser, a real iPhone.
